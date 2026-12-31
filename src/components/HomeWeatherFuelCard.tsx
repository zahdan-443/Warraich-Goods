import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Fuel, 
  Calendar as CalendarIcon, 
  CloudSun, 
  RefreshCw, 
  CloudRain, 
  Sun, 
  Cloud, 
  CloudFog, 
  Wind, 
  Droplets, 
  Eye, 
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  Sparkles,
  MapPin,
  CheckCircle2,
  AlertCircle,
  FileText,
  Plus,
  Trash2,
  X,
  Navigation,
  Loader2,
  HelpCircle,
  ArrowRight,
  Bell,
  BellRing,
  Phone,
  Radio
} from 'lucide-react';
import { Language } from '../types';
import { 
  fetchLiveFuelPrices, 
  getStoredFuelPrices, 
  FuelPricesData 
} from '../utils/fuelPrice';
import { PAKISTAN_CITIES_MASTER } from '../utils/pakistanCitiesData';
import { findNearestCity } from '../utils/hazardReports';
import {
  SAMUNDRI_DEFAULT_CITY,
  checkAndDispatchLocationAdvisory,
  clearCachedGpsLocation,
  decodeWeatherAndMotorway,
  getCachedGpsLocation,
  saveLastGpsLocation
} from '../utils/dailyDigestNotification';
import { getPakistanDateKey, msUntilNextPakistanMidnight } from '../utils/dateUtils';
import {
  AutomatedMotorwayAdvisory,
  NHMP_ADVISORY_URL,
  fetchAutomatedMotorwayAdvisory
} from '../utils/motorwayAdvisory';

interface OperationalSummaryItem {
  id: string;
  text: string;
  date: string;
  category?: 'alert' | 'note' | 'trip';
}

interface HomeWeatherFuelCardProps {
  lang: Language;
  onApplyRates?: (diesel?: any, petrol?: any, cng?: any) => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

export const HomeWeatherFuelCard: React.FC<HomeWeatherFuelCardProps> = ({
  lang = 'ur',
  onApplyRates,
  onOpenTerms,
  onOpenPrivacy
}) => {
  const isUrdu = lang === 'ur';

  const handleApplyFuelBenchmark = () => {
    if (onApplyRates) {
      (onApplyRates as any)(dieselPrice, petrolPrice, hiOctanePrice);
      setFuelStatusMsg({
        type: 'success',
        text: isUrdu ? 'سرکاری ریٹس کامیابی سے ٹرپ کیلکولیٹر اور کھاتہ پر لاگو ہو گئے' : 'Official rates applied to Trip Calculator'
      });
    }
  };

  // --- Fuel Prices State ---
  const initialFuel = getStoredFuelPrices();
  const [dieselPrice, setDieselPrice] = useState(initialFuel.diesel);
  const [petrolPrice, setPetrolPrice] = useState(initialFuel.petrol);
  const [hiOctanePrice, setHiOctanePrice] = useState(initialFuel.hiOctane);
  const [ldoPrice, setLdoPrice] = useState(initialFuel.ldo);
  const [skoPrice, setSkoPrice] = useState(initialFuel.kerosene);
  const [effectiveDate, setEffectiveDate] = useState(initialFuel.effectiveDate);
  const [fuelLastUpdated, setFuelLastUpdated] = useState(initialFuel.lastUpdated);
  const [fuelCheckedToday, setFuelCheckedToday] = useState<boolean>(
    Boolean(initialFuel.lastCheckedPktDate && initialFuel.lastCheckedPktDate === getPakistanDateKey())
  );
  const [fuelLoading, setFuelLoading] = useState(false);
  const [fuelStatusMsg, setFuelStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // --- Weather & Location State ---
  const [selectedCityId, setSelectedCityId] = useState<string>(() => {
    try {
      return localStorage.getItem('wg_home_selected_city') || 'samundri';
    } catch {
      return 'samundri';
    }
  });

  const [locatingUser, setLocatingUser] = useState(false);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);
  const [showLocationRationale, setShowLocationRationale] = useState(false);
  const [isCurrentGpsActive, setIsCurrentGpsActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('wg_gps_weather_enabled') === 'true';
    } catch {
      return false;
    }
  });

  const [weatherData, setWeatherData] = useState<{
    temp: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    visibilityKm: number;
    conditionUr: string;
    conditionEn: string;
    iconType: 'sun' | 'cloud' | 'rain' | 'fog' | 'wind';
    roadStatusUr: string;
    roadStatusEn: string;
    cityNameUr: string;
    cityNameEn: string;
    warning?: string;
    updatedAt?: string;
  } | null>(() => {
    try {
      const cached = localStorage.getItem('wg_home_weather_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < 30 * 60 * 1000 && (!parsed.cityId || parsed.cityId === selectedCityId)) {
          return parsed.data;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [motorwayAdvisory, setMotorwayAdvisory] = useState<AutomatedMotorwayAdvisory | null>(() => {
    try {
      const cached = localStorage.getItem('wg_home_motorway_advisory_cache');
      if (cached) {
        const parsed = JSON.parse(cached) as { timestamp?: number; data?: AutomatedMotorwayAdvisory };
        if (parsed?.timestamp && Date.now() - parsed.timestamp < 15 * 60 * 1000 && parsed.data) {
          return parsed.data;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  // --- Operational Summary State ---
  // STRICT RULE: Only show operational summary if items exist! No placeholder/mock summary when empty.
  const [summaryList, setSummaryList] = useState<OperationalSummaryItem[]>(() => {
    try {
      const saved = localStorage.getItem('wg_operational_summaries');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });
  const [showAddSummaryModal, setShowAddSummaryModal] = useState(false);
  const [newSummaryText, setNewSummaryText] = useState('');
  const [newSummaryCategory, setNewSummaryCategory] = useState<'alert' | 'note' | 'trip'>('note');

  // Find active city in predefined master list
  const selectedCity = PAKISTAN_CITIES_MASTER.find(c => c.id === selectedCityId) || 
                       PAKISTAN_CITIES_MASTER.find(c => c.id === 'samundri') || 
                       PAKISTAN_CITIES_MASTER[0];

  // Date String in Pakistani Locale
  const todayDateString = (() => {
    try {
      const now = new Date();
      return now.toLocaleDateString(isUrdu ? 'ur-PK' : 'en-PK', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch {
      return new Date().toDateString();
    }
  })();

  const currentTimeString = (() => {
    try {
      return new Date().toLocaleTimeString(isUrdu ? 'ur-PK' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  })();

  // Fetch Live Weather + Automated ICAO METAR Ground Sensors + Geo News Motorway Feed
  const fetchWeatherForCoords = useCallback(async (
    lat: number, 
    lng: number, 
    cityNameEn: string, 
    cityNameUr: string, 
    cityIdKey: string
  ) => {
    setWeatherLoading(true);
    setWeatherError(null);
    setLocationStatus(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,visibility&timezone=Asia%2FKarachi&_t=${Date.now()}`;
      
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 12000) : null;

      const weatherPromise = (async () => {
        try {
          const resp = await fetch(url, {
            cache: 'no-store',
            signal: controller ? controller.signal : undefined
          });
          if (!resp.ok) throw new Error('Weather API error');
          return await resp.json();
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
      })();

      const advisoryPromise = fetchAutomatedMotorwayAdvisory(lat, lng).catch(() => null);

      const [weatherResult, advisoryResult] = await Promise.allSettled([weatherPromise, advisoryPromise]);
      const advisory = advisoryResult.status === 'fulfilled' ? advisoryResult.value : null;

      if (advisory) {
        setMotorwayAdvisory(advisory);
        try {
          localStorage.setItem('wg_home_motorway_advisory_cache', JSON.stringify({
            cityId: cityIdKey,
            data: advisory,
            timestamp: Date.now()
          }));
        } catch {
          // ignore
        }
      }

      if (weatherResult.status !== 'fulfilled') {
        throw weatherResult.reason;
      }

      const data = weatherResult.value;
      const current = data.current || {};
      const decoded = decodeWeatherAndMotorway({
        ...current,
        groundVisibilityMeters: advisory?.metar?.visibilityMeters ?? undefined,
        groundFogSeverity: advisory?.metar?.fogSeverity
      });

      let roadStatusUr = decoded.roadStatusUr;
      let roadStatusEn = decoded.roadStatusEn;
      let warning: string | undefined = undefined;
      if (advisory?.newsAlert?.status === 'closed') {
        warning = isUrdu ? 'موٹروے بندش / دھند خبر الرٹ' : 'Motorway Closure News Alert';
        roadStatusUr = `خبر الرٹ: ${advisory.newsAlert.title}`;
        roadStatusEn = `News Alert: ${advisory.newsAlert.title}`;
      } else if (decoded.fogWarning) {
        warning = isUrdu ? 'دھند کا انتباہ: حدِ نگاہ کم' : 'Fog Warning: Low Visibility';
      } else if (decoded.rainWarning && decoded.safetyLevel === 'alert') {
        warning = isUrdu ? 'بارش و طوفان کا الرٹ' : 'Storm Alert';
      } else if (decoded.windWarning) {
        warning = isUrdu ? 'تیز ہواؤں کا انتباہ' : 'High Wind Alert';
      }

      const weatherObj = {
        temp: decoded.temp,
        feelsLike: decoded.apparentTemp,
        humidity: decoded.humidity,
        windSpeed: decoded.windSpeed,
        visibilityKm: decoded.visibilityKm,
        conditionUr: decoded.conditionUr,
        conditionEn: decoded.conditionEn,
        iconType: decoded.iconType,
        roadStatusUr,
        roadStatusEn,
        cityNameUr,
        cityNameEn,
        warning,
        updatedAt: new Date().toLocaleTimeString(isUrdu ? 'ur-PK' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit'
        })
      };

      setWeatherData(weatherObj);
      try {
        localStorage.setItem('wg_home_weather_cache', JSON.stringify({
          cityId: cityIdKey,
          data: weatherObj,
          timestamp: Date.now()
        }));
      } catch {
        // ignore
      }

      if (
        decoded.fogWarning ||
        decoded.rainWarning ||
        decoded.windWarning ||
        decoded.safetyLevel !== 'safe' ||
        advisory?.advisoryLevel === 'alert'
      ) {
        const matchedMaster = PAKISTAN_CITIES_MASTER.find(c => c.id === cityIdKey);
        const advisoryLocation = matchedMaster
          ? {
              source: (isCurrentGpsActive ? 'gps' : 'default') as 'gps' | 'default',
              cityId: matchedMaster.id,
              cityUr: cityNameUr,
              cityEn: cityNameEn,
              lat,
              lng,
              highways: matchedMaster.highways
            }
          : {
              ...SAMUNDRI_DEFAULT_CITY,
              cityId: cityIdKey,
              cityUr: cityNameUr,
              cityEn: cityNameEn,
              lat,
              lng
            };
        checkAndDispatchLocationAdvisory(
          lang,
          advisoryLocation,
          { ...decoded, roadStatusUr, roadStatusEn },
          undefined,
          { force: false }
        ).catch(() => {});
      }
    } catch (err) {
      // No fabricated offline values. Keep only real cached data (labelled by
      // its updated time); otherwise show unavailable placeholders + the error.
      setWeatherError(err instanceof Error ? err.message : 'Weather fetch failed');
      if (!weatherData) setWeatherData(null);
    } finally {
      setWeatherLoading(false);
    }
  }, [isUrdu, isCurrentGpsActive, lang]);

  // Google Play & Palm Store Compliant On-Demand Location Detection
  const handleDetectCurrentLocation = () => {
    if (!('geolocation' in navigator)) {
      clearCachedGpsLocation();
      setIsCurrentGpsActive(false);
      setSelectedCityId('samundri');
      fetchWeatherForCoords(
        SAMUNDRI_DEFAULT_CITY.lat,
        SAMUNDRI_DEFAULT_CITY.lng,
        SAMUNDRI_DEFAULT_CITY.cityEn,
        SAMUNDRI_DEFAULT_CITY.cityUr,
        SAMUNDRI_DEFAULT_CITY.cityId
      );
      setLocationStatus(
        isUrdu
          ? 'ڈیوائس میں لوکیشن کی سہولت موجود نہیں، سمندری (ڈیفالٹ) فعال ہے۔'
          : 'Geolocation unavailable — Samundri set as default.'
      );
      return;
    }

    setLocatingUser(true);
    setLocationStatus(isUrdu ? 'موجودہ مقام حاصل کیا جا رہا ہے...' : 'Detecting current GPS position...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        // Persist & resolve closest Pakistani city from master logistics registry
        const resolved = saveLastGpsLocation({ lat: latitude, lng: longitude });
        const nearest = findNearestCity(latitude, longitude);
        const matchedCityMaster = nearest ? PAKISTAN_CITIES_MASTER.find(c => c.nameEn.toLowerCase() === nearest.nameEn.toLowerCase()) : null;

        const cityIdToSet = matchedCityMaster ? matchedCityMaster.id : resolved.cityId;
        const resolvedUr = resolved.cityUr;
        const resolvedEn = resolved.cityEn;

        setSelectedCityId(cityIdToSet);
        setIsCurrentGpsActive(true);
        try {
          localStorage.setItem('wg_home_selected_city', cityIdToSet);
          localStorage.setItem('wg_gps_weather_enabled', 'true');
        } catch {
          // ignore
        }

        fetchWeatherForCoords(latitude, longitude, resolvedEn, resolvedUr, cityIdToSet);
        setLocatingUser(false);
        setLocationStatus(isUrdu ? `📍 مقام: ${resolvedUr} — موسم اپڈیٹ ہو رہا ہے` : `📍 Detected: ${resolvedEn} — updating weather`);
        setTimeout(() => setLocationStatus(null), 4000);
      },
      (error) => {
        setLocatingUser(false);
        clearCachedGpsLocation();
        setIsCurrentGpsActive(false);
        setSelectedCityId('samundri');
        try {
          localStorage.setItem('wg_home_selected_city', 'samundri');
          localStorage.setItem('wg_gps_weather_enabled', 'false');
        } catch {
          // ignore
        }
        fetchWeatherForCoords(
          SAMUNDRI_DEFAULT_CITY.lat,
          SAMUNDRI_DEFAULT_CITY.lng,
          SAMUNDRI_DEFAULT_CITY.cityEn,
          SAMUNDRI_DEFAULT_CITY.cityUr,
          SAMUNDRI_DEFAULT_CITY.cityId
        );
        let msg = isUrdu
          ? 'لوکیشن دستیاب نہیں — سمندری بطور ڈیفالٹ فعال ہے۔ آپ لسٹ سے شہر بدل سکتے ہیں۔'
          : 'GPS unavailable — Samundri active as default. You can also select a city from the list.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = isUrdu
            ? 'لوکیشن کی اجازت نہیں ملی — سمندری بطور ڈیفالٹ فعال ہے۔ آپ لسٹ سے شہر منتخب کر سکتے ہیں۔'
            : 'Location permission denied — Samundri active as default. Pick any city manually from the list.';
        }
        setLocationStatus(msg);
        setTimeout(() => setLocationStatus(null), 5000);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  // Fetch fuel prices
  const fetchFuel = useCallback(async (force = false) => {
    setFuelLoading(true);
    setFuelStatusMsg(null);
    try {
      const data: FuelPricesData = await fetchLiveFuelPrices(force);
      setDieselPrice(data.diesel);
      setPetrolPrice(data.petrol);
      setHiOctanePrice(data.hiOctane);
      setLdoPrice(data.ldo);
      setSkoPrice(data.kerosene);
      setEffectiveDate(data.effectiveDate);
      setFuelLastUpdated(data.lastUpdated);
      const checkedToday = Boolean(data.lastCheckedPktDate && data.lastCheckedPktDate === getPakistanDateKey());
      setFuelCheckedToday(checkedToday);
      if (force) {
        setFuelStatusMsg({
          type: data.isFallback ? 'error' : 'success',
          text: data.isManualOverride
            ? (isUrdu ? `پمپ کا دستی ریٹ فعال ہے (${data.effectiveDate})` : `Manual pump override active (${data.effectiveDate})`)
            : data.isFallback
            ? (isUrdu ? `لائیو فیڈ دستیاب نہیں — آخری محفوظ / سرکاری ریٹ فعال ہے (${data.effectiveDate})` : `Live feed offline — cached / official rates active (${data.effectiveDate})`)
            : (isUrdu
                ? `لائیو چیک مکمل (${data.lastUpdated}) — تازہ ترین سرکاری نوٹیفکیشن ${data.effectiveDate} فعال ہے`
                : `Live check complete (${data.lastUpdated}) — Latest OGRA/PSO notification (${data.effectiveDate}) active`)
        });
      }
    } catch {
      const fallback = getStoredFuelPrices();
      setDieselPrice(fallback.diesel);
      setPetrolPrice(fallback.petrol);
    } finally {
      setFuelLoading(false);
    }
  }, [isUrdu, onApplyRates]);

  const lastSyncedPktDateRef = useRef<string>(getPakistanDateKey());

  // Initial load, live fuel update subscription & 12:00 AM PKT midnight rollover auto-refresh
  useEffect(() => {
    fetchFuel(false);
    const cachedGps = isCurrentGpsActive ? getCachedGpsLocation(24 * 60 * 60 * 1000) : null;
    if (cachedGps) {
      fetchWeatherForCoords(
        cachedGps.lat,
        cachedGps.lng,
        cachedGps.cityEn,
        cachedGps.cityUr,
        cachedGps.cityId
      );
    } else if (selectedCity) {
      fetchWeatherForCoords(
        selectedCity.lat,
        selectedCity.lng,
        selectedCity.nameEn,
        selectedCity.nameUr,
        selectedCity.id
      );
    }

    const handleGlobalFuelUpdate = (e: any) => {
      if (e?.detail) {
        const d: FuelPricesData = e.detail;
        setDieselPrice(d.diesel);
        setPetrolPrice(d.petrol);
        setHiOctanePrice(d.hiOctane);
        setLdoPrice(d.ldo);
        setSkoPrice(d.kerosene);
        setEffectiveDate(d.effectiveDate);
        setFuelLastUpdated(d.lastUpdated);
        setFuelCheckedToday(Boolean(d.lastCheckedPktDate && d.lastCheckedPktDate === getPakistanDateKey()));
      }
    };

    let midnightTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNextPktMidnightRefresh = () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      const delayMs = msUntilNextPakistanMidnight(Date.now(), 5000);
      midnightTimer = setTimeout(() => {
        lastSyncedPktDateRef.current = getPakistanDateKey();
        fetchFuel(true);
        scheduleNextPktMidnightRefresh();
      }, delayMs);
    };

    const handlePktDayResumeCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const nowPktDate = getPakistanDateKey();
      if (nowPktDate && nowPktDate !== lastSyncedPktDateRef.current) {
        lastSyncedPktDateRef.current = nowPktDate;
        fetchFuel(true);
        scheduleNextPktMidnightRefresh();
      }
    };

    scheduleNextPktMidnightRefresh();
    window.addEventListener('fuelPricesUpdated', handleGlobalFuelUpdate);
    window.addEventListener('focus', handlePktDayResumeCheck);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handlePktDayResumeCheck);
    }

    return () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      window.removeEventListener('fuelPricesUpdated', handleGlobalFuelUpdate);
      window.removeEventListener('focus', handlePktDayResumeCheck);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handlePktDayResumeCheck);
      }
    };
  }, []);

  const handleCityChange = (cityId: string) => {
    setSelectedCityId(cityId);
    setIsCurrentGpsActive(false);
    try {
      localStorage.setItem('wg_home_selected_city', cityId);
      localStorage.setItem('wg_gps_weather_enabled', 'false');
    } catch {
      // ignore
    }
    const c = PAKISTAN_CITIES_MASTER.find(item => item.id === cityId);
    if (c) {
      fetchWeatherForCoords(c.lat, c.lng, c.nameEn, c.nameUr, c.id);
    }
  };

  const handleSyncAll = () => {
    fetchFuel(true);
    if (selectedCity) {
      fetchWeatherForCoords(selectedCity.lat, selectedCity.lng, selectedCity.nameEn, selectedCity.nameUr, selectedCity.id);
    }
  };

  // Add operational summary item
  const handleAddSummary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSummaryText.trim()) return;
    const newItem: OperationalSummaryItem = {
      id: `sum-${Date.now()}`,
      text: newSummaryText.trim(),
      date: new Date().toLocaleDateString(isUrdu ? 'ur-PK' : 'en-PK', { day: 'numeric', month: 'short' }),
      category: newSummaryCategory
    };
    const updated = [newItem, ...summaryList];
    setSummaryList(updated);
    try {
      localStorage.setItem('wg_operational_summaries', JSON.stringify(updated));
    } catch {
      // ignore
    }
    setNewSummaryText('');
    setShowAddSummaryModal(false);
  };

  const handleDeleteSummary = (id: string) => {
    const updated = summaryList.filter(item => item.id !== id);
    setSummaryList(updated);
    try {
      localStorage.setItem('wg_operational_summaries', JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const renderWeatherIcon = () => {
    if (!weatherData) return <Sun className="w-5 h-5 text-amber-500" />;
    switch (weatherData.iconType) {
      case 'cloud':
        return <Cloud className="w-5 h-5 text-slate-500" />;
      case 'rain':
        return <CloudRain className="w-5 h-5 text-blue-500" />;
      case 'fog':
        return <CloudFog className="w-5 h-5 text-teal-600" />;
      case 'wind':
        return <Wind className="w-5 h-5 text-sky-600" />;
      default:
        return <Sun className="w-5 h-5 text-amber-500 animate-[spin_12s_linear_infinite]" />;
    }
  };

  return (
    <div className="bg-white rounded-[32px] sm:rounded-[36px] border border-[#ecece0] p-4 sm:p-6 shadow-sm space-y-4 transition-all max-w-full min-w-0 overflow-hidden">
      {/* Top Header: Unified Date, City Selector & Live Weather Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#ecece0]">
        {/* Left: Date & Clock */}
        <div className="flex items-center gap-2.5">
          <div className="p-2 sm:p-2.5 bg-[#8b9d77]/15 rounded-2xl text-[#5a5a40] border border-[#8b9d77]/30 shrink-0">
            <CalendarIcon className="w-4 h-4 sm:w-5 sm:h-5 text-[#62774f]" />
          </div>
          <div>
            <div className="font-serif font-bold text-sm sm:text-base text-[#4a4a35] flex items-center gap-2">
              <span>{todayDateString}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#f4f4ea] text-[#62774f] font-bold border border-[#e2e2d0]">
                {currentTimeString}
              </span>
            </div>
            <div className="text-[11px] text-[#8e8e75] mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span>{isUrdu ? 'پاکستان معیاری وقت (PST)' : 'Pakistan Standard Time'}</span>
              <span>·</span>
              <span className="text-emerald-700 font-medium">
                {isUrdu ? 'اوگرا / پی ایس او ریٹ و موٹروے ویدر' : 'OGRA POL & Motorway Weather'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Weather Location Controls with GPS On-Demand Button */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {/* On-Demand GPS Location Button (Google Play Compliant) */}
          <button
            type="button"
            onClick={handleDetectCurrentLocation}
            disabled={locatingUser}
            title={isUrdu ? 'موجودہ مقام کے مطابق موسم اپ ڈیٹ کریں' : 'Update weather by current location'}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs border ${
              isCurrentGpsActive 
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100' 
                : 'bg-[#fdfbf7] text-[#4a4a35] border-[#ecece0] hover:border-[#8b9d77]'
            }`}
          >
            {locatingUser ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
            ) : (
              <Navigation className={`w-3.5 h-3.5 ${isCurrentGpsActive ? 'text-emerald-600 fill-emerald-600' : 'text-[#8b9d77]'}`} />
            )}
            <span className="text-[11px]">
              {locatingUser ? (isUrdu ? 'لوکیشن...' : 'Locating...') : (isUrdu ? 'میری لوکیشن' : 'My Location')}
            </span>
          </button>

          {/* City Dropdown Selector (Manual Fallback Option) */}
          <div className="relative inline-flex items-center bg-[#fdfbf7] border border-[#ecece0] rounded-xl px-2 py-1 text-xs text-[#4a4a35] shadow-2xs hover:border-[#8b9d77]">
            <MapPin className={`w-3.5 h-3.5 text-[#8b9d77] ${isUrdu ? 'ml-1' : 'mr-1'} shrink-0`} />
            <select
              value={selectedCityId}
              onChange={(e) => handleCityChange(e.target.value)}
              aria-label={isUrdu ? 'شہر منتخب کریں' : 'Select City for Weather'}
              className={`bg-transparent text-xs font-bold text-[#4a4a35] focus:outline-none cursor-pointer ${isUrdu ? 'pl-4' : 'pr-4'}`}
            >
              {PAKISTAN_CITIES_MASTER.map(c => (
                <option key={c.id} value={c.id}>
                  {isUrdu ? c.nameUr : c.nameEn}
                </option>
              ))}
            </select>
            <ChevronDown className={`w-3 h-3 text-slate-400 pointer-events-none absolute ${isUrdu ? 'left-1.5' : 'right-1.5'}`} />
          </div>

          <button
            type="button"
            onClick={handleSyncAll}
            disabled={fuelLoading || weatherLoading}
            title={isUrdu ? 'ریٹس اور موسم کو فوری تازہ کریں' : 'Sync fuel rates & weather'}
            className="px-3 py-1.5 bg-[#4a5e38] hover:bg-[#394a2b] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fuelLoading || weatherLoading ? 'animate-spin' : ''}`} />
            <span>{fuelLoading || weatherLoading ? (isUrdu ? 'اپڈیٹ...' : 'Syncing...') : (isUrdu ? 'تازہ کریں' : 'Sync')}</span>
          </button>
        </div>
      </div>

      {/* Location Status Notice Banner (if any) */}
      {locationStatus && (
        <div className="p-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center justify-between gap-2 animate-in fade-in">
          <div className="flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>{locationStatus}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setLocationStatus(null)}
            aria-label={isUrdu ? 'نوٹس بند کریں' : 'Dismiss notice'}
            className="text-blue-500 hover:text-blue-800 p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Middle Row: Live Weather Status Compact Card */}
      <div className="bg-gradient-to-r from-[#fbfbfa] via-[#f8f9f5] to-emerald-50/30 dark:from-[#1a1c22] dark:via-[#16181e] dark:to-[#16181e] p-3 sm:p-3.5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs shadow-2xs max-w-full min-w-0 overflow-hidden">
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#22252c] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs flex items-center justify-center shrink-0">
            {renderWeatherIcon()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5 min-w-0">
              <span className="font-bold text-sm text-[#4a4a35] dark:text-[#f8fafc] font-serif">
                {isUrdu 
                  ? (weatherData?.cityNameUr || selectedCity.nameUr) 
                  : (weatherData?.cityNameEn || selectedCity.nameEn)}
              </span>
              {isCurrentGpsActive && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                  {isUrdu ? 'جی پی ایس' : 'GPS'}
                </span>
              )}
              <span className="text-base font-extrabold font-mono text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                <bdi dir="ltr">{weatherData ? `${weatherData.temp}°C` : '--'}</bdi>
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                ({isUrdu ? 'محسوس:' : 'Feels:'} <bdi dir="ltr">{weatherData ? `${weatherData.feelsLike}°C` : '--'}</bdi>)
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 flex flex-col gap-0.5 min-w-0">
              <span className="font-semibold text-emerald-900 dark:text-emerald-300 break-words">
                {weatherData ? (isUrdu ? weatherData.conditionUr : weatherData.conditionEn) : (weatherLoading ? (isUrdu ? 'موسم لوڈ ہو رہا ہے…' : 'Loading weather…') : (isUrdu ? 'موسم دستیاب نہیں — NHMP 130 چیک کریں' : 'Weather unavailable — confirm NHMP 130'))}
              </span>
              <span className="text-[#8e8e75] dark:text-slate-400 break-words leading-snug">
                {weatherData ? (isUrdu ? weatherData.roadStatusUr : weatherData.roadStatusEn) : (isUrdu ? 'کوئی اندازہ نہیں دکھایا جا رہا' : 'No guessed values shown')}
              </span>
              {weatherData?.updatedAt && (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono">
                  {isUrdu ? `آخری اپڈیٹ: ${weatherData.updatedAt}` : `Last updated: ${weatherData.updatedAt}`}
                </span>
              )}
              {!weatherData && !weatherLoading && (
                <span className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold break-words">
                  {isUrdu ? 'آخری اپڈیٹ: کوئی نہیں' : 'Last updated: never'}
                  {weatherError ? ` · ${isUrdu ? 'خرابی' : 'Error'}: ${weatherError}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Weather Metrics: Visibility, Wind & Humidity (contained safely inside card on all phone widths) */}
        <div className="w-full md:w-auto max-w-full min-w-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] text-[#5a5a40] dark:text-slate-200 font-mono bg-white/80 dark:bg-[#16181e] px-2.5 py-2 rounded-xl border border-[#ecece0] dark:border-[#2d313b]">
          <div className="flex items-start gap-1.5 min-w-0 flex-1">
            <Eye className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
            <span className="min-w-0 break-words leading-snug">
              {weatherData
                ? (isUrdu ? 'حدِ نگاہ (کم قدر):' : 'Visibility (lower of forecast/ground):')
                : motorwayAdvisory?.metar?.visibilityKm != null
                  ? (isUrdu ? 'گراؤنڈ حدِ نگاہ صرف:' : 'Ground visibility only:')
                  : (isUrdu ? 'حدِ نگاہ دستیاب نہیں:' : 'Visibility unavailable:')}{' '}
              <b className="whitespace-nowrap">
                <bdi dir="ltr">
                  {weatherData ? `${weatherData.visibilityKm} km` : motorwayAdvisory?.metar?.visibilityKm != null ? `${motorwayAdvisory.metar.visibilityKm} km` : '--'}
                </bdi>
              </b>
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Wind className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <bdi dir="ltr">{weatherData ? `${weatherData.windSpeed}km/h` : '--'}</bdi>
            </div>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
            <div className="flex items-center gap-1 whitespace-nowrap">
              <Droplets className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
              <bdi dir="ltr">{weatherData ? `${weatherData.humidity}%` : '--'}</bdi>
            </div>
          </div>
        </div>
      </div>

      {/* Automated Ground Sensor (ICAO METAR) + Geo News + NHMP 130 Motorway Strip */}
      <div
        className={`max-w-full min-w-0 p-2.5 sm:p-3 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
          motorwayAdvisory?.advisoryLevel === 'alert'
            ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200'
            : motorwayAdvisory?.advisoryLevel === 'caution'
              ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
              : 'bg-[#f7f8f3] dark:bg-[#171a1f] border-[#e2e4d5] dark:border-[#2d313b] text-[#4a4a35] dark:text-slate-200'
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          {motorwayAdvisory?.advisoryLevel === 'alert' || motorwayAdvisory?.advisoryLevel === 'caution' ? (
            <AlertTriangle
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                motorwayAdvisory.advisoryLevel === 'alert' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'
              }`}
            />
          ) : (
            <Radio className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/90 dark:bg-[#22252c] border border-black/10 dark:border-white/10 font-mono">
                {motorwayAdvisory
                  ? `${motorwayAdvisory.station.icao} · ${motorwayAdvisory.station.corridors}`
                  : (isUrdu ? 'خودکار موٹروے سینسر' : 'Auto Motorway Sensor')}
              </span>
              {motorwayAdvisory?.metar?.visibilityKm !== null && motorwayAdvisory?.metar?.visibilityKm !== undefined && (
                <span className="text-[10px] font-mono font-bold opacity-85">
                  <bdi dir="ltr">
                    {isUrdu
                      ? `گراؤنڈ حدِ نگاہ: ${motorwayAdvisory.metar.visibilityKm} km`
                      : `Ground sensor vis: ${motorwayAdvisory.metar.visibilityKm} km (use lower value for safety)`}
                  </bdi>
                </span>
              )}
              {motorwayAdvisory?.newsAlert && (
                <a
                  href={motorwayAdvisory.newsAlert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] font-bold underline decoration-dotted hover:opacity-80 inline-flex items-center gap-1"
                >
                  <span>{motorwayAdvisory.newsAlert.source}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>
            <p className="text-[11px] font-semibold leading-snug">
              {motorwayAdvisory?.metar
                ? (isUrdu ? motorwayAdvisory.headlineUr : motorwayAdvisory.headlineEn)
                : motorwayAdvisory
                  ? (isUrdu
                      ? 'گراؤنڈ حدِ نگاہ دستیاب نہیں — روٹ صاف نہ سمجھیں، روانگی سے قبل NHMP 130 کنفرم کریں'
                      : 'Ground visibility unavailable — do not treat route as clear, confirm NHMP 130')
                  : (isUrdu
                      ? 'گراؤنڈ حدِ نگاہ چیک نہیں ہو سکی — روانگی سے قبل NHMP 130 کنفرم کریں'
                      : 'Ground visibility not checked — confirm NHMP 130 before departure')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 max-w-full shrink-0 self-end sm:self-center">
          <a
            href="tel:130"
            className="px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition-colors"
          >
            <Phone className="w-3 h-3" />
            <span>{isUrdu ? '130 ہیلپ لائن' : 'Call 130'}</span>
          </a>
          <a
            href={NHMP_ADVISORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#22252c] hover:bg-slate-50 dark:hover:bg-[#2a2e37] text-[#4a4a35] dark:text-slate-100 border border-[#d9dbc9] dark:border-[#373c48] text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs transition-colors"
          >
            <span>{isUrdu ? 'NHMP ایڈوائزری' : 'NHMP Advisory'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Fuel Rate Cards (Pakistan POL Monitor) - 1-Line Clean Diesel & Petrol */}
      <div className="space-y-2 pt-1">
        {/* Header: PSO / OGRA Official Tag + Effective Date + Refresh */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-emerald-900/10 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-300 font-bold text-[10px] tracking-wide border border-emerald-900/20 dark:border-emerald-700/50 flex items-center gap-1.5 font-sans">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-700 dark:bg-emerald-400 animate-pulse"></span>
              {isUrdu ? 'اوگرا / پی ایس او' : 'OGRA / PSO'}
            </span>
            <h3 className="font-serif font-bold text-xs sm:text-sm text-[#4a4a35] dark:text-[#f8fafc]">
              {isUrdu ? 'پاکستان پول ریٹ مانیٹر' : 'Pakistan POL Rates'}
            </h3>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <div className="text-right">
              <span className="text-[10px] font-mono text-[#8e8e75] dark:text-slate-400 block">
                {isUrdu ? 'مؤثر از:' : 'Effective:'} <b className="text-slate-700 dark:text-slate-200">{effectiveDate}</b>
              </span>
              {fuelCheckedToday && fuelLastUpdated && (
                <span className="text-[9.5px] font-mono text-emerald-700 dark:text-emerald-400 block">
                  {isUrdu ? `آج چیک: ${fuelLastUpdated}` : `Checked today: ${fuelLastUpdated}`}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => fetchFuel(true)}
              disabled={fuelLoading}
              title={isUrdu ? 'تازہ ترین سرکاری نرخ حاصل کریں' : 'Refresh official rates'}
              aria-label={isUrdu ? 'تازہ ترین سرکاری نرخ حاصل کریں' : 'Refresh official rates'}
              className="p-2 min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg hover:bg-[#ecece0] dark:hover:bg-[#22252c] text-[#5a5a40] dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={'w-3.5 h-3.5 ' + (fuelLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : '')} />
            </button>
          </div>
        </div>

        {/* Petrol & Diesel in ONE Line (Single Row) - Clean, High Contrast, No Clipping on Narrow Phones */}
        <div className="grid grid-cols-2 gap-2 min-w-0">
          {/* High Speed Diesel (HSD) */}
          <div className="min-w-0 bg-gradient-to-br from-emerald-50/80 via-[#fdfbf7] to-emerald-50/40 dark:from-[#0d281a] dark:via-[#16181e] dark:to-[#0d281a] px-2 py-2.5 sm:p-2.5 rounded-xl border border-emerald-500/70 dark:border-emerald-600/60 shadow-2xs hover:border-emerald-600 transition-all flex flex-col justify-between">
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[10.5px] sm:text-xs font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1 font-serif leading-tight min-w-0 break-words">
                <span className="shrink-0">🛢️</span>
                <span className="min-w-0">{isUrdu ? 'ڈیزل' : 'Diesel (HSD)'}</span>
              </span>
            </div>
            
            <div className="flex items-baseline flex-wrap gap-x-1 gap-y-0 mt-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-emerald-800 dark:text-emerald-400 font-mono">
                {isUrdu ? 'روپے' : 'Rs.'}
              </span>
              <span className="text-base sm:text-2xl font-black font-mono text-emerald-900 dark:text-emerald-300 tracking-tight">
                <bdi dir="ltr">{dieselPrice}</bdi>
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-medium text-emerald-800/80 dark:text-emerald-400/90">/ {isUrdu ? 'لیٹر' : 'Ltr'}</span>
            </div>
          </div>

          {/* Super Petrol (PMG) */}
          <div className="min-w-0 bg-[#fdfbf7] dark:bg-[#16181e] px-2 py-2.5 sm:p-2.5 rounded-xl border border-[#ecece0] dark:border-[#2d313b] hover:border-[#8b9d77] transition-all shadow-2xs flex flex-col justify-between">
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[10.5px] sm:text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 font-serif leading-tight min-w-0 break-words">
                <span className="shrink-0">⛽</span>
                <span className="min-w-0">{isUrdu ? 'پٹرول' : 'Petrol (PMG)'}</span>
              </span>
            </div>

            <div className="flex items-baseline flex-wrap gap-x-1 gap-y-0 mt-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-slate-400 font-mono">
                {isUrdu ? 'روپے' : 'Rs.'}
              </span>
              <span className="text-base sm:text-2xl font-black font-mono text-slate-900 dark:text-slate-100 tracking-tight">
                <bdi dir="ltr">{petrolPrice}</bdi>
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-medium text-slate-500 dark:text-slate-400">/ {isUrdu ? 'لیٹر' : 'Ltr'}</span>
            </div>
          </div>
        </div>

        {/* Secondary Products: Hi-Octane, Light Diesel, Kerosene & CNG - 4-Column Minimized Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#f9f9f2] dark:bg-[#121316] p-2 rounded-xl border border-[#ecece0] dark:border-[#2d313b]">
          {/* Hi-Octane 97 */}
          <div className="bg-white/80 dark:bg-[#1a1c22] p-1.5 rounded-lg border border-[#ecece0]/80 dark:border-[#2d313b] text-center shadow-2xs">
            <span className="text-[9.5px] font-bold uppercase text-[#8e8e75] dark:text-slate-400 block truncate">
              {isUrdu ? 'الٹران 97' : 'Altron 97'}
            </span>
            <span className="text-xs sm:text-[13px] font-black font-mono text-[#4a4a35] dark:text-slate-100 mt-0.5 block">
              {isUrdu ? 'روپے' : 'Rs.'} <bdi dir="ltr">{hiOctanePrice}</bdi>
            </span>
          </div>

          {/* Light Diesel (LDO) */}
          <div className="bg-white/80 dark:bg-[#1a1c22] p-1.5 rounded-lg border border-[#ecece0]/80 dark:border-[#2d313b] text-center shadow-2xs">
            <span className="text-[9.5px] font-bold uppercase text-[#8e8e75] dark:text-slate-400 block truncate">
              {isUrdu ? 'لائٹ ڈیزل' : 'LDO'}
            </span>
            <span className="text-xs sm:text-[13px] font-black font-mono text-[#4a4a35] dark:text-slate-100 mt-0.5 block">
              {isUrdu ? 'روپے' : 'Rs.'} <bdi dir="ltr">{ldoPrice}</bdi>
            </span>
          </div>

          {/* Kerosene (SKO) */}
          <div className="bg-white/80 dark:bg-[#1a1c22] p-1.5 rounded-lg border border-[#ecece0]/80 dark:border-[#2d313b] text-center shadow-2xs">
            <span className="text-[9.5px] font-bold uppercase text-[#8e8e75] dark:text-slate-400 block truncate">
              {isUrdu ? 'مٹی کا تیل' : 'Kerosene'}
            </span>
            <span className="text-xs sm:text-[13px] font-black font-mono text-[#4a4a35] dark:text-slate-100 mt-0.5 block">
              {isUrdu ? 'روپے' : 'Rs.'} <bdi dir="ltr">{skoPrice}</bdi>
            </span>
          </div>

          {/* CNG */}
          <div className="bg-white/80 dark:bg-[#1a1c22] p-1.5 rounded-lg border border-[#ecece0]/80 dark:border-[#2d313b] text-center shadow-2xs">
            <span className="text-[9.5px] font-bold uppercase text-[#8e8e75] dark:text-slate-400 block truncate">
              {isUrdu ? 'سی این جی' : 'CNG'}
            </span>
            <span className="text-xs sm:text-[13px] font-black font-mono text-[#4a4a35] dark:text-slate-100 mt-0.5 block">
              {isUrdu ? '200 روپے / کلو' : 'Rs. 200/kg'}
            </span>
          </div>
        </div>

        {/* Status Msg */}
        {fuelStatusMsg && (
          <div className={`p-2 rounded-xl text-xs font-medium flex items-center justify-between gap-1.5 animate-in fade-in ${
            fuelStatusMsg.type === 'success'
              ? 'bg-[#f9f9f2] text-[#5a5a40] border border-[#8b9d77]'
              : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}>
            <div className="flex items-center gap-1.5">
              {fuelStatusMsg.type === 'success'
                ? <CheckCircle2 className="w-3.5 h-3.5 text-[#8b9d77] shrink-0" />
                : <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
              <span>{fuelStatusMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFuelStatusMsg(null)}
              aria-label={isUrdu ? 'پیغام بند کریں' : 'Dismiss message'}
              className="p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      </div>

      {/* --- OPERATIONAL SUMMARY SECTION --- */}
      {/* Strict Requirement: ONLY render this section if the user has added at least one summary! Otherwise keep totally hidden! */}
      {summaryList.length > 0 && (
        <div className="pt-3 border-t border-[#ecece0] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#8b9d77]" />
              <h4 className="font-serif font-bold text-xs sm:text-sm text-[#4a4a35]">
                {isUrdu ? 'آپریشنل سمری و اہم نوٹس' : 'Operational Summary & Fleet Notes'}
              </h4>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                {summaryList.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAddSummaryModal(true)}
              className="text-xs text-[#62774f] font-bold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isUrdu ? 'نیا نوٹ شامل کریں' : 'Add Note'}</span>
            </button>
          </div>

          <div className="space-y-2">
            {summaryList.map((item) => (
              <div 
                key={item.id} 
                className="p-2.5 rounded-xl bg-[#fdfbf7] border border-[#ecece0] flex items-start justify-between gap-2 text-xs"
              >
                <div className="flex items-start gap-2">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                    item.category === 'alert' ? 'bg-rose-500' : item.category === 'trip' ? 'bg-blue-500' : 'bg-[#8b9d77]'
                  }`} />
                  <div>
                    <p className="text-slate-800 leading-snug font-medium">{item.text}</p>
                    <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">{item.date}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteSummary(item.id)}
                  title={isUrdu ? 'حذف کریں' : 'Delete'}
                  className="p-1 text-slate-400 hover:text-rose-600 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Discrete button to add operational summary if none exist yet, keeping the UI minimized and clean */}
      {summaryList.length === 0 && (
        <div className="pt-2 border-t border-[#ecece0] flex items-center justify-between text-xs text-[#8e8e75]">
          <span className="text-[11px]">
            {isUrdu ? 'روزانہ کی روانگی یا روٹ نوٹ درج کرنا چاہتے ہیں؟' : 'Need to record daily route or dispatch notes?'}
          </span>
          <button
            type="button"
            onClick={() => setShowAddSummaryModal(true)}
            className="px-2.5 py-1 rounded-lg bg-[#f9f9f2] hover:bg-[#ecece0] text-[#5a5a40] font-bold text-[11px] border border-[#d8d8c0] transition-colors flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3 text-[#8b9d77]" />
            <span>{isUrdu ? 'آپریشن سمری شامل کریں' : 'Add Operational Summary'}</span>
          </button>
        </div>
      )}

      {/* App Policy & Terms Quick Bar for Store Compliance */}
      <div className="pt-2 border-t border-[#ecece0] flex items-center justify-between text-[11px] text-[#8e8e75] flex-wrap gap-2">
        <span className="flex items-center gap-1">
          <span>🔒</span>
          <span>{isUrdu ? 'لوکیشن ڈیٹا 100% نجی و آن ڈیمانڈ ہے' : 'Location data is 100% private & on-demand'}</span>
        </span>
        <div className="flex items-center gap-3">
          {onOpenTerms && (
            <button
              type="button"
              onClick={onOpenTerms}
              className="text-[#62774f] font-semibold hover:underline cursor-pointer"
            >
              {isUrdu ? 'شرائط و ضوابط' : 'Terms of Use'}
            </button>
          )}
          {onOpenPrivacy && (
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-[#62774f] font-semibold hover:underline cursor-pointer"
            >
              {isUrdu ? 'پرائیویسی پالیسی' : 'Privacy Policy'}
            </button>
          )}
        </div>
      </div>

      {/* Modal to add operational summary */}
      {showAddSummaryModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            dir={isUrdu ? 'rtl' : 'ltr'}
            className={`bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-[#ecece0] space-y-4 animate-in fade-in zoom-in-95 ${isUrdu ? 'text-right' : 'text-left'}`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#ecece0]">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#8b9d77]" />
                <h3 className="font-serif font-bold text-base text-[#4a4a35]">
                  {isUrdu ? 'آپریشنل سمری شامل کریں' : 'Add Operational Summary'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSummaryModal(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSummary} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#4a4a35] mb-1">
                  {isUrdu ? 'کیٹگری' : 'Category'}
                </label>
                <select
                  value={newSummaryCategory}
                  onChange={(e: any) => setNewSummaryCategory(e.target.value)}
                  className="w-full text-xs p-2 rounded-xl border border-[#ecece0] bg-[#fdfbf7] text-[#4a4a35]"
                >
                  <option value="note">{isUrdu ? 'عمومی نوٹ / ہدایت' : 'General Fleet Note'}</option>
                  <option value="alert">{isUrdu ? 'اہم الرٹ / انتباہ' : 'Critical Route Alert'}</option>
                  <option value="trip">{isUrdu ? 'ٹرپ روانگی / شیڈول' : 'Dispatch / Trip'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4a4a35] mb-1">
                  {isUrdu ? 'سمری یا نوٹ کی تفصیل' : 'Summary Details'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={newSummaryText}
                  onChange={(e) => setNewSummaryText(e.target.value)}
                  placeholder={isUrdu ? 'مثال: ملتان روڈ پر ٹریفک رش ہے، گاڑیاں موٹروے M-4 سے روانہ کی جائیں۔' : 'e.g., Heavy traffic near Multan, route trucks via M-4.'}
                  className="w-full text-xs p-2.5 rounded-xl border border-[#ecece0] bg-[#fdfbf7] focus:outline-none focus:border-[#8b9d77]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddSummaryModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {isUrdu ? 'منسوخ' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#4a5e38] hover:bg-[#394a2b] text-white rounded-xl text-xs font-bold shadow-2xs cursor-pointer active:scale-95"
                >
                  {isUrdu ? 'محفوظ کریں' : 'Save Summary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
