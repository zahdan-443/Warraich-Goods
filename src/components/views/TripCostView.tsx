import React, { useState, useEffect, useRef } from 'react';
import { DICTIONARY, FuelType, Language, Trip, RoutePreset } from '../../types';
import { PublicImage } from '../../assets/dashboardIcons';
import { 
  Calculator, 
  RotateCcw, 
  Share2, 
  CheckCircle2, 
  BookmarkPlus, 
  FileDown, 
  ArrowLeft, 
  Navigation, 
  MapPin,
  Zap,
  Wallet,
  ArrowLeftRight,
  Clock,
  Info,
  Check,
  ChevronDown,
  ChevronUp,
  Sparkles,
  TrendingUp,
  TrendingDown,
  BookOpen,
  Plus,
  Trash2,
  Calendar,
  Search
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { fetchOSRMRouteDistance, PAKISTAN_CITIES } from '../../utils/mapRoutes';
import { getLogoBase64, sharePdfFileOrWhatsApp, escapeHtml, sanitizeHtml } from '../../utils/pdfHelper';
import { shareOrDownloadBlob } from '../../utils/nativeExport';
import { validateFinancialNumber, validateTripFinancials } from '../../utils/calculator';
import { getStoredFuelPrices, fetchLiveFuelPrices } from '../../utils/fuelPrice';
import { getRouteComparisonOptions, RouteComparisonResult, RouteOptionComparison } from '../../utils/routeComparison';
import { getStoredRoutes } from '../../utils/storage';
import { openWhatsAppMessage } from '../../utils/externalLinks';

interface TripCostViewProps {
  lang: Language;
  trips: Trip[];
  routes?: RoutePreset[];
  onSaveTrip: (tripData: Omit<Trip, 'id' | 'name'>, tripName: string) => void;
  onDeleteTrip: (id: number) => void;
  onClearAllTrips: () => void;
  initialMileage?: number;
  onNavigate?: (tab: any) => void;
}

export const TripCostView: React.FC<TripCostViewProps> = ({
  lang,
  trips,
  routes,
  onSaveTrip,
  onDeleteTrip,
  onClearAllTrips,
  initialMileage,
  onNavigate
}) => {
  const isUrdu = lang === 'ur';

  // Sub-tab state: 'calculator' (سفر خرچہ) or 'diary' (سفر ڈائری)
  const [activeTab, setActiveTab] = useState<'calculator' | 'diary'>('calculator');

  // Screen View Mode for Calculator: 'input' or 'result'
  const [viewMode, setViewMode] = useState<'input' | 'result'>('input');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<boolean>(false);

  // Diary Search & Filter
  const [diarySearch, setDiarySearch] = useState<string>('');

  // Input States
  const initialFuel = getStoredFuelPrices();
  const [originCity, setOriginCity] = useState<string>('Samundri');
  const [destCity, setDestCity] = useState<string>('Lahore');
  const [distance, setDistance] = useState<string>('156');
  const [liveDieselBenchmark, setLiveDieselBenchmark] = useState<string>(initialFuel.diesel);
  const [fuelPrice, setFuelPrice] = useState<string>(initialFuel.diesel);
  const hasUserEditedFuelPriceRef = useRef<boolean>(false);
  const [mileage, setMileage] = useState<string>(initialMileage ? initialMileage.toString() : '7');
  const [combinedExpenses, setCombinedExpenses] = useState<string>('3200'); // Driver + Toll + Other
  const [isReturn, setIsReturn] = useState<boolean>(false);
  const [isRouteLoading, setIsRouteLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Route Comparison States
  const [showRouteComparison, setShowRouteComparison] = useState<boolean>(false);
  const [comparisonResult, setComparisonResult] = useState<RouteComparisonResult | null>(null);
  const [isLoadingComparison, setIsLoadingComparison] = useState<boolean>(false);
  const [selectedComparisonRouteId, setSelectedComparisonRouteId] = useState<string | null>(null);

  // Expected Freight Income
  const [expectedIncome, setExpectedIncome] = useState<string>('');

  // Result Calculation Object
  const [lastCalc, setLastCalc] = useState<Omit<Trip, 'id' | 'name'> & {
    origin?: string;
    dest?: string;
    fuelRateVal?: number;
    mileageVal?: number;
    combinedExpensesVal?: number;
    expectedIncomeVal?: number;
    netProfitVal?: number;
    profitPerKmVal?: number | 'N/A';
  } | null>(null);

  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  // Fetch fuel prices and toll calculator prefill
  useEffect(() => {
    fetchLiveFuelPrices(false).then((data) => {
      setLiveDieselBenchmark(data.diesel);
      setFuelPrice(prev => {
        const pNum = parseFloat(prev);
        if (!hasUserEditedFuelPriceRef.current || !pNum) {
          return data.diesel;
        }
        return prev;
      });
    });

    const handleGlobalUpdate = (e: any) => {
      if (e.detail?.diesel) {
        setLiveDieselBenchmark(e.detail.diesel);
        setFuelPrice(prev => {
          const pNum = parseFloat(prev);
          if (!hasUserEditedFuelPriceRef.current || !pNum) {
            return e.detail.diesel;
          }
          return prev;
        });
      }
    };

    window.addEventListener('fuelPricesUpdated', handleGlobalUpdate);
    return () => window.removeEventListener('fuelPricesUpdated', handleGlobalUpdate);
  }, []);

  useEffect(() => {
    try {
      const prefillStr = localStorage.getItem('ah-prefill-toll-calc');
      if (prefillStr) {
        const prefill = JSON.parse(prefillStr);
        if (prefill.tollAmount) {
          setCombinedExpenses(String(prefill.tollAmount));
        }
        if (prefill.fromCity) {
          const match = PAKISTAN_CITIES.find(
            c => c.nameEn.toLowerCase() === prefill.fromCity.toLowerCase() || 
                 c.nameUr === prefill.fromCity || 
                 prefill.fromCity.toLowerCase().includes(c.nameEn.toLowerCase()) || 
                 prefill.fromCity.includes(c.nameUr)
          );
          if (match) {
            setOriginCity(match.nameEn);
          }
        }
        if (prefill.toCity) {
          const match = PAKISTAN_CITIES.find(
            c => c.nameEn.toLowerCase() === prefill.toCity.toLowerCase() || 
                 c.nameUr === prefill.toCity || 
                 prefill.toCity.toLowerCase().includes(c.nameEn.toLowerCase()) || 
                 prefill.toCity.includes(c.nameUr)
          );
          if (match) {
            setDestCity(match.nameEn);
          }
        }
        localStorage.removeItem('ah-prefill-toll-calc');
      }
    } catch (e) {}
  }, []);

  useEffect(() => {
    if (initialMileage !== undefined) {
      setMileage(initialMileage.toString());
    }
  }, [initialMileage]);

  // Auto-calculate distance using Free OpenStreetMap OSRM API whenever cities change
  useEffect(() => {
    let isMounted = true;
    if (originCity && destCity && originCity !== destCity) {
      setIsRouteLoading(true);
      fetchOSRMRouteDistance(originCity, destCity).then((distKm) => {
        if (isMounted && distKm !== null && distKm > 0) {
          setDistance(distKm.toString());
        }
        if (isMounted) setIsRouteLoading(false);
      });
    }
    return () => {
      isMounted = false;
    };
  }, [originCity, destCity]);

  // Auto-fetch route comparison options when enabled or when cities/parameters change
  useEffect(() => {
    let isMounted = true;
    if (showRouteComparison && originCity && destCity && originCity !== destCity) {
      const fVal = validateFinancialNumber(fuelPrice, 'Fuel', { allowZero: false });
      const benchVal = validateFinancialNumber(liveDieselBenchmark, 'Fuel', { allowZero: false });
      const mVal = validateFinancialNumber(mileage, 'Mileage', { allowZero: false });
      const fPriceNum = fVal.isValid ? fVal.value : (benchVal.isValid ? benchVal.value : 0);
      const mileageNum = mVal.isValid ? mVal.value : 0;
      if (fPriceNum <= 0 || mileageNum <= 0) {
        setComparisonResult(null);
        return;
      }

      setIsLoadingComparison(true);
      const activeRoutes = routes && routes.length > 0 ? routes : getStoredRoutes();

      getRouteComparisonOptions({
        origin: originCity,
        dest: destCity,
        fuelPrice: fPriceNum,
        mileage: mileageNum,
        vehicleClass: 'truck',
        customRoutes: activeRoutes
      })
        .then((res) => {
          if (isMounted) {
            setComparisonResult(res);
            setIsLoadingComparison(false);
          }
        })
        .catch(() => {
          if (isMounted) setIsLoadingComparison(false);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [originCity, destCity, fuelPrice, mileage, showRouteComparison, routes]);

  const handleSelectRouteOption = (route: RouteOptionComparison) => {
    setSelectedComparisonRouteId(route.id);
    setDistance(route.distanceKm.toString());
    if (route.tollCost >= 0) {
      setCombinedExpenses(route.tollCost.toString());
    }
  };

  // Back button listener: Return from Result mode to Input mode
  useEffect(() => {
    const handleBackButton = (e: Event) => {
      if (e.defaultPrevented) return;
      if (activeTab === 'calculator' && viewMode === 'result') {
        e.preventDefault();
        setViewMode('input');
        try {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {}
      }
    };
    window.addEventListener('app-back-button', handleBackButton);
    return () => window.removeEventListener('app-back-button', handleBackButton);
  }, [activeTab, viewMode]);

  const formatCityDisplay = (cityName: string) => {
    const match = PAKISTAN_CITIES.find(
      c => c.nameEn.toLowerCase() === cityName.toLowerCase() || 
           c.nameUr === cityName || 
           (c.id && c.id.toLowerCase() === cityName.toLowerCase())
    );
    if (!match) return cityName;
    return isUrdu ? match.nameUr : match.nameEn;
  };

  // Calculate & Navigate to Dedicated Result Screen
  const handleCalculate = () => {
    const fuelVal = validateFinancialNumber(fuelPrice, 'Fuel Rate', { allowZero: false });
    const mileageVal = validateFinancialNumber(mileage, 'Mileage', { allowZero: false });
    const distVal = validateFinancialNumber(distance, 'Distance', { allowZero: false });
    const expVal = validateFinancialNumber(combinedExpenses, 'Other Expenses', { allowZero: true });

    if (!fuelVal.isValid || !mileageVal.isValid || !distVal.isValid || !expVal.isValid) {
      setError(
        isUrdu
          ? 'براہ کرم فیول ریٹ، ایوریج اور فاصلہ درست اور مثبت درج کریں۔'
          : fuelVal.error || mileageVal.error || distVal.error || expVal.error || 'Please enter valid positive numbers.'
      );
      return;
    }
    setError(null);
    setPdfError(null);

    const p = fuelVal.value;
    const m = mileageVal.value;
    const d = distVal.value;
    const exp = expVal.value;

    if (!m || m <= 0) return;

    const effDist = isReturn ? d * 2 : d;
    const consumedL = effDist / m;
    const fuelCostVal = consumedL * p;
    const totalCostVal = fuelCostVal + exp;

    const tripFinCheck = validateTripFinancials({
      dist: effDist,
      fuelCost: Math.round(fuelCostVal),
      toll: Math.round(exp),
      loading: 0,
      driver: 0,
      other: 0,
      total: Math.round(totalCostVal)
    });

    const incomeVal = validateFinancialNumber(expectedIncome, 'Expected Income', { allowZero: true });
    if (!incomeVal.isValid) {
      setError(
        isUrdu
          ? 'متوقع کرایہ / آمدن درست مثبت عدد میں درج کریں۔'
          : incomeVal.error || 'Please enter a valid expected income.'
      );
      return;
    }

    const expIncNum = incomeVal.value;
    const netProfitVal = expIncNum > 0 ? (expIncNum - tripFinCheck.computedTotal) : undefined;
    const profitPerKmVal: number | 'N/A' | undefined = expIncNum > 0
      ? (effDist > 0 ? Number(((expIncNum - tripFinCheck.computedTotal) / effDist).toFixed(2)) : 'N/A')
      : undefined;

    const calcObj = {
      fuelType: 'Diesel 🛢️',
      fuelTypeRaw: 'diesel' as FuelType,
      dist: effDist,
      consumed: consumedL.toFixed(2),
      fuelCost: Math.round(fuelCostVal),
      toll: Math.round(exp),
      loading: 0,
      driver: 0,
      other: 0,
      total: tripFinCheck.computedTotal,
      isReturn,
      date: new Date().toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' }),
      time: new Date().toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' }),
      month: new Date().toLocaleString('default', { month: 'short', year: '2-digit' }),
      origin: formatCityDisplay(originCity),
      dest: formatCityDisplay(destCity),
      fuelRateVal: p,
      mileageVal: m,
      combinedExpensesVal: exp,
      expectedIncomeVal: expIncNum > 0 ? expIncNum : undefined,
      netProfitVal,
      profitPerKmVal
    };

    setLastCalc(calcObj);
    setSaveSuccess(false);
    setViewMode('result');
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {}
  };

  const handleReset = () => {
    setOriginCity('Samundri');
    setDestCity('Lahore');
    setDistance('156');
    hasUserEditedFuelPriceRef.current = false;
    setFuelPrice(liveDieselBenchmark);
    setMileage('7');
    setCombinedExpenses('3200');
    setExpectedIncome('');
    setIsReturn(false);
    setError(null);
    setPdfError(null);
    setLastCalc(null);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {}
  };

  const handleSaveToDiary = () => {
    if (!lastCalc) return;
    const tripName = isUrdu
      ? `${lastCalc.origin || 'سفر'} تا ${lastCalc.dest || 'منزل'}`
      : `${lastCalc.origin || 'Trip'} to ${lastCalc.dest || 'Destination'}`;
    const tripToSave = {
      ...lastCalc,
      expectedIncome: lastCalc.expectedIncomeVal,
      totalIncome: lastCalc.expectedIncomeVal,
      netProfit: lastCalc.netProfitVal,
      profitPerKm: typeof lastCalc.profitPerKmVal === 'number' ? lastCalc.profitPerKmVal : undefined
    };
    onSaveTrip(tripToSave, tripName);
    setSaveSuccess(true);
  };

  const generateTripCostPdf = async (): Promise<{ pdf: jsPDF; pdfBlob: Blob; fileName: string } | null> => {
    if (!lastCalc) return null;
    let container: HTMLDivElement | null = null;
    try {
      const logoDataUrl = await getLogoBase64();

      container = document.createElement('div');
      container.setAttribute('data-pdf-container', 'true');
      container.style.position = 'fixed';
      container.style.top = '0px';
      container.style.left = '0px';
      container.style.width = '794px';
      container.style.backgroundColor = '#ffffff';
      container.style.padding = '36px 40px';
      container.style.color = '#1f2937';
      container.style.fontFamily = isUrdu
        ? "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'PDMS Nastaleeq Nafees', 'Segoe UI', Arial, sans-serif"
        : "'Segoe UI', Roboto, Arial, sans-serif";
      container.style.direction = isUrdu ? 'rtl' : 'ltr';
      container.style.boxSizing = 'border-box';
      container.style.border = '3px solid #8b9d77';
      container.style.opacity = '0.01';
      container.style.zIndex = '-9999';

      const fmt = (n: number) => 'Rs ' + n.toLocaleString('en-US');

      const logoHtml = logoDataUrl
        ? `<img src="${logoDataUrl}" alt="Driver Dost Logistics Official Emblem" width="76" height="76" style="width: 76px; height: 76px; object-fit: contain; border-radius: 50%; border: 3px solid #c59b27; padding: 2px; background: #ffffff; box-shadow: 0 2px 6px rgba(0,0,0,0.08);" />`
        : `<div style="width: 76px; height: 76px; border-radius: 50%; border: 3px solid #c59b27; background: #ffffff; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,0.08); text-align: center;">
            <span style="font-size: 24px; line-height: 1;">🚚</span>
            <span style="font-size: 8px; font-weight: 900; color: #4a4a35; font-family: sans-serif; letter-spacing: 0.5px; margin-top: 2px;">${isUrdu ? 'ڈرائیور دوست' : 'DRIVER DOST'}</span>
          </div>`;

      const safeOrigin = escapeHtml(lastCalc.origin || '');
      const safeDest = escapeHtml(lastCalc.dest || '');
      const safeDist = escapeHtml(lastCalc.dist);
      const safeFuelRate = escapeHtml(lastCalc.fuelRateVal);
      const safeMileage = escapeHtml(lastCalc.mileageVal);
      const safeConsumed = escapeHtml(lastCalc.consumed);
      const safeDate = escapeHtml(lastCalc.date || new Date().toLocaleDateString(isUrdu ? 'ur-PK' : 'en-PK'));
      const safeTime = escapeHtml(lastCalc.time || new Date().toLocaleTimeString(isUrdu ? 'ur-PK' : 'en-PK'));

      container.innerHTML = sanitizeHtml(isUrdu ? `
        <div style="border-bottom: 3px solid #8b9d77; padding-bottom: 16px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-start; direction: rtl;">
          <div style="flex: 1; text-align: right;">
            <div style="margin: 0; font-size: 26px; color: #4a4a35; font-weight: 900; font-family: inherit;">ڈرائیور دوست - ٹرانسپورٹ و سفر ڈائری</div>
            <p style="margin: 4px 0 0 0; font-size: 14px; color: #8b9d77; font-weight: bold;">سفری کرایہ، فیول کھپت اور اخراجات کا تفصیلی تخمینہ</p>
            
            <div style="margin-top: 10px; background: #fafaf5; border: 1.5px solid #e0e0d0; padding: 8px 14px; border-radius: 10px; font-size: 12px; line-height: 1.6; display: inline-block;">
              <div style="color: #275e23; font-weight: bold;">ڈرائیور دوست روڈ لاجسٹکس و روٹ سسٹم</div>
              <div style="font-weight: 800; color: #222;">اسمارٹ فریٹ اینڈ ٹرپ لاگر پاکستان</div>
            </div>
          </div>
          
          <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; margin-right: 15px;">
            ${logoHtml}
            <div style="text-align: center; font-size: 11px; color: #555;">
              <div><strong>تاریخ:</strong> ${safeDate}</div>
            </div>
          </div>
        </div>

        <div style="background: #fdfbf7; border: 1.5px solid #ecece0; padding: 14px 18px; border-radius: 14px; margin-bottom: 22px; font-size: 15px; direction: rtl; text-align: right;">
          <div style="margin-bottom: 6px;">
            <strong style="color: #4a4a35;">از (روانگی):</strong> <span style="font-weight: bold; color: #222;">${safeOrigin}</span> 
            &nbsp; ➔ &nbsp; 
            <strong style="color: #4a4a35;">تا (منزل):</strong> <span style="font-weight: bold; color: #222;">${safeDest}</span>
          </div>
          <div style="font-size: 13px; color: #666;">
            <strong>کل روٹ فاصلہ:</strong> ${safeDist} کلومیٹر ${lastCalc.isReturn ? '(راؤنڈ ٹرپ دگنا فاصلہ)' : ''}
          </div>
        </div>

        <h2 style="font-size: 18px; color: #4a4a35; border-bottom: 2px solid #8b9d77; padding-bottom: 8px; margin-bottom: 16px; text-align: right;">
          📊 سفری اخراجات کی مکمل تفصیلات
        </h2>

        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 25px; direction: rtl;">
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: right;">ڈیزل ریٹ:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: left; font-family: sans-serif; direction: ltr;">PKR ${safeFuelRate} / Ltr</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: right;">گاڑی کی ایوریج:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: left; font-family: sans-serif; direction: ltr;">${safeMileage} KM / Ltr</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: right;">ڈیزل کھپت:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: left; font-family: sans-serif; direction: ltr;">${safeConsumed} Liters</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: right;">ڈیزل کا کل خرچہ:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: left; font-family: sans-serif; direction: ltr;">${fmt(lastCalc.fuelCost)}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: right;">ڈرائیور، ٹول پلازہ و دیگر سفری اخراجات:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: left; font-family: sans-serif; direction: ltr;">${fmt(lastCalc.combinedExpensesVal || 0)}</td>
          </tr>
        </table>

        <div style="background: #8b9d77; color: #ffffff; border-radius: 16px; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; direction: rtl;">
          <div style="font-size: 18px; font-weight: bold; text-align: right;">کل متوقع سفری خرچہ:</div>
          <div style="font-size: 28px; font-weight: 900; font-family: sans-serif; direction: ltr;">PKR ${lastCalc.total.toLocaleString('en-US')}</div>
        </div>

        <div style="border-top: 1.5px solid #d1d5db; padding-top: 16px; display: flex; justify-content: space-between; align-items: flex-end; font-size: 12px; color: #6b7280; line-height: 1.6; direction: rtl;">
          <div style="text-align: right;">
            <div style="font-weight: bold; color: #374151;">ڈرائیور دوست - روڈ لاجسٹکس و فلیٹ سسٹم</div>
            <div style="font-style: italic;">یہ کمپیوٹر سے تیار کردہ تصدیق شدہ سفری رسید ہے۔</div>
          </div>
          <div style="text-align: left;">
            <div><strong>تصدیق کنندہ:</strong> ڈرائیور دوست سسٹم</div>
            <div><strong>وقت:</strong> <span style="direction: ltr; display: inline-block; font-family: sans-serif;">${safeTime}</span></div>
          </div>
        </div>
      ` : `
        <div style="border-bottom: 3px solid #8b9d77; padding-bottom: 16px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-start; direction: ltr;">
          <div style="flex: 1; text-align: left;">
            <div style="margin: 0; font-size: 24px; color: #4a4a35; font-weight: 900; font-family: inherit;">Driver Dost — Transport & Trip Diary</div>
            <p style="margin: 4px 0 0 0; font-size: 14px; color: #8b9d77; font-weight: bold;">Detailed Trip Cost, Fuel Consumption & Expense Estimate</p>
            
            <div style="margin-top: 10px; background: #fafaf5; border: 1.5px solid #e0e0d0; padding: 8px 14px; border-radius: 10px; font-size: 12px; line-height: 1.6; display: inline-block;">
              <div style="color: #275e23; font-weight: bold;">Driver Dost Road Logistics & Route System</div>
              <div style="font-weight: 800; color: #222;">Smart Freight & Trip Logger Pakistan</div>
            </div>
          </div>
          
          <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; margin-left: 15px;">
            ${logoHtml}
            <div style="text-align: center; font-size: 11px; color: #555;">
              <div><strong>Date:</strong> ${safeDate}</div>
            </div>
          </div>
        </div>

        <div style="background: #fdfbf7; border: 1.5px solid #ecece0; padding: 14px 18px; border-radius: 14px; margin-bottom: 22px; font-size: 15px; direction: ltr; text-align: left;">
          <div style="margin-bottom: 6px;">
            <strong style="color: #4a4a35;">From:</strong> <span style="font-weight: bold; color: #222;">${safeOrigin}</span> 
            &nbsp; ➔ &nbsp; 
            <strong style="color: #4a4a35;">To:</strong> <span style="font-weight: bold; color: #222;">${safeDest}</span>
          </div>
          <div style="font-size: 13px; color: #666;">
            <strong>Total Route Distance:</strong> ${safeDist} KM ${lastCalc.isReturn ? '(Round Trip 2x Distance)' : ''}
          </div>
        </div>

        <h2 style="font-size: 18px; color: #4a4a35; border-bottom: 2px solid #8b9d77; padding-bottom: 8px; margin-bottom: 16px; text-align: left;">
          📊 Trip Cost Breakdown
        </h2>

        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 25px; direction: ltr;">
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: left;">Diesel Rate:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: right;">PKR ${safeFuelRate} / Ltr</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: left;">Vehicle Mileage:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: right;">${safeMileage} KM / Ltr</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: left;">Fuel Consumed:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: right;">${safeConsumed} Liters</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: left;">Total Fuel Cost:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: right;">${fmt(lastCalc.fuelCost)}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e5e7eb;">
            <td style="padding: 11px 8px; color: #4b5563; font-weight: bold; text-align: left;">Driver, Toll & Other Expenses:</td>
            <td style="padding: 11px 8px; font-weight: bold; text-align: right;">${fmt(lastCalc.combinedExpensesVal || 0)}</td>
          </tr>
        </table>

        <div style="background: #8b9d77; color: #ffffff; border-radius: 16px; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; direction: ltr;">
          <div style="font-size: 18px; font-weight: bold; text-align: left;">Total Estimated Trip Cost:</div>
          <div style="font-size: 28px; font-weight: 900;">PKR ${lastCalc.total.toLocaleString('en-US')}</div>
        </div>

        <div style="border-top: 1.5px solid #d1d5db; padding-top: 16px; display: flex; justify-content: space-between; align-items: flex-end; font-size: 12px; color: #6b7280; line-height: 1.6; direction: ltr;">
          <div style="text-align: left;">
            <div style="font-weight: bold; color: #374151;">Driver Dost — Road Logistics & Fleet System</div>
            <div style="font-style: italic;">Computer-generated verified trip cost estimate receipt.</div>
          </div>
          <div style="text-align: right; font-size: 11px;">
            <div><strong>Verified By:</strong> Driver Dost System</div>
            <div><strong>Time:</strong> ${safeTime}</div>
          </div>
        </div>
      `);

      document.body.appendChild(container);

      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        width: 794,
        windowWidth: 1024,
        windowHeight: 1200,
        onclone: (clonedDoc) => {
          clonedDoc.documentElement.style.backgroundColor = '#ffffff';
          clonedDoc.body.style.backgroundColor = '#ffffff';
          const clonedEl = clonedDoc.querySelector('[data-pdf-container="true"]') as HTMLElement;
          if (clonedEl) {
            clonedEl.style.position = 'static';
            clonedEl.style.opacity = '1';
            clonedEl.style.visibility = 'visible';
            clonedEl.style.width = '794px';
            clonedEl.style.backgroundColor = '#ffffff';
          }
        }
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = 210;
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(pdfHeight, 297), undefined, 'FAST');

      const fileName = `Driver_Dost_Trip_Cost_${Date.now()}.pdf`;
      const pdfBlob = pdf.output('blob');
      return { pdf, pdfBlob, fileName };
    } catch (err) {
      console.error('PDF export error:', err);
      return null;
    } finally {
      if (container && container.parentNode) {
        container.parentNode.removeChild(container);
      }
    }
  };

  const buildWhatsAppMsg = () => {
    if (!lastCalc) return '';
    const fmt = (n: number) => 'Rs ' + (Number(n) || 0).toLocaleString();
    if (!isUrdu) {
      return `🚚 *Driver Dost — Smart Transport System*\n` +
        `📋 *Trip Cost & Expense Estimate*\n` +
        `─────────────────────\n` +
        `📍 *From:* ${lastCalc.origin}\n` +
        `🏁 *To:* ${lastCalc.dest}\n` +
        `🛣️ *Distance:* ${lastCalc.dist} KM ${lastCalc.isReturn ? '(Round Trip 2x)' : ''}\n` +
        `⛽ *Diesel Rate:* Rs ${lastCalc.fuelRateVal} / Ltr (Avg: ${lastCalc.mileageVal} KM/L)\n` +
        `🛢️ *Fuel Consumed:* ${lastCalc.consumed} Liters\n` +
        `💵 *Total Fuel Cost:* ${fmt(lastCalc.fuelCost)}\n` +
        `🛣️ *Toll, Driver & Other Expenses:* ${fmt(lastCalc.combinedExpensesVal || 0)}\n` +
        `─────────────────────\n` +
        `💰 *Total Estimated Trip Cost:* ${fmt(lastCalc.total)}\n` +
        `📅 *Date:* ${lastCalc.date || new Date().toLocaleDateString('en-PK')}\n` +
        `─────────────────────\n` +
        `📱 *Driver Dost Logistics Pakistan*`;
    }
    return `🚚 *ڈرائیور دوست — سمارٹ ٹرانسپورٹ سسٹم*\n` +
      `📋 *سفری لاگت اور اخراجات کا تخمینہ*\n` +
      `─────────────────────\n` +
      `📍 *روانگی (از):* ${lastCalc.origin}\n` +
      `🏁 *منزل (تا):* ${lastCalc.dest}\n` +
      `🛣️ *روٹ فاصلہ:* ${lastCalc.dist} کلومیٹر ${lastCalc.isReturn ? '(راؤنڈ ٹرپ دگنا فاصلہ)' : ''}\n` +
      `⛽ *ڈیزل ریٹ:* روپے ${lastCalc.fuelRateVal} / لٹر (ایوریج: ${lastCalc.mileageVal} کلومیٹر/لٹر)\n` +
      `🛢️ *ڈیزل کھپت:* ${lastCalc.consumed} لٹر\n` +
      `💵 *ڈیزل کا کل خرچہ:* ${fmt(lastCalc.fuelCost)}\n` +
      `🛣️ *ٹول، ڈرائیور و دیگر اخراجات:* ${fmt(lastCalc.combinedExpensesVal || 0)}\n` +
      `─────────────────────\n` +
      `💰 *کل متوقع سفری اخراجات:* ${fmt(lastCalc.total)}\n` +
      `📅 *تاریخ:* ${lastCalc.date || new Date().toLocaleDateString('ur-PK')}\n` +
      `─────────────────────\n` +
      `📱 *ڈرائیور دوست — سمارٹ ٹرانسپورٹ سسٹم*`;
  };

  const handleQuickWhatsAppText = () => {
    const msg = buildWhatsAppMsg();
    if (!msg) return;
    try {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(msg);
      }
    } catch {}

    setCopyToast(true);
    setTimeout(() => setCopyToast(false), 3000);

    openWhatsAppMessage(msg);
  };

  const handleExportPDF = async () => {
    if (!lastCalc || isExportingPdf) return;
    setIsExportingPdf(true);
    setPdfError(null);
    try {
      const result = await generateTripCostPdf();
      if (result) {
        await shareOrDownloadBlob(result.pdfBlob, result.fileName, {
          title: result.fileName,
          preferDownloadOnDesktop: true
        });
      } else {
        setPdfError(isUrdu ? 'پی ڈی ایف بنانے میں مسئلہ آیا، دوبارہ کوشش کریں۔' : 'Could not generate PDF receipt. Please retry.');
      }
    } catch (err) {
      console.error('PDF export error:', err);
      setPdfError(isUrdu ? 'پی ڈی ایف بنانے میں مسئلہ آیا، دوبارہ کوشش کریں۔' : 'Failed to generate PDF receipt.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Filtered trips for Safar Diary
  const filteredTrips = trips.filter(t => {
    if (!diarySearch.trim()) return true;
    const term = diarySearch.toLowerCase().trim();
    return (
      t.name.toLowerCase().includes(term) ||
      (t.origin && t.origin.toLowerCase().includes(term)) ||
      (t.dest && t.dest.toLowerCase().includes(term)) ||
      (t.date && t.date.toLowerCase().includes(term))
    );
  });

  const totalFuelConsumed = trips.reduce((sum, t) => sum + (parseFloat(t.consumed) || 0), 0);
  const totalExpenses = trips.reduce((sum, t) => sum + (Number(t.total) || 0), 0);

  const fmtCurrency = (n: number | undefined | null) => 'Rs ' + (Number(n) || 0).toLocaleString('en-US');

  return (
    <div
      className={`w-full max-w-2xl mx-auto flex flex-col p-3 sm:p-5 pb-10 sm:pb-16 font-sans ${isUrdu ? 'dir-rtl' : 'dir-ltr'}`}
      dir={isUrdu ? 'rtl' : 'ltr'}
    >
      {/* Top Navigation Tabs: سفر خرچہ vs سفر ڈائری */}
      <div className="bg-[#f0f0e4] p-1.5 rounded-2xl border border-[#d5d5c5] flex items-center justify-between mb-4 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('calculator')}
          className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
            activeTab === 'calculator'
              ? 'bg-white text-[#4a4a35] shadow-xs border border-[#ecece0]'
              : 'text-[#8e8e75] hover:text-[#4a4a35]'
          }`}
        >
          <Calculator className="w-4 h-4 text-[#8b9d77]" />
          <span>{isUrdu ? 'سفر خرچہ کیلکولیٹر' : 'Trip Cost Calculator'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('diary')}
          className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
            activeTab === 'diary'
              ? 'bg-white text-[#4a4a35] shadow-xs border border-[#ecece0]'
              : 'text-[#8e8e75] hover:text-[#4a4a35]'
          }`}
        >
          <BookOpen className="w-4 h-4 text-[#8b9d77]" />
          <span>{isUrdu ? 'سفر ڈائری لاگز' : 'Trip Diary Logs'}</span>
          {trips.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-[#8b9d77] text-white">
              {trips.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: TRIP COST CALCULATOR VIEW */}
      {activeTab === 'calculator' && (
        <>
          {viewMode === 'input' ? (
            <div className="w-full flex-1 flex flex-col space-y-3 sm:space-y-3.5 py-1">
              {/* Fields 1 & 2: Origin & Destination Cities - Single Line Side-by-Side */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {/* Field 1: Origin City */}
                <div className="bg-white p-2.5 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                  <label className="block text-xs sm:text-sm font-black text-[#383827] mb-1 sm:mb-1.5 flex items-center gap-1 sm:gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-[#8b9d77] shrink-0" />
                    <span className="truncate">{isUrdu ? 'از (روانگی)' : 'From City'}</span>
                  </label>
                  <select
                    value={originCity}
                    onChange={(e) => setOriginCity(e.target.value)}
                    className="w-full min-h-[44px] bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-2 sm:px-3 py-2 text-xs sm:text-sm font-black leading-[1.95] text-[#2b2b1f] focus:border-[#8b9d77] focus:outline-none cursor-pointer shadow-2xs"
                  >
                    {PAKISTAN_CITIES.map((c) => (
                      <option key={c.nameEn} value={c.nameEn}>
                        {isUrdu ? c.nameUr : c.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Field 2: Destination City */}
                <div className="bg-white p-2.5 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                  <label className="block text-xs sm:text-sm font-black text-[#383827] mb-1 sm:mb-1.5 flex items-center gap-1 sm:gap-1.5 leading-[1.85]">
                    <Navigation className="w-3.5 h-3.5 text-[#8b9d77] shrink-0" />
                    <span className="truncate">{isUrdu ? 'تا (منزل)' : 'To City'}</span>
                  </label>
                  <select
                    value={destCity}
                    onChange={(e) => setDestCity(e.target.value)}
                    className="w-full min-h-[44px] bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-2 sm:px-3 py-2 text-xs sm:text-sm font-black leading-[1.95] text-[#2b2b1f] focus:border-[#8b9d77] focus:outline-none cursor-pointer shadow-2xs"
                  >
                    {PAKISTAN_CITIES.map((c) => (
                      <option key={c.nameEn} value={c.nameEn}>
                        {isUrdu ? c.nameUr : c.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Route Comparison Toggle & Cards */}
              <div className="bg-[#fdfbf7] p-3 sm:p-3.5 rounded-2xl border border-[#ecece0] shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-[#8b9d77]/20 flex items-center justify-center text-[#4a5e38]">
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-[#4a4a35]">
                        {isUrdu ? 'روٹ موازنہ: کم خرچ بمقابلہ تیز ترین' : 'Route Comparison: Cheapest vs Fastest'}
                      </h3>
                      <p className="text-xs text-[#8e8e75]">
                        {isUrdu ? 'ٹول ٹیکس، فاصلہ و فیول لاگت کا موازنہ' : 'Compare toll, distance & fuel trade-off'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowRouteComparison(!showRouteComparison)}
                    className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 ${
                      showRouteComparison
                        ? 'bg-[#4a5e38] text-white shadow-xs'
                        : 'bg-white hover:bg-slate-100 text-[#4a4a35] border border-[#d5d5c5]'
                    }`}
                  >
                    <span>{showRouteComparison ? (isUrdu ? 'موازنہ فعال' : 'Active') : (isUrdu ? 'موازنہ دیکھیں' : 'Compare Routes')}</span>
                    {showRouteComparison ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showRouteComparison && (
                  <div className="space-y-3 pt-2 border-t border-[#ecece0] animate-in fade-in duration-150">
                    {isLoadingComparison ? (
                      <div className="py-6 text-center text-xs text-[#8e8e75] font-bold animate-pulse flex items-center justify-center gap-2">
                        <Clock className="w-4 h-4 text-[#8b9d77]" />
                        <span>{isUrdu ? 'روٹس اور لاگت کا موازنہ کیا جا رہا ہے...' : 'Analyzing route trade-offs & toll matrix...'}</span>
                      </div>
                    ) : comparisonResult && comparisonResult.hasMultipleRoutes ? (
                      <div className="space-y-2">
                        <p className="text-xs text-[#5a5a40]">
                          {isUrdu
                            ? 'نیچے دیے گئے کارڈ پر کلک کریں تاکہ وہ فاصلہ اور ٹول کیلکولیٹر میں لاگو ہو سکے:'
                            : 'Tap a route card to apply its distance and toll to the calculator:'}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {comparisonResult.fastestRoute && (
                            <div
                              onClick={() => handleSelectRouteOption(comparisonResult.fastestRoute!)}
                              className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                                selectedComparisonRouteId === comparisonResult.fastestRoute.id
                                  ? 'bg-emerald-50/80 border-emerald-500 shadow-xs ring-2 ring-emerald-500/20'
                                  : 'bg-white border-[#d5d5c5] hover:border-[#8b9d77]'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1 mb-1.5">
                                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                                    <Zap className="w-3 h-3 text-amber-600" />
                                    <span>{isUrdu ? 'تیز ترین روٹ' : 'Fastest Route'}</span>
                                  </span>
                                  <span className="font-mono text-xs font-bold text-slate-700">
                                    {isUrdu ? comparisonResult.fastestRoute.estimatedTimeFormattedUr : comparisonResult.fastestRoute.estimatedTimeFormattedEn}
                                  </span>
                                </div>
                                <h4 className="font-bold text-xs text-[#2b2b1f] line-clamp-1">
                                  {isUrdu ? comparisonResult.fastestRoute.nameUr : comparisonResult.fastestRoute.nameEn}
                                </h4>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 py-1.5 px-2 bg-[#fdfbf7] rounded-xl border border-[#ecece0] text-xs">
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'فاصلہ' : 'Distance'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">{comparisonResult.fastestRoute.distanceKm} KM</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'ٹول ٹیکس' : 'Toll Cost'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">Rs {comparisonResult.fastestRoute.tollCost.toLocaleString()}</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'ڈیزل لاگت' : 'Fuel Cost'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">Rs {comparisonResult.fastestRoute.fuelCost.toLocaleString()}</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'کل لاگت' : 'Total Cost'}</span>
                                  <span className="font-mono font-bold text-emerald-700">Rs {comparisonResult.fastestRoute.totalTripCost.toLocaleString()}</span>
                                </div>
                              </div>

                              <button
                                type="button"
                                className={`w-full py-2 min-h-[38px] rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 active:scale-98 cursor-pointer ${
                                  selectedComparisonRouteId === comparisonResult.fastestRoute.id
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-[#f0f0e4] hover:bg-[#8b9d77] hover:text-white text-[#4a4a35]'
                                }`}
                              >
                                {selectedComparisonRouteId === comparisonResult.fastestRoute.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{isUrdu ? 'منتخب شدہ' : 'Selected'}</span>
                                  </>
                                ) : (
                                  <span>{isUrdu ? 'یہ روٹ منتخب کریں' : 'Select This Route'}</span>
                                )}
                              </button>
                            </div>
                          )}

                          {comparisonResult.cheapestRoute && (
                            <div
                              onClick={() => handleSelectRouteOption(comparisonResult.cheapestRoute!)}
                              className={`p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                                selectedComparisonRouteId === comparisonResult.cheapestRoute.id
                                  ? 'bg-emerald-50/80 border-emerald-500 shadow-xs ring-2 ring-emerald-500/20'
                                  : 'bg-white border-[#d5d5c5] hover:border-[#8b9d77]'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1 mb-1.5">
                                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1">
                                    <Wallet className="w-3 h-3 text-emerald-700" />
                                    <span>{isUrdu ? 'سب سے کم خرچ روٹ' : 'Cheapest Route'}</span>
                                  </span>
                                  <span className="font-mono text-xs font-bold text-slate-700">
                                    {isUrdu ? comparisonResult.cheapestRoute.estimatedTimeFormattedUr : comparisonResult.cheapestRoute.estimatedTimeFormattedEn}
                                  </span>
                                </div>
                                <h4 className="font-bold text-xs text-[#2b2b1f] line-clamp-1">
                                  {isUrdu ? comparisonResult.cheapestRoute.nameUr : comparisonResult.cheapestRoute.nameEn}
                                </h4>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 py-1.5 px-2 bg-[#fdfbf7] rounded-xl border border-[#ecece0] text-xs">
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'فاصلہ' : 'Distance'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">{comparisonResult.cheapestRoute.distanceKm} KM</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'ٹول ٹیکس' : 'Toll Cost'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">Rs {comparisonResult.cheapestRoute.tollCost.toLocaleString()}</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'ڈیزل لاگت' : 'Fuel Cost'}</span>
                                  <span className="font-mono font-bold text-[#4a4a35]">Rs {comparisonResult.cheapestRoute.fuelCost.toLocaleString()}</span>
                                </div>
                                <div>
                                  <span className="text-xs text-[#8e8e75] block">{isUrdu ? 'کل لاگت' : 'Total Cost'}</span>
                                  <span className="font-mono font-bold text-emerald-700">Rs {comparisonResult.cheapestRoute.totalTripCost.toLocaleString()}</span>
                                </div>
                              </div>

                              <button
                                type="button"
                                className={`w-full py-2 min-h-[38px] rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 active:scale-98 cursor-pointer ${
                                  selectedComparisonRouteId === comparisonResult.cheapestRoute.id
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-[#f0f0e4] hover:bg-[#8b9d77] hover:text-white text-[#4a4a35]'
                                }`}
                              >
                                {selectedComparisonRouteId === comparisonResult.cheapestRoute.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{isUrdu ? 'منتخب شدہ' : 'Selected'}</span>
                                  </>
                                ) : (
                                  <span>{isUrdu ? 'یہ روٹ منتخب کریں' : 'Select This Route'}</span>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {comparisonResult && comparisonResult.routes[0] && (
                          <div
                            onClick={() => handleSelectRouteOption(comparisonResult.routes[0])}
                            className="p-3.5 rounded-2xl bg-white border border-[#ecece0] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs cursor-pointer hover:border-[#8b9d77]"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#8b9d77]/20 text-[#4a5e38]">
                                  {isUrdu ? 'دستیاب واحد روٹ' : 'Current Active Route'}
                                </span>
                                <span className="text-xs font-mono font-bold text-slate-700">
                                  {comparisonResult.routes[0].distanceKm} KM • {isUrdu ? comparisonResult.routes[0].estimatedTimeFormattedUr : comparisonResult.routes[0].estimatedTimeFormattedEn}
                                </span>
                              </div>
                              <h4 className="font-bold text-xs text-[#2b2b1f]">
                                {isUrdu ? comparisonResult.routes[0].nameUr : comparisonResult.routes[0].nameEn}
                              </h4>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="text-right text-xs font-mono font-bold text-emerald-800">
                                Rs {comparisonResult.routes[0].totalTripCost.toLocaleString()}
                              </div>
                              <button
                                type="button"
                                className="px-3 py-1.5 rounded-xl bg-[#4a5e38] text-white text-xs font-bold transition-all cursor-pointer"
                              >
                                {isUrdu ? 'لاگو کریں' : 'Apply'}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-[#231707] border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2 leading-relaxed">
                          <Info className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
                          <div>
                            <p className="font-semibold">
                              {isUrdu ? 'متبادل روٹ موازنہ نوٹس:' : 'Route Comparison Notice:'}
                            </p>
                            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                              {isUrdu
                                ? (comparisonResult?.informationalNoticeUr || 'اس شہر کے جوڑے کے لیے فی الوقت صرف ایک روٹ ڈیٹا دستیاب ہے۔ متبادل روٹ ڈیٹا کے بغیر موازنہ ممکن نہیں۔')
                                : (comparisonResult?.informationalNoticeEn || 'Only one route currently exists in the dataset for this city pair. Alternate route comparison requires additional route data.')}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Field 3: Route Distance */}
              <div className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs sm:text-sm font-black text-[#383827]">
                    {isUrdu ? 'روٹ فاصلہ (کلومیٹر)' : 'Route Distance (Kilometers)'}
                  </label>
                  {isRouteLoading && (
                    <span className="text-xs text-[#8b9d77] font-black animate-pulse">
                      {isUrdu ? 'نقشہ لوڈ ہو رہا ہے...' : 'Fetching OSRM route...'}
                    </span>
                  )}
                </div>
                <div className="flex items-center bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-3 py-1.5 focus-within:border-[#8b9d77] transition-all shadow-2xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={distance}
                    onChange={(e) => setDistance(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    placeholder="180"
                    className="flex-1 bg-transparent text-left font-mono font-black text-sm sm:text-base text-[#2b2b1f] focus:outline-none dir-ltr pr-2 min-w-0"
                  />
                  <span className="text-xs font-mono font-black text-[#4a5a3a] bg-[#e6e6d8] px-2 py-0.5 rounded-lg shrink-0 select-none">
                    KM
                  </span>
                </div>
                <div className="flex items-center gap-1.5 pt-1.5 flex-wrap">
                  <span className="text-xs text-[#8e8e75] font-bold">{isUrdu ? 'فوری فاصلہ:' : 'Quick:'}</span>
                  {[25, 50, 100, 200].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        const current = parseFloat(distance) || 0;
                        setDistance(String(current + delta));
                      }}
                      className="px-2 py-0.5 bg-[#f0f0e4] hover:bg-[#e2e2d5] active:scale-95 text-[#4a4a35] rounded-md text-xs font-mono font-bold transition-all cursor-pointer border border-[#d5d5c5]"
                    >
                      +{delta} KM
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-[#7c7d67]">{isUrdu ? 'یہ دروازے سے دروازے تک کا تخمینہ ہے؛ ٹول کوریڈور کا فاصلہ (مثلاً سمندری–لاہور M-3: 145 کلومیٹر) اس سے مختلف ہو سکتا ہے۔' : 'Door-to-door estimate. Toll-corridor distance can differ (e.g. Samundri–Lahore M-3 corridor: 145 km).'}</p>
              {/* Field 4: Fuel Rate */}
              <div className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label className="block text-xs sm:text-sm font-black text-[#383827]">
                    {isUrdu ? 'ڈیزل ریٹ (روپے / لٹر)' : 'Diesel Rate (PKR / Liter)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      hasUserEditedFuelPriceRef.current = false;
                      setFuelPrice(liveDieselBenchmark);
                    }}
                    className="text-xs sm:text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg px-2 py-0.5 transition-all flex items-center gap-1 cursor-pointer shrink-0"
                    title={isUrdu ? 'سرکاری لائیو ریٹ لگائیں' : 'Apply Live Rate'}
                  >
                    <span>{isUrdu ? `سرکاری ریٹ: Rs. ${liveDieselBenchmark}` : `Live: Rs. ${liveDieselBenchmark}`}</span>
                  </button>
                </div>
                <div className="flex items-center bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-3 py-1.5 focus-within:border-[#8b9d77] transition-all shadow-2xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={fuelPrice}
                    onChange={(e) => {
                      hasUserEditedFuelPriceRef.current = true;
                      setFuelPrice(e.target.value);
                    }}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    placeholder={liveDieselBenchmark}
                    className="flex-1 bg-transparent text-left font-mono font-black text-sm sm:text-base text-[#2b2b1f] focus:outline-none dir-ltr pr-2 min-w-0"
                  />
                  <span className="text-xs font-mono font-black text-[#4a5a3a] bg-[#e6e6d8] px-2 py-0.5 rounded-lg shrink-0 select-none">
                    PKR
                  </span>
                </div>
              </div>

              {/* Field 5: Mileage */}
              <div className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                <label className="block text-xs sm:text-sm font-black text-[#383827] mb-1.5">
                  {isUrdu ? 'گاڑی کی ایوریج (کلومیٹر / لٹر)' : 'Vehicle Mileage Average (KM / L)'}
                </label>
                <div className="flex items-center bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-3 py-1.5 focus-within:border-[#8b9d77] transition-all shadow-2xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={mileage}
                    onChange={(e) => setMileage(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    placeholder="7.0"
                    className="flex-1 bg-transparent text-left font-mono font-black text-sm sm:text-base text-[#2b2b1f] focus:outline-none dir-ltr pr-2 min-w-0"
                  />
                  <span className="text-xs font-mono font-black text-[#4a5a3a] bg-[#e6e6d8] px-2 py-0.5 rounded-lg shrink-0 select-none">
                    KM/L
                  </span>
                </div>
              </div>

              {/* Field 6: Combined Expenses */}
              <div className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                <label className="block text-xs sm:text-sm font-black text-[#383827] mb-1.5">
                  {isUrdu ? 'ڈرائیور، ٹول و دیگر اخراجات (روپے)' : 'Driver, Toll & Misc Expenses (PKR)'}
                </label>
                <div className="flex items-center bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-3 py-1.5 focus-within:border-[#8b9d77] transition-all shadow-2xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={combinedExpenses}
                    onChange={(e) => setCombinedExpenses(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    placeholder="3200"
                    className="flex-1 bg-transparent text-left font-mono font-black text-sm sm:text-base text-[#2b2b1f] focus:outline-none dir-ltr pr-2 min-w-0"
                  />
                  <span className="text-xs font-mono font-black text-[#4a5a3a] bg-[#e6e6d8] px-2 py-0.5 rounded-lg shrink-0 select-none">
                    PKR
                  </span>
                </div>
                <div className="flex items-center gap-1.5 pt-1.5 flex-wrap">
                  <span className="text-xs text-[#8e8e75] font-bold">{isUrdu ? 'فوری خرچہ:' : 'Quick:'}</span>
                  {[500, 1000, 2000, 3000, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        const current = parseFloat(combinedExpenses) || 0;
                        setCombinedExpenses(String(current + amt));
                      }}
                      className="px-2 py-0.5 bg-[#f0f0e4] hover:bg-[#e2e2d5] active:scale-95 text-[#4a4a35] rounded-md text-xs font-mono font-bold transition-all cursor-pointer border border-[#d5d5c5]"
                    >
                      +{amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Field 7: Expected Freight Income */}
              <div className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex flex-col justify-center">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs sm:text-sm font-black text-[#383827]">
                    {isUrdu ? 'متوقع کرایہ آمدن (اختیاری)' : 'Expected Freight Income (Optional)'}
                  </label>
                  <span className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md font-bold">
                    {isUrdu ? 'نفع فی کلومیٹر تخمینہ' : 'Profit/KM Preview'}
                  </span>
                </div>
                <div className="flex items-center bg-[#fdfbf7] border-2 border-[#d5d5c5] rounded-xl px-3 py-1.5 focus-within:border-emerald-600 transition-all shadow-2xs">
                  <input
                    type="number"
                    inputMode="decimal"
                    value={expectedIncome}
                    onChange={(e) => setExpectedIncome(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                    placeholder={isUrdu ? 'مثلاً: 45000' : 'e.g. 45000'}
                    className="flex-1 bg-transparent text-left font-mono font-black text-sm sm:text-base text-[#2b2b1f] focus:outline-none dir-ltr pr-2 min-w-0"
                  />
                  <span className="text-xs font-mono font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-lg shrink-0 select-none">
                    PKR
                  </span>
                </div>

                {validateFinancialNumber(expectedIncome, 'Income', { allowZero: true }).value > 0 && (() => {
                  const dVal = validateFinancialNumber(distance, 'Distance', { allowZero: false });
                  const fVal = validateFinancialNumber(fuelPrice, 'Fuel', { allowZero: false });
                  const mVal = validateFinancialNumber(mileage, 'Mileage', { allowZero: false });
                  const eVal = validateFinancialNumber(combinedExpenses, 'Expenses', { allowZero: true });
                  const incVal = validateFinancialNumber(expectedIncome, 'Income', { allowZero: true });
                  const effDist = (dVal.isValid ? dVal.value : 0) * (isReturn ? 2 : 1);
                  const p = fVal.isValid ? fVal.value : 0;
                  const m = mVal.isValid ? mVal.value : 0;
                  const exp = eVal.isValid ? eVal.value : 0;
                  const expInc = incVal.isValid ? incVal.value : 0;
                  const consumedL = m > 0 ? effDist / m : 0;
                  const fuelCost = consumedL * p;
                  const totalExp = Math.round(fuelCost + exp);
                  const netP = expInc - totalExp;
                  const pPerKm = effDist > 0 ? Number((netP / effDist).toFixed(2)) : 'N/A';
                  const isProfit = netP >= 0;

                  return (
                    <div className={`mt-2.5 p-3 rounded-xl border-2 transition-all space-y-2 ${
                      isProfit ? 'bg-emerald-50/90 border-emerald-400' : 'bg-rose-50/90 border-rose-400'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                          {isUrdu ? 'متوقع منافع / نقصان کا فوری تخمینہ:' : 'Live Profitability Preview:'}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-black flex items-center gap-1 ${
                          isProfit ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                        }`}>
                          {isProfit ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                          {isProfit ? (isUrdu ? 'متوقع نفع' : 'Expected Profit') : (isUrdu ? 'متوقع نقصان' : 'Expected Loss')}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
                        <div className="bg-white/95 p-2 rounded-lg border border-slate-200">
                          <span className="text-xs text-slate-500 block">{isUrdu ? 'کل سفری خرچ' : 'Total Expense'}</span>
                          <span className="font-mono font-bold text-slate-800">PKR {totalExp.toLocaleString()}</span>
                        </div>
                        <div className="bg-white/95 p-2 rounded-lg border border-slate-200">
                          <span className="text-xs text-slate-500 block">{isUrdu ? 'خالص نفع / نقصان' : 'Net Profit/Loss'}</span>
                          <span className={`font-mono font-bold ${isProfit ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {isProfit ? '+' : '-'}PKR {Math.abs(netP).toLocaleString()}
                          </span>
                        </div>
                        <div className="bg-white/95 p-2 rounded-lg border border-slate-200">
                          <span className="text-xs text-slate-500 block">{isUrdu ? 'نفع فی KM' : 'Profit / KM'}</span>
                          <span className="font-mono font-bold text-indigo-700">
                            {pPerKm === 'N/A' ? 'N/A' : `PKR ${pPerKm}`}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Field 7: Round Trip */}
              <label className="bg-white p-3 sm:p-3.5 rounded-2xl border-2 border-[#e0e0d2] shadow-2xs flex items-center justify-between cursor-pointer active:bg-[#f6f5ee] transition-all">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={isReturn}
                    onChange={(e) => setIsReturn(e.target.checked)}
                    className="w-5 h-5 rounded-lg accent-[#8b9d77] cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-black text-[#383827]">
                    {isUrdu ? 'واپسی کا چکر (راؤنڈ ٹرپ - دگنا فاصلہ)' : 'Round Trip (Return Journey - 2x Distance)'}
                  </span>
                </div>
                {isReturn && (
                  <span className="text-xs font-bold text-[#8b9d77] bg-[#eef4ea] px-2 py-0.5 rounded-md">
                    2x {isUrdu ? 'فاصلہ' : 'Distance'}
                  </span>
                )}
              </label>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold p-3 rounded-2xl text-center">
                  {error}
                </div>
              )}

              {/* Action Buttons */}
              <div className="w-full pt-4 pb-6 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleCalculate}
                  className="flex-1 py-4 sm:py-4.5 bg-[#4a4a35] hover:bg-[#383827] active:bg-[#2e2e21] text-white rounded-2xl font-black text-base sm:text-lg shadow-md hover:shadow-lg transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2.5 border-2 border-[#8b9d77]/60"
                >
                  <Calculator className="w-5 h-5 sm:w-6 sm:h-6 text-[#8b9d77]" />
                  <span>{isUrdu ? 'حساب لگائیں' : 'Calculate Cost'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  title={isUrdu ? 'صاف کریں' : 'Reset'}
                  className="p-4 sm:p-4.5 bg-white border-2 border-[#d5d5c5] hover:bg-[#f0f0e4] active:bg-[#e4e4d6] text-[#4a4a35] rounded-2xl font-bold transition-all active:scale-[0.98] cursor-pointer shadow-2xs"
                >
                  <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6" />
                </button>
              </div>
            </div>
          ) : (
            /* RESULT BREAKDOWN SCREEN */
            <div className="w-full space-y-3.5 py-1">
              <div className="w-full flex items-center justify-between pb-3 shrink-0 border-b border-[#e0e0d2]">
                <div className="flex items-center gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white border border-[#ecece0] p-0.5 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                    <PublicImage
                      fileName="trip-icon.png"
                      alt="Trip Expense and Freight Cost Summary"
                      width={40}
                      height={40}
                      className="w-full h-full object-cover rounded-xl"
                      fallbackIcon={<Calculator className="w-5 h-5 text-[#8b9d77]" />}
                    />
                  </div>
                  <div>
                    <h1 className="text-base sm:text-lg font-bold text-[#4a4a35] leading-tight">
                      {isUrdu ? 'سفری لاگت اور اخراجات کا نتیجہ' : 'Trip Cost Result Breakdown'}
                    </h1>
                    <p className="text-xs text-[#8e8e75]">
                      {lastCalc?.origin} ➔ {lastCalc?.dest}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('input');
                    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch {}
                  }}
                  className="px-3 py-2 bg-white border border-[#ecece0] hover:bg-[#eaeae0] text-[#4a4a35] rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                >
                  <ArrowLeft className={`w-3.5 h-3.5 ${isUrdu ? 'rotate-180' : ''}`} />
                  <span>{isUrdu ? 'ترمیم کریں' : 'Edit Input'}</span>
                </button>
              </div>

              {lastCalc && (
                <div className="w-full space-y-3.5 py-2">
                  <div className="bg-[#8b9d77] text-white p-5 rounded-3xl shadow-md text-center space-y-1">
                    <span className="text-xs sm:text-sm font-bold opacity-90 block">
                      {isUrdu ? 'کل متوقع سفری اخراجات' : 'Total Estimated Trip Cost'}
                    </span>
                    <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight">
                      PKR {(Number(lastCalc.total) || 0).toLocaleString('en-US')}
                    </div>
                    <span className="text-xs opacity-80 block">
                      {lastCalc.dist} KM {lastCalc.isReturn ? (isUrdu ? '(راؤنڈ ٹرپ دگنا فاصلہ)' : '(Round Trip 2x Distance)') : ''}
                    </span>
                  </div>

                  {/* Breakdown Table Card */}
                  <div className="bg-white p-4 rounded-3xl border-2 border-[#e0e0d2] shadow-2xs space-y-2.5 text-xs sm:text-sm">
                    <div className="flex items-center justify-between pb-2 border-b border-[#ecece0]">
                      <span className="font-bold text-[#4a4a35]">{isUrdu ? 'ڈیزل ریٹ و ایوریج:' : 'Diesel Rate & Mileage:'}</span>
                      <span className="font-mono font-bold text-[#383827]">
                        PKR {lastCalc.fuelRateVal} / Ltr ({lastCalc.mileageVal} KM/L)
                      </span>
                    </div>

                    <div className="flex items-center justify-between pb-2 border-b border-[#ecece0]">
                      <span className="font-bold text-[#4a4a35]">{isUrdu ? 'ڈیزل کی کھپت:' : 'Fuel Consumption:'}</span>
                      <span className="font-mono font-bold text-[#383827]">{lastCalc.consumed} Liters</span>
                    </div>

                    <div className="flex items-center justify-between pb-2 border-b border-[#ecece0]">
                      <span className="font-bold text-[#4a4a35]">{isUrdu ? 'ڈیزل کا کل خرچہ:' : 'Total Fuel Cost:'}</span>
                      <span className="font-mono font-bold text-[#383827]">{fmtCurrency(lastCalc.fuelCost)}</span>
                    </div>

                    <div className="flex items-center justify-between pb-2 border-b border-[#ecece0]">
                      <span className="font-bold text-[#4a4a35]">{isUrdu ? 'ڈرائیور + ٹول + دیگر (ایک لائن، ٹول شامل):' : 'Driver + Toll + Other (one line, toll included):'}</span>
                      <span className="font-mono font-bold text-[#383827]">{fmtCurrency(lastCalc.combinedExpensesVal || 0)}</span>
                    </div>

                    <div className="flex items-center justify-between pt-1 font-black text-sm text-[#4a4a35]">
                      <span>{isUrdu ? 'کل واصل خرچہ:' : 'Net Total Trip Cost:'}</span>
                      <span className="font-mono text-base text-[#8b9d77]">{fmtCurrency(lastCalc.total)}</span>
                    </div>
                  </div>

                  {saveSuccess && (
                    <div className="bg-[#eef4ea] border border-[#8b9d77] text-[#3d5a2d] p-3 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 shadow-2xs">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#8b9d77] shrink-0" />
                        <span>{isUrdu ? 'یہ ٹرپ سفر ڈائری لاگز میں محفوظ کر لیا گیا ہے۔' : 'Trip saved to Trip Diary logs.'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('diary')}
                        className="px-2.5 py-1 bg-[#8b9d77] text-white rounded-lg text-xs font-bold shadow-2xs shrink-0 cursor-pointer"
                      >
                        {isUrdu ? 'ڈائری دیکھیں' : 'View Diary'}
                      </button>
                    </div>
                  )}

                  {copyToast && (
                    <div className="bg-emerald-50 border-2 border-emerald-400 text-emerald-950 p-2.5 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm animate-in fade-in">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>{isUrdu ? 'واٹس ایپ ٹیکسٹ میسج کاپی ہو گیا! 📲' : 'WhatsApp message copied! 📲'}</span>
                    </div>
                  )}

                  <div className="w-full pt-3 pb-6 shrink-0 space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={handleQuickWhatsAppText}
                        className="min-h-[50px] py-2.5 px-2 bg-[#25D366] hover:bg-[#20bd5a] text-white rounded-2xl font-bold text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex flex-col items-center justify-center gap-1"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>{isUrdu ? 'واٹس ایپ 📲' : 'WhatsApp 📲'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isExportingPdf}
                        onClick={handleExportPDF}
                        className={`min-h-[50px] py-2.5 px-2 text-white rounded-2xl font-bold text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex flex-col items-center justify-center gap-1 ${
                          isExportingPdf ? 'bg-[#4a4a35]/70 opacity-80 cursor-wait' : 'bg-[#4a4a35] hover:bg-[#383827]'
                        }`}
                      >
                        <FileDown className={`w-4 h-4 text-[#8b9d77] ${isExportingPdf ? 'animate-bounce' : ''}`} />
                        <span>{isExportingPdf ? (isUrdu ? 'بن رہی ہے...' : 'Generating...') : (isUrdu ? 'پی ڈی ایف 📄' : 'PDF 📄')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSaveToDiary}
                        className="min-h-[50px] py-2.5 px-2 bg-white border-2 border-[#8b9d77] text-[#4a4a35] hover:bg-[#eef4ea] rounded-2xl font-bold text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex flex-col items-center justify-center gap-1"
                      >
                        <BookmarkPlus className="w-4 h-4 text-[#8b9d77]" />
                        <span>{isUrdu ? 'ڈائری محفوظ 💾' : 'Save Trip 💾'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => { setViewMode('input'); }}
                      className="w-full py-3 bg-white border border-[#e0e0d2] text-[#4a4a35] hover:bg-[#f6f5ee] rounded-2xl font-bold text-xs shadow-2xs transition-all active:scale-95 cursor-pointer text-center"
                    >
                      {isUrdu ? 'نیا ٹرپ حساب کریں' : 'New Trip Calculation'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* TAB 2: SAFAR DIARY (سفر ڈائری لاگز) VIEW */}
      {activeTab === 'diary' && (
        <div className="w-full space-y-4">
          {/* Summary Stats Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3.5 bg-white rounded-2xl border border-[#ecece0] text-center shadow-2xs">
              <span className="text-[11px] text-[#8e8e75] font-bold block mb-0.5">
                {isUrdu ? 'کل محفوظ ٹرپس' : 'Total Trips'}
              </span>
              <span className="font-mono text-xl font-black text-[#4a4a35]">
                {trips.length}
              </span>
            </div>

            <div className="p-3.5 bg-white rounded-2xl border border-[#ecece0] text-center shadow-2xs">
              <span className="text-[11px] text-[#8e8e75] font-bold block mb-0.5">
                {isUrdu ? 'کل ڈیزل کھپت' : 'Fuel Consumed'}
              </span>
              <span className="font-mono text-xl font-black text-[#8b9d77]">
                {totalFuelConsumed.toFixed(0)} <span className="text-xs">L</span>
              </span>
            </div>

            <div className="p-3.5 bg-white rounded-2xl border border-[#ecece0] text-center shadow-2xs">
              <span className="text-[11px] text-[#8e8e75] font-bold block mb-0.5">
                {isUrdu ? 'کل سفری اخراجات' : 'Total Expenses'}
              </span>
              <span className="font-mono text-sm sm:text-base font-black text-emerald-800">
                Rs {totalExpenses.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Search & Action Bar */}
          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center bg-white border-2 border-[#e0e0d2] rounded-2xl px-3 py-2 shadow-2xs focus-within:border-[#8b9d77]">
              <Search className="w-4 h-4 text-[#8b9d77] shrink-0 mr-1.5" />
              <input
                type="text"
                value={diarySearch}
                onChange={(e) => setDiarySearch(e.target.value)}
                placeholder={isUrdu ? 'ٹرپ یا شہر کا نام تلاش کریں...' : 'Search trip or city...'}
                className="w-full bg-transparent text-xs sm:text-sm font-bold text-[#4a4a35] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('calculator')}
              className="px-3.5 py-2.5 bg-[#8b9d77] hover:bg-[#798a67] text-white rounded-2xl font-bold text-xs shadow-2xs transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>{isUrdu ? 'نیا ٹرپ' : 'New Trip'}</span>
            </button>
          </div>

          {/* Saved Trips List */}
          <div className="space-y-3 pt-1">
            {filteredTrips.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-3xl border-2 border-dashed border-[#ecece0]">
                <BookOpen className="w-10 h-10 text-[#8e8e75]/50 mx-auto mb-2" />
                <p className="text-sm font-bold text-[#8e8e75]">
                  {isUrdu ? 'سفر ڈائری میں کوئی ٹرپ محفوظ نہیں ہے۔' : 'No trip records saved in Trip Diary.'}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('calculator')}
                  className="mt-3 px-4 py-2 bg-[#8b9d77] text-white rounded-xl text-xs font-bold shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isUrdu ? 'پہلا ٹرپ حساب کریں' : 'Calculate First Trip'}</span>
                </button>
              </div>
            ) : (
              filteredTrips.map((trip) => (
                <div
                  key={trip.id}
                  className="bg-white p-4 rounded-3xl border-2 border-[#ecece0] hover:border-[#8b9d77] shadow-2xs transition-all space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#4a4a35]">
                          {trip.name}
                        </span>
                        {trip.isReturn && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8b9d77]/15 text-[#4a5e38]">
                            {isUrdu ? 'راؤنڈ ٹرپ' : 'Round Trip'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#8e8e75] mt-0.5 font-mono">
                        {trip.dist} KM • {trip.consumed} L ({trip.fuelType || 'Diesel'})
                      </p>
                    </div>

                    <div className={`${isUrdu ? 'text-left' : 'text-right'} shrink-0`}>
                      <span className="font-mono font-black text-base text-[#4a4a35] block">
                        Rs {(trip.total || 0).toLocaleString()}
                      </span>
                      <span className="text-[10px] text-[#8e8e75] font-mono">
                        {trip.date}
                      </span>
                    </div>
                  </div>

                  {/* Net profit / income if available */}
                  {trip.netProfit !== undefined && (
                    <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-bold">{isUrdu ? 'خالص بچت / نفع:' : 'Net Profit:'}</span>
                      <span className={`font-mono font-bold ${trip.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        Rs {trip.netProfit.toLocaleString()}
                      </span>
                    </div>
                  )}

                  {/* Trip Card Footer Actions */}
                  <div className="flex items-center justify-between pt-2 border-t border-[#f0f0e4]">
                    <span className="text-[11px] text-[#8e8e75]">
                      {isUrdu ? 'محفوظ شدہ ریکارڈر' : 'Saved Log'}
                    </span>

                    <button
                      type="button"
                      onClick={() => onDeleteTrip(trip.id)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer flex items-center gap-1 text-xs font-bold"
                      title={isUrdu ? 'ٹرپ حذف کریں' : 'Delete Trip'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isUrdu ? 'حذف کریں' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {trips.length > 0 && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={onClearAllTrips}
                className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-2xl text-xs font-bold transition-all cursor-pointer border border-rose-200"
              >
                {isUrdu ? 'تمام ڈائری لاگز صاف کریں' : 'Clear All Diary Logs'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
