import React, { useEffect, useState, useRef, useMemo, useTransition } from 'react';
import { 
  Language, 
  ActiveTab 
} from '../../types';
import { Capacitor } from '@capacitor/core';
import { PublicImage } from '../../assets/dashboardIcons';
import { 
  Map as MapIcon, 
  CloudRain, 
  Sun, 
  Cloud, 
  Wind, 
  Eye, 
  Compass, 
  Navigation, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowRightLeft, 
  ArrowLeft,
  Layers, 
  RefreshCw, 
  Share2, 
  Calculator, 
  Clock, 
  ShieldAlert, 
  Maximize2, 
  Crosshair,
  ChevronDown,
  Info,
  Droplets,
  Thermometer,
  CloudFog,
  Sparkles,
  Search,
  MapPin,
  Play,
  Pause,
  Square,
  Volume2,
  VolumeX,
  ExternalLink,
  Milestone,
  Gauge
} from 'lucide-react';
import { openExternalUrl } from '../../utils/externalLinks';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PAKISTAN_CITIES_MASTER } from '../../utils/pakistanCitiesData';
import {
  PAKISTAN_BOUNDS,
  pakistanRouteFitBounds,
  selectRouteLabelCityIds
} from '../../utils/mapRoutes';
import { RouteWeatherAdvisoryBanner } from './RouteWeatherAdvisoryBanner';
import { RouteHazardAdvisoryBanner } from './RouteHazardAdvisoryBanner';
import { HazardReportingModal } from './HazardReportingModal';
import { 
  HazardReport, 
  fetchActiveHazardReports, 
  deleteHazardReport, 
  flagHazardReport,
  getBlockedHazardReporters,
  blockHazardReporter,
  clearBlockedHazardReporters,
  filterUnblockedHazardReports,
  getRouteHazardSummaries, 
  HAZARD_CATEGORIES, 
  formatTimeAgo 
} from '../../utils/hazardReports';
import { auth } from '../../utils/firebase';

interface MapViewProps {
  lang: Language;
  onNavigate: (tab: ActiveTab) => void;
  onOpenTollCalc?: (fromCity?: string, toCity?: string) => void;
}

// Major Transport Hubs and Waypoints across Pakistan
export interface TransitCity {
  id: string;
  nameEn: string;
  nameUr: string;
  provinceEn: string;
  provinceUr: string;
  lat: number;
  lng: number;
  elevationMeters: number;
  highways: string[];
}

export const PAKISTAN_CITIES: TransitCity[] = PAKISTAN_CITIES_MASTER;

export interface PopularRoutePreset {
  id: string;
  nameUr: string;
  nameEn: string;
  originId: string;
  destId: string;
  corridor: string;
  distanceKm: number;
}

export const POPULAR_ROUTES: PopularRoutePreset[] = [
  { id: 'smd-khi', nameUr: 'سمندری ⇄ کراچی', nameEn: 'Samundri ⇄ Karachi', originId: 'samundri', destId: 'karachi', corridor: 'M-4/5/9', distanceKm: 1080 },
  { id: 'smd-lhr', nameUr: 'سمندری ⇄ لاہور', nameEn: 'Samundri ⇄ Lahore', originId: 'samundri', destId: 'lahore', corridor: 'M-3/4', distanceKm: 195 },
  { id: 'smd-isb', nameUr: 'سمندری ⇄ اسلام آباد', nameEn: 'Samundri ⇄ Islamabad', originId: 'samundri', destId: 'islamabad', corridor: 'M-2/4', distanceKm: 345 },
  { id: 'smd-mul', nameUr: 'سمندری ⇄ ملتان', nameEn: 'Samundri ⇄ Multan', originId: 'samundri', destId: 'multan', corridor: 'M-4', distanceKm: 190 },
  { id: 'smd-fsd', nameUr: 'سمندری ⇄ فیصل آباد', nameEn: 'Samundri ⇄ Faisalabad', originId: 'samundri', destId: 'faisalabad', corridor: 'Samundri Rd', distanceKm: 48 },
  { id: 'lhr-khi', nameUr: 'لاہور ⇄ کراچی', nameEn: 'Lahore ⇄ Karachi', originId: 'lahore', destId: 'karachi', corridor: 'M-3/4/5/9', distanceKm: 1215 },
  { id: 'lhr-isb', nameUr: 'لاہور ⇄ اسلام آباد', nameEn: 'Lahore ⇄ Islamabad', originId: 'lahore', destId: 'islamabad', corridor: 'M-2', distanceKm: 375 },
  { id: 'isb-psh', nameUr: 'اسلام آباد ⇄ پشاور', nameEn: 'Islamabad ⇄ Peshawar', originId: 'islamabad', destId: 'peshawar', corridor: 'M-1', distanceKm: 155 }
];

export interface LiveWeatherData {
  temp: number;
  apparentTemp: number;
  humidity: number;
  windSpeed: number;
  visibilityKm: number;
  precipitationMm: number;
  precipitationProbability?: number;
  weatherCode: number;
  conditionEn: string;
  conditionUr: string;
  iconType: 'sun' | 'cloud' | 'rain' | 'fog' | 'wind' | 'snow';
  safetyLevel: 'safe' | 'caution' | 'alert';
  roadStatusEn: string;
  roadStatusUr: string;
  fogWarning: boolean;
  rainWarning: boolean;
  updatedAt: string;
}

export const MapView: React.FC<MapViewProps> = ({ lang, onNavigate, onOpenTollCalc }) => {
  const isUrdu = lang === 'ur';
  const [, startTransition] = useTransition();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const markersLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const navIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const watchPositionIdRef = useRef<number | null>(null);

  // Search & City Select State
  const [originCityId, setOriginCityId] = useState<string>('samundri');
  const [destCityId, setDestCityId] = useState<string>('karachi');
  
  const [originSearch, setOriginSearch] = useState<string>('');
  const [destSearch, setDestSearch] = useState<string>('');
  const [isOriginOpen, setIsOriginOpen] = useState<boolean>(false);
  const [isDestOpen, setIsDestOpen] = useState<boolean>(false);

  const [activeMapLayer, setActiveMapLayer] = useState<'streets' | 'satellite' | 'terrain' | 'dark'>('streets');
  
  const CACHE_KEY_WEATHER = 'wg_cached_highway_weather';
  const CACHE_TTL_MS = 20 * 60 * 1000; // 20 mins

  const [weatherMap, setWeatherMap] = useState<Record<string, LiveWeatherData>>(() => {
    try {
      const cachedStr = localStorage.getItem(CACHE_KEY_WEATHER);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && parsed.data && parsed.timestamp && Date.now() - parsed.timestamp < CACHE_TTL_MS) {
          return parsed.data;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });

  const [loadingWeather, setLoadingWeather] = useState<boolean>(() => {
    try {
      const cachedStr = localStorage.getItem(CACHE_KEY_WEATHER);
      return !cachedStr;
    } catch {
      return true;
    }
  });

  const [weatherCachedTimestamp, setWeatherCachedTimestamp] = useState<number | null>(() => {
    try {
      const cachedStr = localStorage.getItem(CACHE_KEY_WEATHER);
      if (cachedStr) {
        const parsed = JSON.parse(cachedStr);
        if (parsed && parsed.timestamp) {
          return parsed.timestamp;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [weatherFetchError, setWeatherFetchError] = useState<boolean>(false);

  const [selectedCityForDetail, setSelectedCityForDetail] = useState<TransitCity | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingUser, setLocatingUser] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<boolean>(false);
  const [autoRefreshInterval] = useState<boolean>(true);
  const [showAllCities, setShowAllCities] = useState<boolean>(false);
  const [mapZoom, setMapZoom] = useState<number>(6);
  const fittedRouteKeyRef = useRef<string>('');

  useEffect(() => {
    if (leafletMapRef.current) {
      setTimeout(() => {
        leafletMapRef.current?.invalidateSize();
      }, 150);
    }
  }, [showAllCities]);

  // --- ROAD HAZARD ALERTS STATE (Requirement 2 & 5) ---
  const [hazardReports, setHazardReports] = useState<HazardReport[]>([]);
  const [blockedReporters, setBlockedReporters] = useState<string[]>(() => getBlockedHazardReporters());
  const [hazardToast, setHazardToast] = useState<{ text: string; tone: 'success' | 'info' | 'error' } | null>(null);
  const hazardToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loadingHazards, setLoadingHazards] = useState<boolean>(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);

  const showHazardToast = (text: string, tone: 'success' | 'info' | 'error' = 'info') => {
    setHazardToast({ text, tone });
    if (hazardToastTimerRef.current) {
      clearTimeout(hazardToastTimerRef.current);
    }
    hazardToastTimerRef.current = setTimeout(() => {
      setHazardToast(null);
      hazardToastTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (hazardToastTimerRef.current) {
        clearTimeout(hazardToastTimerRef.current);
      }
    };
  }, []);

  const loadHazards = async () => {
    setLoadingHazards(true);
    try {
      const reports = await fetchActiveHazardReports();
      setHazardReports(reports);
      setBlockedReporters(getBlockedHazardReporters());
    } catch (err) {
      console.warn('Failed to load active hazard reports:', err);
    } finally {
      setLoadingHazards(false);
    }
  };

  useEffect(() => {
    loadHazards();
  }, []);

  useEffect(() => {
    const handleBack = (e: Event) => {
      if (e.defaultPrevented) return;
      if (isReportModalOpen) {
        setIsReportModalOpen(false);
        e.preventDefault();
        return;
      }
      if (selectedCityForDetail) {
        setSelectedCityForDetail(null);
        e.preventDefault();
        return;
      }
      if (isOriginOpen) {
        setIsOriginOpen(false);
        e.preventDefault();
        return;
      }
      if (isDestOpen) {
        setIsDestOpen(false);
        e.preventDefault();
        return;
      }
    };
    window.addEventListener('app-back-button', handleBack);
    return () => window.removeEventListener('app-back-button', handleBack);
  }, [isReportModalOpen, selectedCityForDetail, isOriginOpen, isDestOpen]);

  // --- LIVE NAVIGATION STATE ---
  const [isNavigating, setIsNavigating] = useState<boolean>(false);
  const [isNavPaused, setIsNavPaused] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [navProgressPct, setNavProgressPct] = useState<number>(0);
  const [navCurrentSpeed, setNavCurrentSpeed] = useState<number>(68); // km/h
  const [navRemainingDistKm, setNavRemainingDistKm] = useState<number>(0);
  const [navEtaText, setNavEtaText] = useState<string>('');
  const [navStepIndex, setNavStepIndex] = useState<number>(0);
  const [navCurrentPos, setNavCurrentPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Filtered Cities for Search Box
  const filteredOriginCities = useMemo(() => {
    if (!originSearch.trim()) return PAKISTAN_CITIES;
    const q = originSearch.toLowerCase().trim();
    return PAKISTAN_CITIES.filter(c => 
      c.nameUr.includes(q) || 
      c.nameEn.toLowerCase().includes(q) || 
      c.provinceUr.includes(q) || 
      c.provinceEn.toLowerCase().includes(q) ||
      c.highways.some(h => h.toLowerCase().includes(q))
    );
  }, [originSearch]);

  const filteredDestCities = useMemo(() => {
    if (!destSearch.trim()) return PAKISTAN_CITIES;
    const q = destSearch.toLowerCase().trim();
    return PAKISTAN_CITIES.filter(c => 
      c.nameUr.includes(q) || 
      c.nameEn.toLowerCase().includes(q) || 
      c.provinceUr.includes(q) || 
      c.provinceEn.toLowerCase().includes(q) ||
      c.highways.some(h => h.toLowerCase().includes(q))
    );
  }, [destSearch]);

  const originCity = useMemo(() => {
    return PAKISTAN_CITIES.find(c => c.id === originCityId) || PAKISTAN_CITIES[0];
  }, [originCityId]);

  const destCity = useMemo(() => {
    return PAKISTAN_CITIES.find(c => c.id === destCityId) || PAKISTAN_CITIES[1];
  }, [destCityId]);

  // Derive intermediate transit waypoints between Origin and Destination
  const routeCities = useMemo(() => {
    if (originCity.id === destCity.id) {
      return [originCity];
    }

    // Common Pakistan Trunk Corridors with detailed checkpoints
    const isSmdKhi = (originCity.id === 'samundri' && destCity.id === 'karachi') || (originCity.id === 'karachi' && destCity.id === 'samundri');
    if (isSmdKhi) {
      const stops = ['samundri', 'kamalia', 'multan', 'bahawalpur', 'rahimyarkhan', 'sukkur', 'hyderabad', 'karachi'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'karachi' ? [...resolved].reverse() : resolved;
    }

    const isSmdLhr = (originCity.id === 'samundri' && destCity.id === 'lahore') || (originCity.id === 'lahore' && destCity.id === 'samundri');
    if (isSmdLhr) {
      const stops = ['samundri', 'faisalabad', 'sheikhupura', 'lahore'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'lahore' ? [...resolved].reverse() : resolved;
    }

    const isSmdIsb = (originCity.id === 'samundri' && (destCity.id === 'islamabad' || destCity.id === 'rawalpindi')) || ((originCity.id === 'islamabad' || originCity.id === 'rawalpindi') && destCity.id === 'samundri');
    if (isSmdIsb) {
      const stops = ['samundri', 'faisalabad', 'sargodha', 'chakwal', 'rawalpindi', 'islamabad'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return (originCity.id === 'islamabad' || originCity.id === 'rawalpindi') ? [...resolved].reverse() : resolved;
    }

    const isLhrKhi = (originCity.id === 'lahore' && destCity.id === 'karachi') || (originCity.id === 'karachi' && destCity.id === 'lahore');
    if (isLhrKhi) {
      const stops = ['lahore', 'faisalabad', 'kamalia', 'multan', 'bahawalpur', 'rahimyarkhan', 'sukkur', 'hyderabad', 'karachi'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'karachi' ? [...resolved].reverse() : resolved;
    }

    const isLhrIsb = (originCity.id === 'lahore' && (destCity.id === 'islamabad' || destCity.id === 'rawalpindi')) || ((originCity.id === 'islamabad' || originCity.id === 'rawalpindi') && destCity.id === 'lahore');
    if (isLhrIsb) {
      const stops = ['lahore', 'sheikhupura', 'sargodha', 'chakwal', 'rawalpindi', 'islamabad'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return (originCity.id === 'islamabad' || originCity.id === 'rawalpindi') ? [...resolved].reverse() : resolved;
    }

    const isIsbPsh = ((originCity.id === 'islamabad' || originCity.id === 'rawalpindi') && destCity.id === 'peshawar') || (originCity.id === 'peshawar' && (destCity.id === 'islamabad' || destCity.id === 'rawalpindi'));
    if (isIsbPsh) {
      const stops = ['islamabad', 'attock', 'nowshera', 'peshawar'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'peshawar' ? [...resolved].reverse() : resolved;
    }

    const isFsdMul = (originCity.id === 'faisalabad' && destCity.id === 'multan') || (originCity.id === 'multan' && destCity.id === 'faisalabad');
    if (isFsdMul) {
      const stops = ['faisalabad', 'kamalia', 'multan'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'multan' ? [...resolved].reverse() : resolved;
    }

    const isKhiQta = (originCity.id === 'karachi' && destCity.id === 'quetta') || (originCity.id === 'quetta' && destCity.id === 'karachi');
    if (isKhiQta) {
      const stops = ['karachi', 'hub', 'khuzdar', 'quetta'];
      const resolved = stops.map(id => PAKISTAN_CITIES.find(c => c.id === id)).filter(Boolean) as TransitCity[];
      return originCity.id === 'quetta' ? [...resolved].reverse() : resolved;
    }

    // Dynamic corridor waypoint detection for any custom city pair
    const p1 = { x: originCity.lng, y: originCity.lat };
    const p2 = { x: destCity.lng, y: destCity.lat };
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;

    if (lenSq === 0) return [originCity];

    const corridorWaypoints: { city: TransitCity; projection: number }[] = [];

    PAKISTAN_CITIES.forEach(c => {
      if (c.id === originCity.id || c.id === destCity.id) return;
      const px = c.lng - p1.x;
      const py = c.lat - p1.y;
      const t = (px * dx + py * dy) / lenSq;
      // Must be strictly between origin and destination
      if (t > 0.05 && t < 0.95) {
        // Distance perpendicular to line (in degrees, ~0.65 deg ≈ 65km)
        const projX = p1.x + t * dx;
        const projY = p1.y + t * dy;
        const distDeg = Math.hypot(c.lng - projX, c.lat - projY);
        if (distDeg < 0.65) {
          corridorWaypoints.push({ city: c, projection: t });
        }
      }
    });

    corridorWaypoints.sort((a, b) => a.projection - b.projection);
    return [originCity, ...corridorWaypoints.map(w => w.city), destCity];
  }, [originCity, destCity]);

  // Strictly display only cities that lie along the selected route corridor between From & To
  const allDisplayCities = useMemo(() => {
    return routeCities;
  }, [routeCities]);

  const visibleHazardReports = useMemo(() => {
    return filterUnblockedHazardReports(hazardReports, blockedReporters);
  }, [hazardReports, blockedReporters]);

  // Active road hazard alerts along the route corridor (Requirement 5)
  const routeHazardSummaries = useMemo(() => {
    if (!routeCities || routeCities.length === 0 || visibleHazardReports.length === 0) {
      return [];
    }
    const routePoints = routeCities.map(c => ({ lat: c.lat, lng: c.lng }));
    return getRouteHazardSummaries(visibleHazardReports, routePoints, 35);
  }, [visibleHazardReports, routeCities]);

  // Approximate distance and duration calculation
  const routeMetrics = useMemo(() => {
    if (routeCities.length < 2) {
      return { distanceKm: 0, truckTime: 0, carTime: 0, corridorCode: 'Single Station' };
    }

    let totalDist = 0;
    const R = 6371; // Earth radius km

    for (let i = 0; i < routeCities.length - 1; i++) {
      const o = routeCities[i];
      const d = routeCities[i + 1];
      const dLat = (d.lat - o.lat) * Math.PI / 180;
      const dLng = (d.lng - o.lng) * Math.PI / 180;
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(o.lat * Math.PI / 180) * Math.cos(d.lat * Math.PI / 180) *
                Math.sin(dLng / 2) * Math.sin(dLng / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const legDist = R * c * 1.22; // Road winding factor
      totalDist += legDist;
    }

    const distKm = Math.round(totalDist);
    const truckHours = Math.round((distKm / 60) * 10) / 10;
    const carHours = Math.round((distKm / 85) * 10) / 10;

    return {
      distanceKm: distKm,
      truckTime: truckHours,
      carTime: carHours,
      corridorCode: `${originCity.nameUr} تا ${destCity.nameUr}`
    };
  }, [routeCities, originCity, destCity]);

  // Interpret Open-Meteo weather codes (+ dew-point fog spread check)
  const parseWeatherCode = (
    code: number,
    visibilityMeters: number,
    windKmh: number,
    tempC: number,
    dewPointC?: number,
    humidityPct?: number
  ) => {
    let conditionEn = 'Clear & Fair';
    let conditionUr = 'صاف موسم';
    let iconType: 'sun' | 'cloud' | 'rain' | 'fog' | 'wind' | 'snow' = 'sun';
    let safetyLevel: 'safe' | 'caution' | 'alert' = 'safe';
    let roadStatusEn = 'Weather Clear · Verify NHMP 130 for Motorway';
    let roadStatusUr = 'موسم صاف · موٹروے روانگی سے قبل 130 چیک کریں';
    let fogWarning = false;
    let rainWarning = false;

    const visKm = visibilityMeters / 1000;
    const dewSpread = typeof dewPointC === 'number' && Number.isFinite(dewPointC) ? tempC - dewPointC : null;
    const isDewFogRisk =
      dewSpread !== null &&
      dewSpread <= 2.5 &&
      (humidityPct ?? 0) >= 85 &&
      windKmh <= 14 &&
      visKm <= 3.5;

    if (code === 45 || code === 48 || visKm < 1.6 || isDewFogRisk) {
      conditionEn = visKm < 0.5 ? 'Dense Fog (Very Low Visibility)' : 'Smog / Fog Layer';
      conditionUr = visKm < 0.5 ? 'شدید دھند (انتہائی کم حدِ نگاہ)' : 'دھند و اسموگ کی چادر';
      iconType = 'fog';
      fogWarning = true;
      safetyLevel = visKm <= 0.6 ? 'alert' : 'caution';
      roadStatusEn = visKm <= 0.6
        ? 'HAZARD: Dense Fog · Speed < 30km/h · Use Fog Lights & Check 130'
        : 'CAUTION: Fog / Reduced Visibility · Check NHMP 130';
      roadStatusUr = visKm <= 0.6
        ? 'وارننگ: شدید دھند · رفتار 30 سے کم، فوگ لائٹس آن و 130 چیک کریں'
        : 'احتیاط: دھند و کم حدِ نگاہ · فاصلہ رکھیں اور 130 چیک کریں';
    } else if (code === 0 || code === 1) {
      conditionEn = 'Clear & Sunny';
      conditionUr = 'صاف و خوشگوار';
      iconType = 'sun';
    } else if (code === 2 || code === 3) {
      conditionEn = 'Partly Cloudy';
      conditionUr = 'جزوی ابر آلود';
      iconType = 'cloud';
    } else if (code >= 51 && code <= 67) {
      conditionEn = 'Light to Moderate Rain';
      conditionUr = 'ہلکی تا درمیانی بارش';
      iconType = 'rain';
      rainWarning = true;
      safetyLevel = 'caution';
      roadStatusEn = 'Wet Road Surface - Risk of Skidding';
      roadStatusUr = 'گیلی سڑک - پھسلن کا خطرہ، اچانک بریک سے بچیں';
    } else if (code >= 71 && code <= 77) {
      conditionEn = 'Snow / Ice Flurries';
      conditionUr = 'برف باری / یخ بستہ ہوائیں';
      iconType = 'snow';
      safetyLevel = 'alert';
      roadStatusEn = 'Icy Road Surface - Use Snow Chains in Passes';
      roadStatusUr = 'برف باری - پہاڑی راستوں پر اسنو چین کا استعمال کریں';
    } else if (code >= 80 && code <= 99) {
      conditionEn = 'Heavy Rain / Thunderstorm';
      conditionUr = 'تیز بارش و گرج چمک کا طوفان';
      iconType = 'rain';
      rainWarning = true;
      safetyLevel = 'alert';
      roadStatusEn = 'DANGER: Waterlogging & Hydroplaning Risk';
      roadStatusUr = 'خطرہ: سڑک پر پانی کھڑا، رفتار آہستہ رکھیں';
    }

    if (windKmh > 45) {
      iconType = 'wind';
      safetyLevel = 'caution';
      roadStatusEn += ' · High Crosswinds on Open Highway';
      roadStatusUr += ' · کھلی موٹروے پر تیز کراس ونڈز';
    }

    if (tempC > 44) {
      safetyLevel = 'caution';
      roadStatusEn += ' · Extreme Heat: Monitor Tyre Pressure';
      roadStatusUr += ' · شدید گرمی: ٹائر پریشر پر کڑی نظر رکھیں';
    }

    return {
      conditionEn,
      conditionUr,
      iconType,
      safetyLevel,
      roadStatusEn,
      roadStatusUr,
      fogWarning,
      rainWarning
    };
  };

  // Helper to parse individual city weather from Open-Meteo response
  const processWeatherItem = (current: any, hourly: any): LiveWeatherData => {
    const temp = Math.round(current.temperature_2m ?? 25);
    const apparentTemp = Math.round(current.apparent_temperature ?? temp);
    const humidity = Math.round(current.relative_humidity_2m ?? 45);
    const windSpeed = Math.round(current.wind_speed_10m ?? 10);
    const visibilityKm = Math.round((current.visibility || 10000) / 100) / 10;
    const precipitationMm = current.precipitation || 0;
    const weatherCode = current.weather_code || 0;

    const currentHour = new Date().getHours();
    const precipitationProbability = (hourly && Array.isArray(hourly.precipitation_probability))
      ? (hourly.precipitation_probability[currentHour] ?? hourly.precipitation_probability[0] ?? (precipitationMm > 0 ? 80 : 0))
      : (precipitationMm > 0 ? 80 : (weatherCode >= 51 && weatherCode <= 67 ? 60 : 0));

    const parsed = parseWeatherCode(
      weatherCode,
      current.visibility || 10000,
      windSpeed,
      temp,
      current.dew_point_2m,
      humidity
    );

    return {
      temp,
      apparentTemp,
      humidity,
      windSpeed,
      visibilityKm,
      precipitationMm,
      precipitationProbability,
      weatherCode,
      ...parsed,
      updatedAt: new Date().toLocaleTimeString(lang === 'ur' ? 'ur-PK' : 'en-US', { 
        timeZone: 'Asia/Karachi', 
        hour: '2-digit', 
        minute: '2-digit' 
      })
    };
  };

  // Fast Batch-fetch multiple coordinates from Open-Meteo with server proxy and simple CORS fallback
  const fetchBatchCoords = async (cities: TransitCity[]): Promise<Record<string, LiveWeatherData>> => {
    if (!cities.length) return {};
    const lats = cities.map(c => c.lat.toFixed(4)).join(',');
    const lngs = cities.map(c => c.lng.toFixed(4)).join(',');
    const timestamp = Date.now();

    let data: any = null;

    // 1. Try same-origin server proxy first on Web (skipped in Capacitor APK where localhost has no /api server)
    if (!Capacitor.isNativePlatform()) {
      try {
        const proxyUrl = `/api/weather?latitude=${lats}&longitude=${lngs}&_t=${timestamp}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const resp = await fetch(proxyUrl, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (resp.ok) {
          data = await resp.json();
        }
      } catch {
        // proxy unavailable (e.g. static host or preview), continue to direct fetch
      }
    }

    // 2. Direct Open-Meteo call using simple CORS without any custom headers
    if (!data) {
      const fetchDirect = async (attempt: number): Promise<any> => {
        const directUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,visibility&hourly=precipitation_probability&forecast_days=1&timezone=Asia%2FKarachi`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        try {
          const resp = await fetch(directUrl, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (resp.ok) {
            return await resp.json();
          }
          throw new Error(`Weather fetch HTTP ${resp.status}`);
        } catch (err) {
          clearTimeout(timeoutId);
          if (attempt === 1) {
            await new Promise(r => setTimeout(r, 600));
            return fetchDirect(2);
          }
          throw err;
        }
      };

      try {
        data = await fetchDirect(1);
      } catch (directErr) {
        console.warn('Weather direct fetch notice (using cache/fallback):', directErr);
      }
    }

    // 3. Parse retrieved API data
    if (data) {
      const list = Array.isArray(data) ? data : [data];
      const result: Record<string, LiveWeatherData> = {};
      cities.forEach((city, idx) => {
        const item = list[idx];
        if (item && item.current) {
          result[city.id] = processWeatherItem(item.current, item.hourly);
        }
      });
      if (Object.keys(result).length > 0) {
        return result;
      }
    }

    // 4. No fabricated fallback: identical invented station values must never
    // be presented as live/safe. Empty result -> banner shows unavailable.
    return {};
  };

  // Key national transit hubs to keep synchronized alongside active route
  const KEY_HUB_IDS = ['samundri', 'lahore', 'karachi', 'islamabad', 'faisalabad', 'multan', 'rawalpindi', 'peshawar', 'quetta', 'sukkur', 'hyderabad', 'bahawalpur'];

  // Fetch live weather with immediate corridor priority and background sync for key hubs
  const fetchAllCitiesWeather = async () => {
    setLoadingWeather(true);

    try {
      // 1. FIRST PRIORITY: Active route cities (instantaneous fetch for visible corridor)
      const activeCities = routeCities.length > 0 ? routeCities : [originCity, destCity];
      const activeResults = await fetchBatchCoords(activeCities);

      const now = Date.now();
      if (Object.keys(activeResults).length === 0) {
        setWeatherFetchError(true);
      } else {
        setWeatherMap(prev => {
          const merged = { ...prev, ...activeResults };
          try {
            localStorage.setItem(CACHE_KEY_WEATHER, JSON.stringify({ data: merged, timestamp: now }));
          } catch {}
          return merged;
        });
        setWeatherCachedTimestamp(now);
        setWeatherFetchError(false);
      }
      setLoadingWeather(false);

      // 2. SECONDARY: Update remaining key transit hubs
      const activeIds = new Set(activeCities.map(c => c.id));
      const keyHubCities = PAKISTAN_CITIES.filter(c => KEY_HUB_IDS.includes(c.id) && !activeIds.has(c.id));

      if (keyHubCities.length > 0) {
        try {
          const hubResults = await fetchBatchCoords(keyHubCities);
          setWeatherMap(prev => {
            const merged = { ...prev, ...hubResults };
            try {
              localStorage.setItem(CACHE_KEY_WEATHER, JSON.stringify({
                data: merged,
                timestamp: Date.now()
              }));
            } catch {
              // ignore
            }
            return merged;
          });
        } catch {
          // Ignore key hub secondary errors
        }
      }
    } catch (e) {
      console.warn('Weather fetch warning (relying on cache):', e);
      setWeatherFetchError(true);
    } finally {
      setLoadingWeather(false);
    }
  };

  // Initial load & automatic refresh every 5 minutes
  useEffect(() => {
    fetchAllCitiesWeather();

    if (autoRefreshInterval) {
      const interval = setInterval(fetchAllCitiesWeather, 60000 * 5);
      return () => clearInterval(interval);
    }
  }, [autoRefreshInterval]);

  // When selected route origin or destination changes, immediately refresh route weather
  useEffect(() => {
    fetchAllCitiesWeather();
  }, [originCityId, destCityId]);

  // Leaflet Tile URLs
  const getTileUrl = (layer: 'streets' | 'satellite' | 'terrain' | 'dark') => {
    switch (layer) {
      case 'satellite':
        return {
          url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          attribution: 'Tiles &copy; Esri &mdash; Source: Esri, USGS'
        };
      case 'terrain':
        return {
          url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
          attribution: 'Map data: &copy; OpenStreetMap contributors'
        };
      case 'dark':
        return {
          url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
          attribution: '&copy; CARTO'
        };
      case 'streets':
      default:
        return {
          url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap contributors'
        };
    }
  };

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (leafletMapRef.current) {
      try {
        leafletMapRef.current.remove();
      } catch {
        // ignore
      }
      leafletMapRef.current = null;
    }

    if (mapContainerRef.current) {
      (mapContainerRef.current as any)._leaflet_id = null;
    }

    const map = L.map(mapContainerRef.current, {
      center: [30.3753, 69.3451], // Center of Pakistan
      zoom: 6,
      // PR33: minZoom 6 clamped fitBounds in the short container, cutting
      // off Samundri/Karachi. Allow fractional zoom-out to fit the route.
      minZoom: 5,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      maxZoom: 18,
      maxBounds: L.latLngBounds(PAKISTAN_BOUNDS),
      maxBoundsViscosity: 0.85,
      worldCopyJump: false,
      zoomControl: false
    });
    map.fitBounds(L.latLngBounds(PAKISTAN_BOUNDS), { padding: [12, 12] });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const tileConfig = getTileUrl(activeMapLayer);
    const tiles = L.tileLayer(tileConfig.url, {
      maxZoom: 19,
      attribution: tileConfig.attribution
    }).addTo(map);

    tileLayerRef.current = tiles;
    markersLayerGroupRef.current = L.layerGroup().addTo(map);
    leafletMapRef.current = map;
    map.on('zoomend', () => setMapZoom(map.getZoom()));

    const timer1 = setTimeout(() => map.invalidateSize(), 100);
    const timer2 = setTimeout(() => map.invalidateSize(), 400);

    const resizeObserver = new ResizeObserver(() => {
      if (leafletMapRef.current) {
        leafletMapRef.current.invalidateSize();
      }
    });

    if (mapContainerRef.current) {
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
      resizeObserver.disconnect();
      if (leafletMapRef.current) {
        try {
          leafletMapRef.current.remove();
        } catch {
          // ignore
        }
        leafletMapRef.current = null;
      }
    };
  }, []);

  // Update Tile Layer
  useEffect(() => {
    if (!leafletMapRef.current) return;
    if (tileLayerRef.current) {
      leafletMapRef.current.removeLayer(tileLayerRef.current);
    }
    const tileConfig = getTileUrl(activeMapLayer);
    const newTiles = L.tileLayer(tileConfig.url, {
      maxZoom: 19,
      attribution: tileConfig.attribution
    }).addTo(leafletMapRef.current);
    tileLayerRef.current = newTiles;
  }, [activeMapLayer]);

  // Update Markers & Polyline
  useEffect(() => {
    const map = leafletMapRef.current;
    const markersGroup = markersLayerGroupRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    if (routePolylineRef.current) {
      map.removeLayer(routePolylineRef.current);
      routePolylineRef.current = null;
    }

    const routeCityIds = new Set(routeCities.map(c => c.id));

    // 1. Draw Polyline
    if (routeCities.length >= 2) {
      const polylineCoords = routeCities.map(c => [c.lat, c.lng] as [number, number]);
      
      const polyline = L.polyline(polylineCoords, {
        color: '#10B981',
        weight: 6,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(map);

      routePolylineRef.current = polyline;
    }

    // 2. Add City & Weather Markers (Corridor route cities only)
    const smallScreen = typeof window !== 'undefined' && window.innerWidth < 640;
    const labelCityIds = selectRouteLabelCityIds(routeCities, mapZoom, smallScreen);
    routeCities.forEach(city => {
      const isRoutePoint = routeCityIds.has(city.id);
      const isOrigin = routeCities[0]?.id === city.id;
      const isDest = routeCities[routeCities.length - 1]?.id === city.id && routeCities.length > 1;
      const weather = weatherMap[city.id];

      const tempBadge = weather ? `${weather.temp}°C` : '--';
      const weatherEmoji = weather?.iconType === 'sun' ? '☀️' : 
                           weather?.iconType === 'rain' ? '🌧️' : 
                           weather?.iconType === 'fog' ? '🌫️' : 
                           weather?.iconType === 'wind' ? '💨' : 
                           weather?.iconType === 'snow' ? '❄️' : '⛅';
      
      const bgBadgeColor = isOrigin 
        ? '#10B981' 
        : isDest 
          ? '#EF4444' 
          : isRoutePoint 
            ? '#2563EB' 
            : '#4A4A35';

      // Origin/destination always labelled; intermediates only when the
      // collision selector allows them at this zoom/screen size.
      const showCityLabel = labelCityIds.has(city.id);
      const isIntermediateDot = !isOrigin && !isDest && !showCityLabel;
      const customIcon = L.divIcon({
        className: 'custom-leaflet-weather-pin',
        html: `
          <div style="
            display: flex;
            align-items: center;
            gap: 4px;
            background: ${isRoutePoint ? 'white' : 'rgba(255,255,255,0.92)'};
            border: 2px solid ${bgBadgeColor};
            border-radius: 999px;
            padding: 3px 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.25);
            cursor: pointer;
            transform: translate(-50%, -50%);
            white-space: nowrap;
            width: max-content;
            max-width: none;
            font-family: inherit;
            font-size: ${isOrigin || isDest ? 12 : 11}px;
            font-weight: 700;
            color: #1f2937;
            transition: all 0.2s ease;
          ">
            ${isIntermediateDot ? '<span style="width:10px;height:10px;border-radius:999px;background:#2563EB;display:block"></span>' : `<span style="font-size: 13px;">${weatherEmoji}</span>`}
            ${showCityLabel ? `<span style="color: ${bgBadgeColor};">${isUrdu ? city.nameUr.split('/')[0] : city.nameEn}</span>` : ''}
            ${isIntermediateDot ? '' : `<span style="
              background: ${bgBadgeColor};
              color: white;
              padding: 1px 5px;
              border-radius: 6px;
              font-size: 10px;
              font-weight: 800;
            ">${tempBadge}</span>`}
          </div>
        `,
        iconSize: showCityLabel ? [140, 32] : [18, 18],
        iconAnchor: showCityLabel ? [70, 16] : [9, 9]
      });

      const marker = L.marker([city.lat, city.lng], { icon: customIcon, zIndexOffset: isOrigin || isDest ? 900 : 500 }).addTo(markersGroup);

      const popupContent = isUrdu ? `
        <div style="font-family: system-ui, sans-serif; text-align: right; direction: rtl; padding: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; margin-bottom: 8px;">
            <div>
              <h3 style="margin: 0; font-size: 15px; font-weight: 800; color: #111827;">${city.nameUr}</h3>
              <span style="font-size: 10px; color: #6b7280;">${city.provinceUr} · ${city.elevationMeters} میٹر اونچائی</span>
            </div>
            <div style="font-size: 20px;">${weatherEmoji}</div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11px; margin-bottom: 8px;">
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">درجہ حرارت</span>
              <strong style="font-size: 13px; color: #1f2937;">${weather ? `${weather.temp}°C` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">حدِ نگاہ (دید)</span>
              <strong style="font-size: 13px; color: ${weather && weather.visibilityKm < 1 ? '#dc2626' : '#1f2937'};">${weather ? `${weather.visibilityKm} km` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">ہوا کی رفتار</span>
              <strong style="font-size: 12px; color: #1f2937;">${weather ? `${weather.windSpeed} km/h` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">نمی کا تناسب</span>
              <strong style="font-size: 12px; color: #1f2937;">${weather ? `${weather.humidity}%` : '--'}</strong>
            </div>
          </div>

          <div style="
            background: ${weather?.safetyLevel === 'alert' ? '#fee2e2' : weather?.safetyLevel === 'caution' ? '#fef3c7' : '#ecfdf5'};
            border: 1px solid ${weather?.safetyLevel === 'alert' ? '#f87171' : weather?.safetyLevel === 'caution' ? '#fcd34d' : '#6ee7b7'};
            border-radius: 8px;
            padding: 6px 8px;
            font-size: 10px;
            margin-bottom: 8px;
            color: #1f2937;
          ">
            <strong>روڈ کنڈیشن:</strong> ${weather ? weather.roadStatusUr : '--'}
          </div>

          <div style="font-size: 10px; color: #4b5563; margin-bottom: 6px;">
            <strong>منسلک ہائی ویز:</strong> ${city.highways.join(', ')}
          </div>
        </div>
      ` : `
        <div style="font-family: system-ui, sans-serif; text-align: left; direction: ltr; padding: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; margin-bottom: 8px;">
            <div>
              <h3 style="margin: 0; font-size: 15px; font-weight: 800; color: #111827;">${city.nameEn}</h3>
              <span style="font-size: 10px; color: #6b7280;">${city.provinceEn} · ${city.elevationMeters}m elevation</span>
            </div>
            <div style="font-size: 20px;">${weatherEmoji}</div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11px; margin-bottom: 8px;">
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">Temperature</span>
              <strong style="font-size: 13px; color: #1f2937;">${weather ? `${weather.temp}°C` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">Visibility</span>
              <strong style="font-size: 13px; color: ${weather && weather.visibilityKm < 1 ? '#dc2626' : '#1f2937'};">${weather ? `${weather.visibilityKm} km` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">Wind Speed</span>
              <strong style="font-size: 12px; color: #1f2937;">${weather ? `${weather.windSpeed} km/h` : '--'}</strong>
            </div>
            <div style="background: #f3f4f6; padding: 4px 6px; border-radius: 6px;">
              <span style="color: #6b7280; display: block; font-size: 9px;">Humidity</span>
              <strong style="font-size: 12px; color: #1f2937;">${weather ? `${weather.humidity}%` : '--'}</strong>
            </div>
          </div>

          <div style="
            background: ${weather?.safetyLevel === 'alert' ? '#fee2e2' : weather?.safetyLevel === 'caution' ? '#fef3c7' : '#ecfdf5'};
            border: 1px solid ${weather?.safetyLevel === 'alert' ? '#f87171' : weather?.safetyLevel === 'caution' ? '#fcd34d' : '#6ee7b7'};
            border-radius: 8px;
            padding: 6px 8px;
            font-size: 10px;
            margin-bottom: 8px;
            color: #1f2937;
          ">
            <strong>Road Status:</strong> ${weather ? weather.roadStatusEn : '--'}
          </div>

          <div style="font-size: 10px; color: #4b5563; margin-bottom: 6px;">
            <strong>Highways:</strong> ${city.highways.join(', ')}
          </div>
        </div>
      `;

      marker.bindPopup(popupContent, { maxWidth: 280 });
      marker.on('click', () => {
        setSelectedCityForDetail(city);
      });

    });

    // 3. Navigation Dynamic Vehicle / Live GPS Marker
    if (isNavigating && navCurrentPos) {
      const vehicleIcon = L.divIcon({
        className: 'custom-nav-vehicle-pin',
        html: `
          <div style="
            display: flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            background: #10B981;
            border: 3px solid white;
            border-radius: 50%;
            box-shadow: 0 0 16px rgba(16,185,129,0.9);
            transform: translate(-50%, -50%);
            animation: pulse 2s infinite;
          ">
            <span style="font-size: 18px;">🚚</span>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });

      L.marker([navCurrentPos.lat, navCurrentPos.lng], { icon: vehicleIcon, zIndexOffset: 1000 })
        .addTo(markersGroup)
        .bindPopup(isUrdu ? 'گاڑی کا لائیو مقام (نیویگیشن موڈ)' : 'Live Vehicle Position (Navigation Mode)');
      // GPS position never extends the route fit (a stray fix outside
      // Pakistan previously pulled the map out to a world view).
    } else if (userLocation) {
      const userIcon = L.divIcon({
        className: 'user-loc-pin',
        html: `
          <div style="
            width: 20px;
            height: 20px;
            background: #3B82F6;
            border: 3px solid white;
            border-radius: 50%;
            box-shadow: 0 0 10px rgba(59,130,246,0.8);
            transform: translate(-50%, -50%);
          "></div>
        `,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
      L.marker([userLocation.lat, userLocation.lng], { icon: userIcon })
        .addTo(markersGroup)
        .bindPopup(isUrdu ? 'آپ کی موجودہ لوکیشن' : 'Your Current Location');
    }

    // 3. Add Crowd-Sourced Hazard Markers (Requirement 5)
    visibleHazardReports.forEach((hazard) => {
      const meta = HAZARD_CATEGORIES[hazard.category] || HAZARD_CATEGORIES.traffic;
      const timeAgo = formatTimeAgo(hazard.createdAt, lang);
      const catLabel = isUrdu ? meta.labelUr : meta.labelEn;
      const isMyReport = auth.currentUser?.uid === hazard.reporterUid;

      const hazardIcon = L.divIcon({
        className: 'custom-leaflet-hazard-pin',
        html: `
          <div style="
            display: flex;
            align-items: center;
            justify-content: center;
            width: 30px;
            height: 30px;
            background: ${meta.markerColor};
            border: 2px solid white;
            border-radius: 50%;
            box-shadow: 0 4px 10px rgba(0,0,0,0.35);
            cursor: pointer;
            transform: translate(-50%, -50%);
          ">
            <span style="font-size: 15px;">⚠️</span>
          </div>
        `,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });

      const popupHtml = `
        <div style="min-width: 170px; font-family: sans-serif; direction: ${isUrdu ? 'rtl' : 'ltr'}; text-align: ${isUrdu ? 'right' : 'left'};">
          <div style="font-weight: bold; font-size: 13px; color: ${meta.markerColor}; margin-bottom: 3px;">
            ⚠️ ${catLabel}
          </div>
          <div style="font-size: 11px; color: #4b5563; margin-bottom: 4px;">
            ${hazard.cityNear ? (isUrdu ? `قریب: <strong>${hazard.cityNear}</strong>` : `Near: <strong>${hazard.cityNear}</strong>`) : (isUrdu ? 'ہائی وے' : 'Highway')}
          </div>
          <div style="font-size: 10px; color: #6b7280; margin-bottom: 6px;">
            🕒 ${timeAgo}
          </div>
          ${isMyReport ? `
            <button id="del-hazard-${hazard.id}" style="
              width: 100%;
              padding: 5px 8px;
              background: #fee2e2;
              color: #dc2626;
              border: 1px solid #fca5a5;
              border-radius: 6px;
              font-size: 10px;
              font-weight: bold;
              cursor: pointer;
            ">
              ${isUrdu ? 'میری رپورٹ حذف کریں' : 'Delete my report'}
            </button>
          ` : `
            <div style="display: flex; flex-direction: column; gap: 5px;">
              <button id="flag-hazard-${hazard.id}" style="
                width: 100%;
                padding: 5px 8px;
                background: #fef3c7;
                color: #92400e;
                border: 1px solid #fde68a;
                border-radius: 6px;
                font-size: 10px;
                font-weight: bold;
                cursor: pointer;
              ">
                🚩 ${isUrdu ? 'غیر مناسب رپورٹ (Flag / Report)' : 'Flag / Report Inaccurate'}
              </button>
              <button id="block-hazard-user-${hazard.id}" style="
                width: 100%;
                padding: 5px 8px;
                background: #f1f5f9;
                color: #334155;
                border: 1px solid #cbd5e1;
                border-radius: 6px;
                font-size: 10px;
                font-weight: bold;
                cursor: pointer;
              ">
                🚫 ${isUrdu ? 'اس صارف کو بلاک / چھپائیں' : 'Block / Hide Reporter'}
              </button>
            </div>
          `}
        </div>
      `;

      const marker = L.marker([hazard.lat, hazard.lng], { icon: hazardIcon, zIndexOffset: 800 })
        .addTo(markersGroup)
        .bindPopup(popupHtml);

      marker.on('popupopen', () => {
        if (isMyReport) {
          const btn = document.getElementById(`del-hazard-${hazard.id}`);
          if (btn) {
            btn.onclick = async () => {
              await deleteHazardReport(hazard.id, hazard.reporterUid);
              loadHazards();
              map.closePopup();
            };
          }
        } else {
          const flagBtn = document.getElementById(`flag-hazard-${hazard.id}`);
          if (flagBtn) {
            flagBtn.onclick = async () => {
              flagBtn.textContent = isUrdu ? 'رپورٹ ہو رہا ہے...' : 'Flagging...';
              const res = await flagHazardReport(hazard.id, 'Inaccurate or inappropriate user submission');
              showHazardToast(
                res.success
                  ? (isUrdu ? 'شکریہ! رپورٹ جائزے کے لیے درج کر لی گئی ہے۔' : (res.message || 'Report has been flagged for safety review.'))
                  : (isUrdu ? 'رپورٹ فلیگ کرنے کے لیے براہ کرم سائن اِن کریں۔' : (res.message || 'Please sign in to report/flag content.')),
                res.success ? 'success' : 'error'
              );
              loadHazards();
              map.closePopup();
            };
          }
          const blockBtn = document.getElementById(`block-hazard-user-${hazard.id}`);
          if (blockBtn) {
            blockBtn.onclick = () => {
              const updated = blockHazardReporter(hazard.reporterUid);
              setBlockedReporters(updated);
              map.closePopup();
              showHazardToast(
                isUrdu
                  ? 'اس صارف کی تمام رپورٹس آپ کے نقشے سے چھپا دی گئی ہیں۔'
                  : 'All hazard reports from this reporter have been hidden.',
                'info'
              );
            };
          }
        }
      });
    });

    // Auto-fit bounds only when the route itself changes — never on zoom,
    // otherwise label-density redraws would fight the user's zoom.
    const routeKey = routeCities.map(c => c.id).join('>');
    if (routeCities.length >= 2 && !isNavigating && fittedRouteKeyRef.current !== routeKey) {
      const fitRoute = () => {
        if (fittedRouteKeyRef.current === routeKey) return;
        map.invalidateSize();
        const size = map.getSize();
        if (size.x < 50 || size.y < 50) return; // retry timer below
        fittedRouteKeyRef.current = routeKey;
        map.fitBounds(L.latLngBounds(pakistanRouteFitBounds(routeCities)), {
          paddingTopLeft: [36, 36],
          paddingBottomRight: [36, 48],
          maxZoom: 8,
          animate: true
        });
      };
      fitRoute();
      // Container may mount at wrong size (hidden/narrow) locking a wide
      // Gulf-Nepal view; refit after layout settles regardless.
      setTimeout(() => { fittedRouteKeyRef.current = ''; fitRoute(); }, 400);
      setTimeout(() => { fittedRouteKeyRef.current = ''; fitRoute(); }, 1200);
    }
  }, [routeCities, weatherMap, lang, userLocation, isNavigating, navCurrentPos, visibleHazardReports, mapZoom]);

  // Swap Origin and Destination
  const handleSwapCities = () => {
    startTransition(() => {
      const temp = originCityId;
      setOriginCityId(destCityId);
      setDestCityId(temp);
    });
  };

  // Speak Urdu audio announcement
  const speakUrduAlert = (text: string) => {
    if (!voiceEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ur-PK';
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      // ignore
    }
  };

  // Start Real-Time Live Navigation (Opens Dedicated Navigation Page)
  const handleStartNavigation = () => {
    try {
      localStorage.setItem('wg_nav_origin', originCityId);
      localStorage.setItem('wg_nav_dest', destCityId);
    } catch {
      // ignore
    }
    onNavigate('navigation');
  };

  // Stop / Exit Navigation
  const handleStopNavigation = () => {
    setIsNavigating(false);
    setIsNavPaused(false);
    setNavCurrentPos(null);
    if (navIntervalRef.current) {
      clearInterval(navIntervalRef.current);
      navIntervalRef.current = null;
    }
    if (watchPositionIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchPositionIdRef.current);
      watchPositionIdRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  // Open Turn-by-Turn GPS directly in Google Maps
  const handleOpenGoogleMapsNav = () => {
    const origin = routeCities[0];
    const dest = routeCities[routeCities.length - 1];
    const url = `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${dest.lat},${dest.lng}&travelmode=driving`;
    openExternalUrl(url);
  };

  // Geolocation trigger
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocationError(isUrdu ? 'آپ کے موبائل براؤزر میں لوکیشن کی سہولت موجود نہیں۔' : 'Geolocation is not supported by your browser.');
      setTimeout(() => setLocationError(null), 5000);
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setLocatingUser(false);
        setLocationError(null);
        if (leafletMapRef.current) {
          leafletMapRef.current.flyTo([coords.lat, coords.lng], 11, { animate: true });
        }
      },
      () => {
        setLocatingUser(false);
        setLocationError(isUrdu ? 'لوکیشن حاصل کرنے میں مسئلہ پیش آیا۔ موبائل جی پی ایس آن کریں۔' : 'Could not fetch GPS location. Please enable location services.');
        setTimeout(() => setLocationError(null), 5000);
      },
      { timeout: 8000 }
    );
  };

  // Share route weather on WhatsApp
  const handleShareWeatherWhatsApp = () => {
    const origin = routeCities[0];
    const dest = routeCities[routeCities.length - 1];
    if (!origin || !dest) return;

    const originWeather = weatherMap[origin.id];
    const destWeather = weatherMap[dest.id];

    let message = '';
    if (isUrdu) {
      message += `*🚚 ڈرائیور دوست - روٹ و لائیو موسم رپورٹ*\n`;
      message += `🛣️ *روٹ:* ${origin.nameUr} تا ${dest.nameUr}\n`;
      message += `📏 *کل فاصلہ:* ${routeMetrics.distanceKm} کلومیٹر | ⏱️ *ٹرک وقت:* ~${routeMetrics.truckTime} گھنٹے\n\n`;
      
      message += `📍 *روانگی (${origin.nameUr}):*\n`;
      message += `• درجہ حرارت: ${originWeather ? `${originWeather.temp}°C (${originWeather.conditionUr})` : '--'}\n`;
      message += `• حدِ نگاہ: ${originWeather ? `${originWeather.visibilityKm} کلومیٹر` : '--'} | ہوا: ${originWeather ? `${originWeather.windSpeed} کلومیٹر/گھنٹہ` : '--'}\n`;
      message += `• سڑک کا حال: ${originWeather?.roadStatusUr || '--'}\n\n`;

      message += `📍 *منزل (${dest.nameUr}):*\n`;
      message += `• درجہ حرارت: ${destWeather ? `${destWeather.temp}°C (${destWeather.conditionUr})` : '--'}\n`;
      message += `• حدِ نگاہ: ${destWeather ? `${destWeather.visibilityKm} کلومیٹر` : '--'} | ہوا: ${destWeather ? `${destWeather.windSpeed} کلومیٹر/گھنٹہ` : '--'}\n`;
      message += `• سڑک کا حال: ${destWeather?.roadStatusUr || '--'}\n\n`;

      message += `⚠️ *موٹروے پولیس ہیلپ لائن:* 130`;
    } else {
      message += `*🚚 Driver Dost — Route & Live Weather Report*\n`;
      message += `🛣️ *Route:* ${origin.nameEn} to ${dest.nameEn}\n`;
      message += `📏 *Total Distance:* ${routeMetrics.distanceKm} KM | ⏱️ *Truck ETA:* ~${routeMetrics.truckTime} hours\n\n`;
      
      message += `📍 *Origin (${origin.nameEn}):*\n`;
      message += `• Temp: ${originWeather ? `${originWeather.temp}°C (${originWeather.conditionEn})` : '--'}\n`;
      message += `• Visibility: ${originWeather ? `${originWeather.visibilityKm} km` : '--'} | Wind: ${originWeather ? `${originWeather.windSpeed} km/h` : '--'}\n`;
      message += `• Road Status: ${originWeather?.roadStatusEn || '--'}\n\n`;

      message += `📍 *Destination (${dest.nameEn}):*\n`;
      message += `• Temp: ${destWeather ? `${destWeather.temp}°C (${destWeather.conditionEn})` : '--'}\n`;
      message += `• Visibility: ${destWeather ? `${destWeather.visibilityKm} km` : '--'} | Wind: ${destWeather ? `${destWeather.windSpeed} km/h` : '--'}\n`;
      message += `• Road Status: ${destWeather?.roadStatusEn || '--'}\n\n`;

      message += `⚠️ *NHMP Highway Police Helpline:* 130`;
    }

    const encoded = encodeURIComponent(message);
    const waUrl = `https://api.whatsapp.com/send?text=${encoded}`;
    try {
      const a = document.createElement('a');
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      window.location.href = waUrl;
    }
    setShareSuccess(true);
    setTimeout(() => setShareSuccess(false), 3000);
  };

  return (
    <div className={`h-[calc(100dvh-56px)] flex flex-col overflow-hidden max-w-7xl mx-auto w-full p-2 sm:p-3 gap-2 animate-in fade-in select-none ${isUrdu ? 'text-right' : 'text-left'}`} dir={isUrdu ? 'rtl' : 'ltr'}>
      
      {locationError && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold p-2 rounded-xl text-center shadow-2xs shrink-0">
          {locationError}
        </div>
      )}

      {hazardToast && (
        <div
          role="status"
          className={`text-xs font-bold p-2 rounded-xl text-center shadow-2xs shrink-0 border ${
            hazardToast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : hazardToast.tone === 'error'
                ? 'bg-red-50 border-red-300 text-red-900'
                : 'bg-slate-50 border-slate-300 text-slate-900'
          }`}
        >
          {hazardToast.text}
        </div>
      )}

      {/* Internal Cockpit Scrollable Container */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 pb-6">

        {/* SEARCHABLE CITY SELECTION BOX (From City & To City) */}
        <section className="bg-white p-2 sm:p-2.5 rounded-2xl shadow-2xs border border-[#ecece0] space-y-1.5">
          
          <div className="flex flex-wrap items-center justify-between border-b border-[#ecece0]/80 pb-1.5 gap-2">
            <div className="flex items-center gap-1.5">
              <div className="p-1.5 rounded-lg bg-[#8b9d77]/15 text-[#8b9d77]">
                <Search className="w-3.5 h-3.5" />
              </div>
              <div>
                <h2 className="font-serif font-bold text-xs sm:text-sm text-[#4a4a35]">
                  {isUrdu ? 'روٹ کا انتخاب کریں (شہر تلاش کریں)' : 'Select Route (Search Cities)'}
                </h2>
                <p className="text-[10px] text-[#8e8e75]">
                  {isUrdu
                    ? `${originCity.nameUr} ➔ ${destCity.nameUr} (${routeMetrics.distanceKm} کلومیٹر)`
                    : `${originCity.nameEn} ➔ ${destCity.nameEn} (${routeMetrics.distanceKm} km)`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsReportModalOpen(true)}
                className="min-h-[44px] px-2.5 py-1.5 bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-700 hover:to-amber-700 text-white rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs active:scale-95 shrink-0"
                title={isUrdu ? 'سڑک پر خطرہ رپورٹ کریں' : 'Report Road Hazard'}
              >
                <AlertTriangle className="w-3 h-3" />
                <span className="whitespace-normal leading-snug">{isUrdu ? 'خطرہ رپورٹ' : 'Report Hazard'}</span>
              </button>

              <div className="bg-[#fdfbf7] px-2 py-0.5 rounded-lg border border-[#ecece0] flex items-center gap-1 text-[11px]">
                <span className="text-[10px] text-[#8e8e75]">{isUrdu ? 'فاصلہ:' : 'Dist:'}</span>
                <span className="font-mono font-bold text-[#8b9d77]">{routeMetrics.distanceKm} km</span>
              </div>
            </div>
          </div>

          {/* Dual Searchable City Selectors - Single Line Side-by-Side */}
          {/* Dual Searchable City Selectors - Strictly Single Horizontal Row */}
          <div className="flex items-center gap-1.5 sm:gap-2 relative">
            
            {/* FROM CITY (کہاں سے روانگی) */}
            <div className="relative flex-1 min-w-0">
              {/* Input / Display */}
              <div 
                onClick={() => {
                  setIsOriginOpen(!isOriginOpen);
                  setIsDestOpen(false);
                }}
                className="w-full px-2.5 py-2 bg-[#fdfbf7] dark:bg-[#18191d] border-2 border-emerald-400 dark:border-emerald-600/80 hover:border-emerald-500 rounded-xl flex items-center justify-between cursor-pointer transition-all shadow-2xs text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className={`min-w-0 ${isUrdu ? 'text-right' : 'text-left'}`}>
                    <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-400 block leading-none mb-0.5">
                      {isUrdu ? 'روانگی' : 'From (Origin)'}
                    </span>
                    <span className="font-bold text-xs text-[#1f2937] dark:text-[#f8fafc] truncate block">
                      {isUrdu ? originCity.nameUr : originCity.nameEn}
                    </span>
                  </div>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-[#8e8e75] dark:text-[#cbd5e1] shrink-0 transition-transform ${isOriginOpen ? 'rotate-180' : ''}`} />
              </div>

              {/* Search Dropdown Popup */}
              {isOriginOpen && (
                <div className="absolute top-full right-0 left-0 sm:left-auto sm:w-80 mt-2 z-[600] bg-white dark:bg-[#1a1c22] rounded-2xl shadow-2xl border border-[#ecece0] dark:border-[#2d313b] p-3 space-y-2 max-h-72 flex flex-col animate-in fade-in">
                  <div className="relative">
                    <input
                      type="text"
                      value={originSearch}
                      onChange={(e) => setOriginSearch(e.target.value)}
                      placeholder={isUrdu ? 'شہر کا نام تلاش کریں...' : 'Search city...'}
                      autoFocus
                      className="w-full px-3 py-2 pr-9 bg-[#fdfbf7] dark:bg-[#121316] border border-[#ecece0] dark:border-[#2d313b] rounded-xl text-xs font-bold text-[#1f2937] dark:text-[#f8fafc] focus:outline-none focus:border-emerald-500"
                    />
                    <Search className="w-4 h-4 text-[#8e8e75] dark:text-[#94a3b8] absolute right-3 top-2.5" />
                  </div>

                  <div className="overflow-y-auto no-scrollbar space-y-1 flex-1">
                    {filteredOriginCities.length === 0 ? (
                      <div className="text-center py-4 text-xs text-[#8e8e75] dark:text-[#94a3b8]">
                        {isUrdu ? 'کوئی شہر نہیں ملا' : 'No city found'}
                      </div>
                    ) : (
                      filteredOriginCities.map(c => {
                        const isSel = c.id === originCityId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setOriginCityId(c.id);
                              setIsOriginOpen(false);
                              setOriginSearch('');
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                              isUrdu ? 'text-right' : 'text-left'
                            } ${
                              isSel ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-400 dark:border-emerald-600' : 'hover:bg-[#f0f0e4] dark:hover:bg-[#252830] text-[#4a4a35] dark:text-[#e2e8f0]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              <span>{isUrdu ? c.nameUr : c.nameEn}</span>
                            </div>
                            <span className="text-[10px] text-[#8e8e75] dark:text-[#94a3b8] bg-[#f0f0e4] dark:bg-[#121316] px-2 py-0.5 rounded-md">
                              {isUrdu ? c.provinceUr : c.provinceEn}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Direction Arrow */}
            <div className="shrink-0 flex items-center justify-center w-7 h-7 rounded-full bg-emerald-500/10 dark:bg-emerald-950/60 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <span className={`text-xs font-bold ${isUrdu ? 'rotate-180' : ''}`}>➔</span>
            </div>

            {/* TO CITY (کہاں تک منزل) */}
            <div className="relative flex-1 min-w-0">
              {/* Input / Display */}
              <div 
                onClick={() => {
                  setIsDestOpen(!isDestOpen);
                  setIsOriginOpen(false);
                }}
                className="w-full px-2.5 py-2 bg-[#fdfbf7] dark:bg-[#18191d] border-2 border-rose-400 dark:border-rose-600/80 hover:border-rose-500 rounded-xl flex items-center justify-between cursor-pointer transition-all shadow-2xs text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div className={`min-w-0 ${isUrdu ? 'text-right' : 'text-left'}`}>
                    <span className="text-[9px] font-bold text-rose-700 dark:text-rose-400 block leading-none mb-0.5">
                      {isUrdu ? 'منزل' : 'To (Destination)'}
                    </span>
                    <span className="font-bold text-xs text-[#1f2937] dark:text-[#f8fafc] truncate block">
                      {isUrdu ? destCity.nameUr : destCity.nameEn}
                    </span>
                  </div>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-[#8e8e75] dark:text-[#cbd5e1] shrink-0 transition-transform ${isDestOpen ? 'rotate-180' : ''}`} />
              </div>

              {/* Search Dropdown Popup */}
              {isDestOpen && (
                <div className="absolute top-full left-0 right-0 sm:right-auto sm:w-80 mt-2 z-[600] bg-white dark:bg-[#1a1c22] rounded-2xl shadow-2xl border border-[#ecece0] dark:border-[#2d313b] p-3 space-y-2 max-h-72 flex flex-col animate-in fade-in">
                  <div className="relative">
                    <input
                      type="text"
                      value={destSearch}
                      onChange={(e) => setDestSearch(e.target.value)}
                      placeholder={isUrdu ? 'منزل کا شہر تلاش کریں...' : 'Search destination...'}
                      autoFocus
                      className="w-full px-3 py-2 pr-9 bg-[#fdfbf7] dark:bg-[#121316] border border-[#ecece0] dark:border-[#2d313b] rounded-xl text-xs font-bold text-[#1f2937] dark:text-[#f8fafc] focus:outline-none focus:border-rose-500"
                    />
                    <Search className="w-4 h-4 text-[#8e8e75] dark:text-[#94a3b8] absolute right-3 top-2.5" />
                  </div>

                  <div className="overflow-y-auto no-scrollbar space-y-1 flex-1">
                    {filteredDestCities.length === 0 ? (
                      <div className="text-center py-4 text-xs text-[#8e8e75] dark:text-[#94a3b8]">
                        {isUrdu ? 'کوئی شہر نہیں ملا' : 'No city found'}
                      </div>
                    ) : (
                      filteredDestCities.map(c => {
                        const isSel = c.id === destCityId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setDestCityId(c.id);
                              setIsDestOpen(false);
                              setDestSearch('');
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                              isUrdu ? 'text-right' : 'text-left'
                            } ${
                              isSel ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-400 dark:border-rose-600' : 'hover:bg-[#f0f0e4] dark:hover:bg-[#252830] text-[#4a4a35] dark:text-[#e2e8f0]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                              <span>{isUrdu ? c.nameUr : c.nameEn}</span>
                            </div>
                            <span className="text-[10px] text-[#8e8e75] dark:text-[#94a3b8] bg-[#f0f0e4] dark:bg-[#121316] px-2 py-0.5 rounded-md">
                              {isUrdu ? c.provinceUr : c.provinceEn}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

        </section>

      {/* LIVE NAVIGATION HUD PANEL (When Navigation is Active) */}
      {isNavigating && (
        <section className="bg-gradient-to-r from-[#1e3a68] via-[#162a4d] to-[#1e3a68] text-white p-5 sm:p-7 rounded-[32px] sm:rounded-[36px] shadow-lg border-2 border-emerald-400 space-y-4 animate-in fade-in">
          
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/20 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500 text-white rounded-2xl animate-pulse shadow-md">
                <Navigation className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 bg-emerald-400/20 text-emerald-300 rounded-full text-[10px] font-bold border border-emerald-400/30">
                    {isUrdu ? 'لائیو GPS نیویگیشن فعال ہے' : 'Live GPS Navigation Active'}
                  </span>
                  <span className="text-xs text-white/70">
                    {isUrdu ? `${originCity.nameUr} تا ${destCity.nameUr}` : `${originCity.nameEn} to ${destCity.nameEn}`}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold font-serif text-white mt-0.5">
                  {isUrdu ? 'اگلا اسٹیشن: ' : 'Next Station: '}
                  {isUrdu
                    ? (routeCities[Math.min(routeCities.length - 1, navStepIndex + 1)]?.nameUr || destCity.nameUr)
                    : (routeCities[Math.min(routeCities.length - 1, navStepIndex + 1)]?.nameEn || destCity.nameEn)}
                </h2>
              </div>
            </div>

            {/* Navigation HUD Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setVoiceEnabled(!voiceEnabled)}
                title={voiceEnabled ? (isUrdu ? 'آواز بند کریں' : 'Mute Voice') : (isUrdu ? 'آواز آن کریں' : 'Unmute Voice')}
                className={`p-2.5 rounded-2xl border transition-all cursor-pointer ${
                  voiceEnabled ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300' : 'bg-white/10 border-white/20 text-white/60'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleOpenGoogleMapsNav}
                title={isUrdu ? 'گوگل میپس میں ٹرن بائی ٹرن GPS کھولیں' : 'Open in Google Maps App'}
                className="px-3.5 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/20"
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-300" />
                <span>{isUrdu ? 'گوگل میپس ایپ' : 'Google Maps'}</span>
              </button>

              <button
                type="button"
                onClick={handleStopNavigation}
                className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{isUrdu ? 'نیویگیشن ختم' : 'Stop Navigation'}</span>
              </button>
            </div>
          </div>

          {/* Metric Dashboard HUD */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10">
              <span className="text-[11px] text-white/70 block">
                {isUrdu ? 'باقی فاصلہ' : 'Remaining Distance'}
              </span>
              <strong className="text-xl sm:text-2xl font-mono font-bold text-emerald-300">
                {navRemainingDistKm.toLocaleString()} <span className="text-xs">km</span>
              </strong>
            </div>

            <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10">
              <span className="text-[11px] text-white/70 block">
                {isUrdu ? 'گاڑی کی رفتار' : 'Current Speed'}
              </span>
              <strong className="text-xl sm:text-2xl font-mono font-bold text-amber-300">
                {navCurrentSpeed} <span className="text-xs">km/h</span>
              </strong>
            </div>

            <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10">
              <span className="text-[11px] text-white/70 block">
                {isUrdu ? 'پہنچنے کا وقت (ETA)' : 'Estimated Arrival (ETA)'}
              </span>
              <strong className="text-lg sm:text-xl font-serif font-bold text-white">
                {navEtaText}
              </strong>
            </div>

            <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl border border-white/10">
              <span className="text-[11px] text-white/70 block">
                {isUrdu ? 'سفر کا مرحلہ' : 'Trip Progress'}
              </span>
              <strong className="text-lg sm:text-xl font-mono font-bold text-white">
                {navProgressPct}%
              </strong>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-white/20 h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-emerald-400 h-full transition-all duration-500 rounded-full shadow-sm"
              style={{ width: `${navProgressPct}%` }}
            />
          </div>

        </section>
      )}

      {/* Main Section: Interactive Map + Route Stations */}
      <div className="flex flex-col gap-2">
        
        {/* Interactive Leaflet Map Container */}
        <div className="bg-white p-1.5 sm:p-2 rounded-2xl shadow-2xs border border-[#ecece0] overflow-hidden relative">
          
          {/* Map Layer Switcher Floating Pill */}
          <div className={`absolute top-3 ${isUrdu ? 'right-3' : 'left-3'} z-[500] bg-white/95 backdrop-blur-md p-1 rounded-xl shadow-xs border border-[#ecece0] flex items-center gap-0.5 text-[10px] font-bold`}>
            <button
              type="button"
              onClick={() => setActiveMapLayer('streets')}
              className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${activeMapLayer === 'streets' ? 'bg-[#8b9d77] text-white' : 'text-[#4a4a35] hover:bg-[#f0f0e4]'}`}
            >
              {isUrdu ? 'سڑکیں' : 'Streets'}
            </button>
            <button
              type="button"
              onClick={() => setActiveMapLayer('satellite')}
              className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${activeMapLayer === 'satellite' ? 'bg-[#8b9d77] text-white' : 'text-[#4a4a35] hover:bg-[#f0f0e4]'}`}
            >
              {isUrdu ? 'سیٹلائٹ' : 'Satellite'}
            </button>
            <button
              type="button"
              onClick={() => setActiveMapLayer('terrain')}
              className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${activeMapLayer === 'terrain' ? 'bg-[#8b9d77] text-white' : 'text-[#4a4a35] hover:bg-[#f0f0e4]'}`}
            >
              {isUrdu ? 'پہاڑ' : 'Terrain'}
            </button>
            <button
              type="button"
              onClick={() => setActiveMapLayer('dark')}
              className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${activeMapLayer === 'dark' ? 'bg-[#222] text-white' : 'text-[#4a4a35] hover:bg-[#f0f0e4]'}`}
            >
              {isUrdu ? 'نائٹ' : 'Night'}
            </button>
          </div>

          {/* Weather Legend Float on Map */}
          <div className={`absolute top-3 ${isUrdu ? 'left-3 text-right' : 'right-3 text-left'} z-[500] bg-white/90 backdrop-blur-md px-2.5 py-1 rounded-xl shadow-xs border border-[#ecece0] text-[9px] text-[#4a4a35] space-y-0.5 hidden sm:block`}>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-0.5">{isUrdu ? '🟢 صاف' : '🟢 Clear'}</span>
              <span className="flex items-center gap-0.5">{isUrdu ? '🟡 دھند/بارش' : '🟡 Rain/Fog'}</span>
              <span className="flex items-center gap-0.5">{isUrdu ? '🔴 وارننگ' : '🔴 Alert'}</span>
            </div>
          </div>

          {/* Map Canvas */}
          <div 
            ref={mapContainerRef} 
            id="pakistan-route-weather-map"
            className="w-full h-[300px] sm:h-[360px] md:h-[400px] rounded-xl z-0 overflow-hidden"
            style={{ background: '#e5e7eb', minHeight: 300 }}
          />
        </div>

        {/* Route Weather Advisory Summary Banner (Kept & Compact) */}
        <RouteWeatherAdvisoryBanner
          lang={lang}
          routeCities={routeCities}
          weatherMap={weatherMap}
          loadingWeather={loadingWeather}
          weatherFetchError={weatherFetchError}
          weatherCachedTimestamp={weatherCachedTimestamp}
          originCity={originCity}
          destCity={destCity}
          onRefreshWeather={fetchAllCitiesWeather}
        />

        {/* Crowd-Sourced Road Hazard Advisory Summary Banner (Only alerts if active hazard reports exist or reporters hidden) */}
        <RouteHazardAdvisoryBanner
          lang={lang}
          summaries={routeHazardSummaries}
          onOpenReportModal={() => setIsReportModalOpen(true)}
          onRefresh={loadHazards}
          isRefreshing={loadingHazards}
          blockedCount={blockedReporters.length}
          onRestoreBlocked={() => {
            setBlockedReporters(clearBlockedHazardReporters());
            showHazardToast(
              isUrdu ? 'چھپائے گئے صارفین کی رپورٹس دوبارہ بحال کر دی گئی ہیں۔' : 'Hidden reporters have been restored.',
              'info'
            );
          }}
        />

        {/* Navigation & Highway Actions Bar (Right below Map for immediate access) */}
        <div className="bg-white p-2 sm:p-2.5 rounded-2xl shadow-2xs border border-[#ecece0] flex flex-col md:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 w-full md:w-auto">
            <button
              type="button"
              onClick={handleStartNavigation}
              className="flex-1 md:flex-initial px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-serif font-bold text-xs shadow-2xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white shrink-0" />
              <span>{isUrdu ? 'لائیو نیویگیشن شروع کریں' : 'Start Live Navigation'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenGoogleMapsNav}
              title={isUrdu ? 'گوگل میپس میں نیویگیشن کھولیں' : 'Open in Google Maps'}
              className="px-3 py-2 rounded-xl bg-[#1e3a68] hover:bg-[#162a4d] text-white text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer shadow-2xs shrink-0"
            >
              <ExternalLink className="w-3 h-3 text-emerald-300" />
              <span>{isUrdu ? 'گوگل میپس' : 'Google Maps'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 w-full md:w-auto shrink-0">
            {/* 1. WHATSAPP SHARE */}
            <button
              type="button"
              onClick={handleShareWeatherWhatsApp}
              aria-label={isUrdu ? 'واٹس ایپ پر شیئر کریں' : 'Share on WhatsApp'}
              className="py-2 px-2.5 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer shadow-2xs active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>{shareSuccess ? (isUrdu ? 'شیئر ہو گیا!' : 'Shared!') : (isUrdu ? 'واٹس ایپ' : 'WhatsApp')}</span>
            </button>

            {/* 2. MY LOCATION */}
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={locatingUser}
              aria-label={isUrdu ? 'میری لوکیشن' : 'My Location'}
              className="py-2 px-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer shadow-2xs active:scale-95 disabled:opacity-75"
            >
              <Crosshair className={`w-3.5 h-3.5 shrink-0 ${locatingUser ? 'animate-spin' : ''}`} />
              <span>{locatingUser ? (isUrdu ? 'تلاش...' : 'Locating...') : (isUrdu ? 'لوکیشن' : 'Location')}</span>
            </button>

            {/* 3. WEATHER REFRESH */}
            <button
              type="button"
              onClick={fetchAllCitiesWeather}
              disabled={loadingWeather}
              aria-label={isUrdu ? 'موسم اپڈیٹ کریں' : 'Refresh Weather'}
              className="py-2 px-2.5 rounded-xl bg-[#8b9d77] hover:bg-[#7a8c66] text-white text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer shadow-2xs active:scale-95 disabled:opacity-75"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loadingWeather ? 'animate-spin' : ''}`} />
              <span>{loadingWeather ? (isUrdu ? 'اپڈیٹ...' : 'Updating...') : (isUrdu ? 'ریفریش' : 'Refresh')}</span>
            </button>
          </div>
        </div>

        {/* ROUTE STATIONS AND MAJOR PAKISTANI CITIES LIVE WEATHER GRID */}
        <div className="bg-white p-3 sm:p-4 rounded-2xl shadow-2xs border border-[#ecece0] space-y-3">
          
          {/* Header Banner */}
          <div className="flex items-center justify-between pb-2 border-b border-[#ecece0]">
            <div className="flex items-center gap-2">
              <div className="p-1 rounded-lg bg-[#8b9d77]/15 text-[#8b9d77]">
                <Navigation className="w-4 h-4" />
              </div>
              <div className={isUrdu ? 'text-right' : 'text-left'}>
                <h3 className="text-xs sm:text-sm font-serif font-bold text-[#4a4a35] leading-tight">
                  {allDisplayCities.some(c => weatherMap[c.id])
                    ? (isUrdu ? 'روٹ کوریڈور کے اسٹیشنز اور موسمی صورتحال' : 'Route Corridor Stations & Live Weather')
                    : (isUrdu ? 'روٹ کوریڈور کے اسٹیشنز — موسم دستیاب نہیں' : 'Route Corridor Stations — Weather Unavailable')}
                </h3>
                <span className="text-[10px] text-[#8e8e75]">
                  {allDisplayCities.length} {isUrdu ? 'اسٹیشنز و چیک پوائنٹس' : 'Route stations & transit stops'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-[#8b9d77] font-bold bg-[#fdfbf7] border border-[#ecece0] px-2 py-0.5 rounded-lg">
                {isUrdu ? `${originCity.nameUr} ➔ ${destCity.nameUr}` : `${originCity.nameEn} ➔ ${destCity.nameEn}`}
              </span>
            </div>
          </div>

          {/* ALL RELEVANT CITY BOXES (Route Corridor Cities Only) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs text-[#8e8e75] font-serif">
                {allDisplayCities.some(c => weatherMap[c.id])
                  ? (isUrdu
                      ? `منتخب کردہ روٹ کے تمام درمیانی اسٹیشنز کا تازہ ترین موسمی احوال:`
                      : `Live weather for transit stations along selected route:`)
                  : (isUrdu
                      ? `موسم دستیاب نہیں — کوئی اندازہ نہیں دکھایا جا رہا۔ آخری اپڈیٹ: ${weatherCachedTimestamp ? new Date(weatherCachedTimestamp).toLocaleString('ur-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : 'کوئی نہیں'}${weatherFetchError ? ' · خرابی: موسم حاصل نہیں ہو سکا' : ''} · NHMP 130 کنفرم کریں`
                      : `Weather unavailable — no guessed values shown. Last updated: ${weatherCachedTimestamp ? new Date(weatherCachedTimestamp).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : 'never'}${weatherFetchError ? ' · Error: weather fetch failed' : ''} · Confirm NHMP 130`)}
              </span>
              <span className="text-[10px] text-[#8e8e75]">
                {isUrdu ? 'تفصیل کے لیے شہر پر کلک کریں' : 'Click card to focus on map'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
              {allDisplayCities.map((city, idx) => {
                const weather = weatherMap[city.id];
                const isOrigin = city.id === originCity.id;
                const isDest = city.id === destCity.id;
                const isRouteStop = routeCities.some(rc => rc.id === city.id);
                return (
                  <div
                    key={city.id}
                    onClick={() => {
                      setSelectedCityForDetail(city);
                      if (leafletMapRef.current) {
                        leafletMapRef.current.flyTo([city.lat, city.lng], 9, { animate: true });
                      }
                    }}
                    dir={isUrdu ? 'rtl' : 'ltr'}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden group ${
                      isUrdu ? 'text-right' : 'text-left'
                    } ${
                      isOrigin
                        ? 'bg-emerald-50/70 border-emerald-300 hover:border-emerald-500'
                        : isDest
                          ? 'bg-rose-50/70 border-rose-300 hover:border-rose-500'
                          : isRouteStop
                            ? 'bg-[#fdfbf7] border-[#8b9d77]/40 hover:border-[#8b9d77] hover:bg-white'
                            : 'bg-white border-[#ecece0] hover:border-[#8b9d77] hover:bg-[#fdfbf7]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className={`${isUrdu ? 'text-left order-2' : 'text-right order-2'}`}>
                        <div className="text-base sm:text-lg font-serif font-bold text-[#4a4a35]">
                          {weather ? `${weather.temp}°C` : '--'}
                        </div>
                        <div className="text-[10px] text-[#8e8e75]">
                          {weather ? (isUrdu ? weather.conditionUr : weather.conditionEn) : '--'}
                          {weather?.updatedAt && (
                            <span className="block text-[8px] text-[#8e8e75]/80 font-mono">
                              🕒 {weather.updatedAt}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={`${isUrdu ? 'text-right order-1' : 'text-left order-1'}`}>
                        <div className={`flex items-center ${isUrdu ? 'justify-start' : 'justify-start'} gap-1.5`}>
                          <h3 className="font-serif font-bold text-xs sm:text-sm text-[#4a4a35]">
                            {isUrdu ? city.nameUr : city.nameEn}
                          </h3>
                          <span className={`w-2 h-2 rounded-full ${isOrigin ? 'bg-emerald-500' : isDest ? 'bg-rose-500' : isRouteStop ? 'bg-blue-500' : 'bg-slate-300'}`}></span>
                        </div>
                        <span className="text-[10px] text-[#8e8e75] font-sans">
                          {isOrigin
                            ? (isUrdu ? 'روانگی مقام' : 'Origin Station')
                            : isDest
                              ? (isUrdu ? 'منزل مقام' : 'Destination')
                              : isRouteStop
                                ? (isUrdu ? 'روٹ اسٹیشن' : 'Route Station')
                                : (isUrdu ? (city.provinceUr || 'پاکستان') : (city.provinceEn || 'Pakistan'))}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] pt-1.5 border-t border-[#ecece0]/80 dark:border-[#3d3e33]">
                      <div className="bg-white/80 dark:bg-[#25261f] p-1 rounded-xl border border-transparent dark:border-[#3d3e33]">
                        <span className="text-[#8e8e75] dark:text-[#b4b5a6] block text-[9px]">{isUrdu ? 'دید' : 'Vis'}</span>
                        <strong className={weather && weather.visibilityKm < 1 ? 'text-red-600 dark:text-red-400' : 'text-[#4a4a35] dark:text-[#fafaf7]'}>
                          {weather ? `${weather.visibilityKm}km` : '--'}
                        </strong>
                      </div>
                      <div className="bg-white/80 dark:bg-[#25261f] p-1 rounded-xl border border-transparent dark:border-[#3d3e33]">
                        <span className="text-[#8e8e75] dark:text-[#b4b5a6] block text-[9px]">{isUrdu ? 'ہوا' : 'Wind'}</span>
                        <strong className="text-[#4a4a35] dark:text-[#fafaf7]">{weather ? `${weather.windSpeed}k/h` : '--'}</strong>
                      </div>
                      <div className="bg-white/80 dark:bg-[#25261f] p-1 rounded-xl border border-transparent dark:border-[#3d3e33]">
                        <span className="text-[#8e8e75] dark:text-[#b4b5a6] block text-[9px]">{isUrdu ? 'نمی' : 'Hum'}</span>
                        <strong className="text-[#4a4a35] dark:text-[#fafaf7]">{weather ? `${weather.humidity}%` : '--'}</strong>
                      </div>
                    </div>

                    {weather && weather.fogWarning && (
                      <div className={`mt-2 text-[10px] font-bold text-amber-900 bg-amber-100/90 border border-amber-300 rounded-xl px-2 py-1 flex items-center gap-1 ${isUrdu ? 'justify-end' : 'justify-start'}`}>
                        <span>{isUrdu ? 'دھند / اسموگ وارننگ' : 'Fog / Smog Warning'}</span>
                        <CloudFog className="w-3 h-3 text-amber-700 shrink-0" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* Selected Transit Hub Detail Card (when clicked on map) */}
        {selectedCityForDetail && (
          <div className="bg-white p-6 rounded-[32px] sm:rounded-[36px] shadow-md border-2 border-[#8b9d77] space-y-4 animate-in fade-in max-w-xl mx-auto w-full">
            <div className="flex items-center justify-between border-b border-[#ecece0] pb-3">
              <button
                type="button"
                onClick={() => setSelectedCityForDetail(null)}
                className="text-[#8e8e75] hover:text-[#4a4a35] text-xs font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
              <div>
                <h3 className="font-serif font-bold text-base text-[#4a4a35]">
                  {isUrdu ? selectedCityForDetail.nameUr : selectedCityForDetail.nameEn}
                </h3>
                <span className="text-[10px] text-[#8e8e75]">
                  {isUrdu ? selectedCityForDetail.provinceUr : selectedCityForDetail.provinceEn} · {selectedCityForDetail.elevationMeters}m {isUrdu ? 'اونچائی' : 'altitude'}
                </span>
              </div>
            </div>

            {weatherMap[selectedCityForDetail.id] && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                      weatherMap[selectedCityForDetail.id].safetyLevel === 'alert'
                        ? 'bg-red-100 text-red-700'
                        : weatherMap[selectedCityForDetail.id].safetyLevel === 'caution'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {isUrdu ? weatherMap[selectedCityForDetail.id].conditionUr : weatherMap[selectedCityForDetail.id].conditionEn}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className={isUrdu ? 'text-right' : 'text-left'}>
                      <div className="text-xl font-serif font-bold text-[#4a4a35]">
                        {weatherMap[selectedCityForDetail.id].temp}°C
                      </div>
                      <div className="text-xs text-[#8e8e75]">
                        {isUrdu ? 'محسوس:' : 'Feels:'} {weatherMap[selectedCityForDetail.id].apparentTemp}°C
                      </div>
                    </div>
                    <span className="text-2xl">
                      {weatherMap[selectedCityForDetail.id].iconType === 'sun' ? '☀️' : 
                       weatherMap[selectedCityForDetail.id].iconType === 'rain' ? '🌧️' : 
                       weatherMap[selectedCityForDetail.id].iconType === 'fog' ? '🌫️' : '⛅'}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-[#fdfbf7] rounded-2xl border border-[#ecece0] text-xs space-y-1">
                  <strong className="text-[#4a4a35] block">{isUrdu ? 'سڑک کی صورتحال:' : 'Road Condition:'}</strong>
                  <p className="text-[#5a5a40]">
                    {isUrdu ? weatherMap[selectedCityForDetail.id].roadStatusUr : weatherMap[selectedCityForDetail.id].roadStatusEn}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOriginCityId(selectedCityForDetail.id);
                      setSelectedCityForDetail(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-300 text-[11px] font-bold transition-all hover:bg-emerald-100 cursor-pointer"
                  >
                    {isUrdu ? 'روانگی بنائیں' : 'Set as Origin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDestCityId(selectedCityForDetail.id);
                      setSelectedCityForDetail(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-rose-50 text-rose-800 border border-rose-300 text-[11px] font-bold transition-all hover:bg-rose-100 cursor-pointer"
                  >
                    {isUrdu ? 'منزل بنائیں' : 'Set as Destination'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Hazard Reporting Modal (Requirement 4) */}
        <HazardReportingModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          lang={lang}
          currentGpsLocation={userLocation}
          onReportSubmitted={loadHazards}
        />

      </div>

      </div>

    </div>
  );
};
