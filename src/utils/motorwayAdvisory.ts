/**
 * Driver Dost - 100% Automated Zero-Maintenance Motorway & Ground Fog Advisory
 *
 * Combines free, CORS-open real-time physical ground weather sensors (ICAO METAR via VATSIM)
 * across Pakistan's motorway corridors with live Geo News RSS motorway/fog filtering so
 * winter radiation fog and low-visibility motorway risks are detected automatically even when
 * satellite sky cover reads "Clear".
 */

import { calculateDistanceKm } from './hazardReports';

export type MotorwayFogSeverity = 'none' | 'mist_caution' | 'dense_fog_alert';

export interface PakistanMetarStation {
  icao: string;
  nameEn: string;
  nameUr: string;
  corridors: string;
  lat: number;
  lng: number;
}

export const PAKISTAN_METAR_STATIONS: readonly PakistanMetarStation[] = [
  {
    icao: 'OPFA',
    nameEn: 'Faisalabad / Samundri',
    nameUr: 'فیصل آباد / سمندری',
    corridors: 'M-3 · M-4',
    lat: 31.365,
    lng: 72.995
  },
  {
    icao: 'OPLA',
    nameEn: 'Lahore',
    nameUr: 'لاہور',
    corridors: 'M-2 · M-3 · M-11',
    lat: 31.522,
    lng: 74.404
  },
  {
    icao: 'OPMT',
    nameEn: 'Multan',
    nameUr: 'ملتان',
    corridors: 'M-4 · M-5',
    lat: 30.203,
    lng: 71.419
  },
  {
    icao: 'OPIS',
    nameEn: 'Islamabad / Kallar Kahar',
    nameUr: 'اسلام آباد / کلر کہار',
    corridors: 'M-1 · M-2',
    lat: 33.551,
    lng: 72.827
  },
  {
    icao: 'OPST',
    nameEn: 'Sialkot / Gujranwala',
    nameUr: 'سیالکوٹ / گوجرانوالہ',
    corridors: 'M-11 · GT Road',
    lat: 32.535,
    lng: 74.364
  },
  {
    icao: 'OPPS',
    nameEn: 'Peshawar',
    nameUr: 'پشاور',
    corridors: 'M-1',
    lat: 33.994,
    lng: 71.515
  },
  {
    icao: 'OPKC',
    nameEn: 'Karachi / M-9',
    nameUr: 'کراچی / ایم 9',
    corridors: 'M-9',
    lat: 24.906,
    lng: 67.161
  }
] as const;

export interface ParsedMetarObservation {
  icao: string;
  rawOb: string;
  visibilityMeters: number | null;
  visibilityKm: number | null;
  tempC: number | null;
  dewPointC: number | null;
  windKmh: number | null;
  phenomena: string[];
  fogSeverity: MotorwayFogSeverity;
  obsTimeCode: string;
}

export interface LiveNewsMotorwayAlert {
  title: string;
  link: string;
  pubDateMs: number;
  status: 'closed' | 'reopened' | 'advisory';
  source: string;
}

export interface AutomatedMotorwayAdvisory {
  station: PakistanMetarStation;
  distanceKm: number;
  metar: ParsedMetarObservation | null;
  newsAlert: LiveNewsMotorwayAlert | null;
  advisoryLevel: 'safe' | 'caution' | 'alert';
  headlineUr: string;
  headlineEn: string;
  sourceNoteUr: string;
  sourceNoteEn: string;
  fetchedAt: number;
}

export const METAR_FEED_URL =
  'https://metar.vatsim.net/metar.php?id=OPLA,OPFA,OPMT,OPIS,OPPS,OPST,OPKC';
export const GEO_NEWS_RSS_URL = 'https://www.geo.tv/rss/1/1';
export const NHMP_ADVISORY_URL = 'https://nhmp.gov.pk/travel-advisory';

const METAR_CACHE_KEY = 'wg_metar_pk_cache_v1';
const NEWS_RSS_CACHE_KEY = 'wg_geo_motorway_rss_v1';
const METAR_CACHE_TTL_MS = 10 * 60 * 1000;
const NEWS_CACHE_TTL_MS = 20 * 60 * 1000;
const NEWS_MAX_AGE_MS = 8 * 60 * 60 * 1000;

function parseMetarTempToken(rawToken: string): number | null {
  const m = rawToken.match(/^(M?)(\d{2})$/);
  if (!m) return null;
  const val = parseInt(m[2], 10);
  return m[1] === 'M' ? -val : val;
}

/**
 * Parses a standard WMO/ICAO METAR observation line into structured ground visibility,
 * temperature/dew-point spread, and fog phenomena tokens.
 */
export function parseMetarObservation(rawLine: string): ParsedMetarObservation | null {
  const line = String(rawLine || '').trim().replace(/^METAR\s+/i, '');
  if (!line) return null;

  const tokens = line.split(/\s+/);
  const icao = tokens[0]?.toUpperCase();
  if (!icao || !/^[A-Z]{4}$/.test(icao)) return null;

  const obsTimeCode = tokens.find((t) => /^\d{6}Z$/.test(t)) || '';

  // Wind (e.g. 00000KT, 23008KT, 18012G20KT)
  let windKmh: number | null = null;
  const windToken = tokens.find((t) => /^(?:\d{3}|VRB)\d{2}(?:G\d{2})?KT$/.test(t));
  if (windToken) {
    const wm = windToken.match(/(?:\d{3}|VRB)(\d{2})/);
    if (wm) {
      windKmh = Math.round(parseInt(wm[1], 10) * 1.852);
    }
  }

  // Visibility in meters (ICAO 4-digit meters, CAVOK, or statute miles)
  let visibilityMeters: number | null = null;
  const mainBody = line.split(/\s+RMK\b|\s+BECMG\b|\s+TEMPO\b/i)[0] || line;
  const mainTokens = mainBody.split(/\s+/);

  if (mainTokens.includes('CAVOK')) {
    visibilityMeters = 10000;
  } else {
    for (const tok of mainTokens.slice(1)) {
      if (/^\d{4}$/.test(tok)) {
        const val = parseInt(tok, 10);
        visibilityMeters = val === 9999 ? 10000 : val;
        break;
      }
      const smFrac = tok.match(/^(\d+)\/(\d+)SM$/);
      if (smFrac) {
        const miles = parseInt(smFrac[1], 10) / Math.max(1, parseInt(smFrac[2], 10));
        visibilityMeters = Math.round(miles * 1609.34);
        break;
      }
      const smWhole = tok.match(/^(\d+(?:\.\d+)?)SM$/);
      if (smWhole) {
        visibilityMeters = Math.round(parseFloat(smWhole[1]) * 1609.34);
        break;
      }
    }
  }

  // Weather phenomena (FG, FZFG, BR, HZ, FU, RA, TSRA, DZ, etc.)
  const phenomena: string[] = [];
  for (const tok of mainTokens.slice(1)) {
    if (/^(?:[+-]|VC)?(?:MI|PR|BC|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|BR|FG|FU|VA|DU|SA|HZ|SQ|PO|FC|SS|DS)+$/.test(tok)) {
      phenomena.push(tok);
    }
  }

  // Temp / Dew Point (e.g. 15/13 or M02/M03)
  let tempC: number | null = null;
  let dewPointC: number | null = null;
  const tdToken = mainTokens.find((t) => /^M?\d{2}\/M?\d{2}$/.test(t));
  if (tdToken) {
    const [tPart, dPart] = tdToken.split('/');
    tempC = parseMetarTempToken(tPart);
    dewPointC = parseMetarTempToken(dPart);
  }

  const hasDenseFogPhenomenon = phenomena.some((p) => p.includes('FG'));
  const hasMistOrHaze = phenomena.some((p) => p.includes('BR') || p.includes('HZ') || p.includes('FU'));
  const spread = tempC !== null && dewPointC !== null ? tempC - dewPointC : null;

  let fogSeverity: MotorwayFogSeverity = 'none';
  if (
    hasDenseFogPhenomenon ||
    (visibilityMeters !== null && visibilityMeters <= 500)
  ) {
    fogSeverity = 'dense_fog_alert';
  } else if (
    (visibilityMeters !== null && visibilityMeters <= 1500) ||
    (hasMistOrHaze && visibilityMeters !== null && visibilityMeters <= 2500) ||
    (spread !== null && spread <= 2 && (windKmh === null || windKmh <= 10) && (visibilityMeters === null || visibilityMeters <= 3000))
  ) {
    fogSeverity = 'mist_caution';
  }

  return {
    icao,
    rawOb: line,
    visibilityMeters,
    visibilityKm: visibilityMeters !== null ? Math.round((visibilityMeters / 1000) * 10) / 10 : null,
    tempC,
    dewPointC,
    windKmh,
    phenomena,
    fogSeverity,
    obsTimeCode
  };
}

export function parseMetarFeed(rawText: string): Record<string, ParsedMetarObservation> {
  const map: Record<string, ParsedMetarObservation> = {};
  const lines = String(rawText || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const parsed = parseMetarObservation(rawLine);
    if (parsed) {
      map[parsed.icao] = parsed;
    }
  }
  return map;
}

export function findNearestPakistanMetarStation(
  lat: number,
  lng: number
): { station: PakistanMetarStation; distanceKm: number } {
  let best = PAKISTAN_METAR_STATIONS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const st of PAKISTAN_METAR_STATIONS) {
    const dist = calculateDistanceKm(lat, lng, st.lat, st.lng);
    if (dist < bestDist) {
      bestDist = dist;
      best = st;
    }
  }
  return {
    station: best,
    distanceKm: Math.round(bestDist)
  };
}

function cleanXmlText(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts recent Pakistan motorway fog/closure items from Geo News RSS XML without innerHTML.
 */
export function parseGeoNewsMotorwayRss(
  xmlText: string,
  nowMs: number = Date.now()
): LiveNewsMotorwayAlert | null {
  if (!xmlText || typeof xmlText !== 'string') return null;

  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const corridorRegex = /\b(motorway|motorways|nhmp|m-?1|m-?2|m-?3|m-?4|m-?5|m-?9|m-?11|gt road)\b|موٹروے/i;
  const disruptionRegex = /\b(fog|smog|dense fog|closed|closure|shut|shut down|blocked|diversion|visibility|reopen|reopened|restored|open for traffic)\b|دھند|بند/i;
  const reopenedRegex = /\b(reopen|reopened|restored|re-open|open for traffic|cleared)\b|کھول دی/i;
  const closedRegex = /\b(closed|closure|shut|blocked|suspended|halted)\b|بند/i;

  let match: RegExpExecArray | null;
  const matches: LiveNewsMotorwayAlert[] = [];

  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const titleRaw = (block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const linkRaw = (block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '';
    const pubDateRaw = (block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
    const descRaw = (block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '';

    const title = cleanXmlText(titleRaw);
    const desc = cleanXmlText(descRaw);
    const combined = `${title} ${desc}`;
    if (!corridorRegex.test(combined) || !disruptionRegex.test(combined)) continue;

    const pubDateMs = Date.parse(cleanXmlText(pubDateRaw));
    if (Number.isFinite(pubDateMs) && nowMs - pubDateMs > NEWS_MAX_AGE_MS) {
      continue;
    }

    const status: LiveNewsMotorwayAlert['status'] = reopenedRegex.test(combined)
      ? 'reopened'
      : closedRegex.test(combined)
        ? 'closed'
        : 'advisory';

    matches.push({
      title,
      link: cleanXmlText(linkRaw) || NHMP_ADVISORY_URL,
      pubDateMs: Number.isFinite(pubDateMs) ? pubDateMs : nowMs,
      status,
      source: 'Geo News RSS'
    });
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => b.pubDateMs - a.pubDateMs);
  return matches[0];
}

async function fetchLiveMetarMap(): Promise<Record<string, ParsedMetarObservation>> {
  try {
    const cachedRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(METAR_CACHE_KEY) : null;
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { timestamp?: number; stations?: Record<string, ParsedMetarObservation> };
      if (parsed?.timestamp && Date.now() - parsed.timestamp < METAR_CACHE_TTL_MS && parsed.stations) {
        return parsed.stations;
      }
    }
  } catch {
    // ignore storage errors
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const resp = await fetch(METAR_FEED_URL, { cache: 'no-store', signal: controller?.signal });
      if (resp.ok) {
        const text = await resp.text();
        const stations = parseMetarFeed(text);
        if (Object.keys(stations).length > 0 && typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(METAR_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), stations }));
          } catch {
            // ignore
          }
        }
        return stations;
      }
    } finally {
      if (tid) clearTimeout(tid);
    }
  } catch {
    // ignore network failure cleanly
  }
  return {};
}

async function fetchLatestGeoMotorwayAlert(): Promise<LiveNewsMotorwayAlert | null> {
  try {
    const cachedRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(NEWS_RSS_CACHE_KEY) : null;
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { timestamp?: number; alert?: LiveNewsMotorwayAlert | null };
      if (parsed?.timestamp && Date.now() - parsed.timestamp < NEWS_CACHE_TTL_MS) {
        return parsed.alert || null;
      }
    }
  } catch {
    // ignore
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const resp = await fetch(GEO_NEWS_RSS_URL, { cache: 'no-store', signal: controller?.signal });
      if (resp.ok) {
        const xmlText = await resp.text();
        const alert = parseGeoNewsMotorwayRss(xmlText);
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(NEWS_RSS_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), alert }));
          } catch {
            // ignore
          }
        }
        return alert;
      }
    } finally {
      if (tid) clearTimeout(tid);
    }
  } catch {
    // ignore network failure cleanly
  }
  return null;
}

/**
 * Combines live nearest ICAO ground visibility sensor + live Geo News motorway fog headlines
 * into a zero-manual-intervention Pakistan Motorway advisory.
 */
export async function fetchAutomatedMotorwayAdvisory(
  lat: number,
  lng: number
): Promise<AutomatedMotorwayAdvisory> {
  const { station, distanceKm } = findNearestPakistanMetarStation(lat, lng);
  const [metarMap, newsAlert] = await Promise.all([
    fetchLiveMetarMap(),
    fetchLatestGeoMotorwayAlert()
  ]);

  const metar = metarMap[station.icao] || null;
  const visKmLabel = metar?.visibilityKm !== null && metar?.visibilityKm !== undefined ? `${metar.visibilityKm} km` : '';

  let advisoryLevel: AutomatedMotorwayAdvisory['advisoryLevel'] = metar ? 'safe' : 'caution';
  let headlineUr = metar ? `موسم و گراؤنڈ سینسر (${station.nameUr}) دستیاب · روانگی سے قبل 130 چیک کریں` : `گراؤنڈ سینسر ڈیٹا دستیاب نہیں (${station.nameUr}) — روٹ کلیئر نہ سمجھیں، 130 چیک کریں`;
  let headlineEn = metar ? `Ground sensor (${station.nameEn}) active · Verify 130 before motorway entry` : `Ground sensor data unavailable (${station.nameEn}) — do not treat route as clear, confirm NHMP 130`;

  if (newsAlert?.status === 'closed') {
    advisoryLevel = 'alert';
    headlineUr = `خبر/الیرٹ: ${newsAlert.title}`;
    headlineEn = `News Alert: ${newsAlert.title}`;
  } else if (metar?.fogSeverity === 'dense_fog_alert') {
    advisoryLevel = 'alert';
    headlineUr = `شدید دھند گراؤنڈ سینسر (${station.nameUr} · ${station.corridors}): حدِ نگاہ ${visKmLabel} — موٹروے بند ہونے کا قوی امکان (130 کنفرم کریں)`;
    headlineEn = `Dense Fog Sensor (${station.nameEn} · ${station.corridors}): Vis ${visKmLabel} — Motorway closure likely (Check 130)`;
  } else if (metar?.fogSeverity === 'mist_caution') {
    advisoryLevel = 'caution';
    headlineUr = `دھند / کم حدِ نگاہ (${station.nameUr} · ${station.corridors}): ${visKmLabel || 'کم روشنی'} — رفتار کم رکھیں اور 130 چیک کریں`;
    headlineEn = `Mist / Low Visibility (${station.nameEn} · ${station.corridors}): ${visKmLabel || 'Reduced'} — Slow down & verify 130`;
  } else if (newsAlert?.status === 'reopened') {
    advisoryLevel = 'safe';
    headlineUr = `تازہ خبر: ${newsAlert.title} (احتیاط و 130 کنفرم رکھیں)`;
    headlineEn = `Update: ${newsAlert.title} (Confirm 130)`;
  }

  return {
    station,
    distanceKm,
    metar,
    newsAlert,
    advisoryLevel,
    headlineUr,
    headlineEn,
    sourceNoteUr: `لائیو گراؤنڈ سینسر (${station.icao}) و جیو نیوز فیڈ`,
    sourceNoteEn: `Live ground sensor (${station.icao}) & Geo News feed`,
    fetchedAt: Date.now()
  };
}
