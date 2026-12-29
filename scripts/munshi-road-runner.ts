// Munshi Phase 2A road runner.
//
// Scheduled by GitHub Actions (.github/workflows/munshi-road-runner.yml) at
// 02:00 / 06:00 / 14:00 UTC = 07:00 / 11:00 / 19:00 PKT. It reads the
// official NHMP Travel Advisory JSON gateway (the same read-only feed the
// public https://nhmp.gov.pk/travel-advisory page itself loads), maps it
// deterministically (no Gemini) onto the Phase 1 public road schema, and
// writes publicRoadConditions/current through the Firestore REST API using
// a service-account secret. METAR visibility and Geo News headlines are
// context for the audit log / approval draft only — never official status,
// and never written into the public document (its schema has no such field).
//
// Fail-safe rule: if NHMP cannot be read or parsed with confidence, the
// runner tries the free reported fallback (Bing News RSS + Geo News RSS).
// It publishes ONLY when >=2 independent fresh (<=3h) publishers agree on
// the same motorway + named section closure/opening, labelled
// sourceType='reported' / not official / confirm NHMP 130, expiring
// within 3 hours. Single-source, stale, or disagreeing reports publish
// nothing: the previous document goes stale, the job is marked error, an
// audit entry is written, and an Approval Desk draft is created. Open is
// never inferred from absence of news. No Gemini, no bypassing the NHMP
// gateway block. See docs/munshi-road-runner.md.
import { createHash, createSign } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_MUNSHI_JOBS,
  isDuplicateRoadUpdate,
  validatePublicRoadConditions,
  type MunshiApprovalItem,
  type MunshiAuditEntry,
  type MunshiJob,
  type PublicRoadConditions,
  type PublicRoadStatus,
  type ReportedRoadSource
} from '../src/munshi/foundation';

export const ROAD_JOB_ID = 'job_road_conditions';
export const NHMP_SOURCE_NAME = 'NHMP Travel Advisory';
export const NHMP_SOURCE_URL = 'https://nhmp.gov.pk/travel-advisory';
export const DEFAULT_NHMP_API_BASE = 'https://130.nhmp.gov.pk';
/** Freight priority: Samundri/Faisalabad corridors first. */
export const ROAD_PRIORITY = ['M-3', 'M-4', 'M-2', 'M-5', 'M-1', 'N-5'] as const;
export const MAX_FEED_PAGES = 4;
export const FEED_PAGE_LIMIT = 50;

const STATUS_RANK: Record<PublicRoadStatus, number> = {
  closed: 5,
  heavy_vehicles_restricted: 4,
  partially_open: 3,
  unknown: 2,
  open: 1
};

export interface NhmpAdvisory {
  id?: number | string;
  title?: string;
  category?: string;
  advisory_type?: string;
  severity?: string;
  route_name?: string;
  carriageway?: string;
  start_km?: number | null;
  end_km?: number | null;
  start_landmark?: string | null;
  end_landmark?: string | null;
  closure_type?: string | null;
  closed_vehicles?: string[];
  road_status?: string;
  visibility_meters?: number | null;
  speed_limit_kmh?: number | null;
  message?: string;
  published_at?: string;
  updated_at?: string;
  expires_at?: string | null;
  resolved_at?: string | null;
  carriageway_closed?: boolean;
  reason_label?: string | null;
  alternate_route?: string | null;
  [key: string]: unknown;
}

export interface RoadRunnerContext {
  metarFogRisk: string;
  geoNews: string;
}

export type RoadDecision =
  | { kind: 'publish'; value: PublicRoadConditions; headline: string; advisoryCount: number; sourceCount?: number }
  | { kind: 'uncertain'; reasons: string[]; headline: string };

function clean(value: unknown, max = 600): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function parseIso(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

/** Map one NHMP advisory to the Phase 1 public status, or null if unreadable. */
export function mapAdvisoryStatus(advisory: NhmpAdvisory): PublicRoadStatus | null {
  const roadStatus = clean(advisory.road_status).toLowerCase();
  const closureType = clean(advisory.closure_type).toLowerCase();
  const closedVehicles = (advisory.closed_vehicles || []).map((v) => clean(v).toLowerCase());
  if (roadStatus === 'closed' || closureType === 'full' || advisory.carriageway_closed === true) {
    return 'closed';
  }
  if (roadStatus === 'partial') {
    return closedVehicles.includes('htv') ? 'heavy_vehicles_restricted' : 'partially_open';
  }
  if (roadStatus === 'open') return 'open';
  return null;
}

function directionText(carriageway: unknown): string {
  const c = clean(carriageway).toLowerCase();
  if (c === 'both') return 'Both directions';
  if (c === 'northbound') return 'Northbound';
  if (c === 'southbound') return 'Southbound';
  return c ? c : 'Both directions';
}

function sectionText(advisory: NhmpAdvisory): string {
  const start = clean(advisory.start_landmark);
  const end = clean(advisory.end_landmark);
  const km =
    advisory.start_km != null && advisory.end_km != null
      ? ` (KM ${advisory.start_km} to ${advisory.end_km})`
      : advisory.start_km != null
        ? ` (KM ${advisory.start_km})`
        : '';
  const places = start && end && start !== end ? `${start} to ${end}` : start || end;
  return clean(`${places || clean(advisory.title) || 'Section not named by NHMP'}${km}`);
}

function heavyRestrictionText(advisory: NhmpAdvisory, status: PublicRoadStatus): string {
  const closed = (advisory.closed_vehicles || []).map((v) => clean(v).toUpperCase()).filter(Boolean);
  if (status === 'closed') return 'Closed to all traffic, including heavy vehicles.';
  if (closed.length > 0) return `Closed for: ${closed.join(', ')}${closed.includes('HTV') ? ' (heavy vehicles)' : ''}.`;
  if (status === 'partially_open') return 'Partial closure — heavy vehicles may face delay; follow NHMP instructions.';
  return 'No heavy-vehicle restriction reported by NHMP.';
}

function freightImpactText(status: PublicRoadStatus, advisory: NhmpAdvisory | null): string {
  const visibility = advisory?.visibility_meters != null ? ` Visibility about ${advisory.visibility_meters} m.` : '';
  const speed = advisory?.speed_limit_kmh ? ` NHMP speed limit ${advisory.speed_limit_kmh} km/h.` : '';
  const alternate = clean(advisory?.alternate_route);
  switch (status) {
    case 'closed':
      return clean(`Loaded trucks cannot pass this section; hold departure or use the NHMP alternate route.${alternate ? ` Alternate: ${alternate}.` : ''}${visibility}`);
    case 'heavy_vehicles_restricted':
      return clean(`Heavy vehicles are restricted on this section; plan departure around the restriction.${visibility}${speed}`);
    case 'partially_open':
      return clean(`Partial closure — expect slow movement and departure delay for loaded trucks.${visibility}${speed}`);
    case 'open':
      return clean(`Road open per NHMP; drive carefully in reported conditions.${visibility}${speed}`);
    default:
      return 'Status not confirmed — check NHMP or call 130 before dispatch.';
  }
}

/**
 * Deterministic NHMP feed -> public road document decision.
 * Pure: no network, no clock except the injected `now`.
 */
export function decideRoadUpdate(
  payloads: unknown[],
  now: Date,
  jobRunId: string
): RoadDecision {
  const reasons: string[] = [];
  const advisories: NhmpAdvisory[] = [];
  let feedComplete = true;

  for (const payload of payloads) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { kind: 'uncertain', reasons: ['NHMP feed returned a non-object payload.'], headline: 'NHMP feed unreadable' };
    }
    const record = payload as Record<string, unknown>;
    if (record.status !== 'success' || !Array.isArray(record.data)) {
      return { kind: 'uncertain', reasons: ['NHMP feed payload is missing status=success / data[].'], headline: 'NHMP feed unreadable' };
    }
    advisories.push(...(record.data as NhmpAdvisory[]));
    const pagination = record.pagination as Record<string, unknown> | undefined;
    if (pagination?.next_cursor) feedComplete = false;
    else feedComplete = true;
  }
  if (payloads.length === 0) {
    return { kind: 'uncertain', reasons: ['NHMP feed returned no pages.'], headline: 'NHMP feed unreadable' };
  }

  const nowMs = now.getTime();
  const active = advisories.filter((a) => {
    const road = clean(a.route_name).toUpperCase();
    if (!(ROAD_PRIORITY as readonly string[]).includes(road)) return false;
    if (a.resolved_at) return false;
    if (clean(a.category).toLowerCase() === 'resolved') return false;
    const expires = parseIso(a.expires_at);
    if (!Number.isNaN(expires) && expires <= nowMs) return false;
    return true;
  });

  // Malformed or conflicting priority advisories make the headline unsafe.
  const byStretch = new Map<string, PublicRoadStatus>();
  const mapped: Array<{ advisory: NhmpAdvisory; road: string; status: PublicRoadStatus }> = [];
  for (const advisory of active) {
    const road = clean(advisory.route_name).toUpperCase();
    const status = mapAdvisoryStatus(advisory);
    if (!status) {
      reasons.push(`${road} advisory ${advisory.id ?? '?'} has unreadable road_status "${clean(advisory.road_status) || '(empty)'}".`);
      continue;
    }
    if (Number.isNaN(parseIso(advisory.published_at))) {
      reasons.push(`${road} advisory ${advisory.id ?? '?'} has no valid published_at time.`);
      continue;
    }
    if (advisory.expires_at != null && Number.isNaN(parseIso(advisory.expires_at))) {
      reasons.push(`${road} advisory ${advisory.id ?? '?'} has an unreadable expires_at time.`);
      continue;
    }
    const stretchKey = [road, advisory.start_km ?? '', advisory.end_km ?? '', clean(advisory.carriageway).toLowerCase()].join('|');
    const previousStatus = byStretch.get(stretchKey);
    if (previousStatus && previousStatus !== status) {
      reasons.push(`${road} has conflicting statuses (${previousStatus} vs ${status}) for the same stretch.`);
      continue;
    }
    byStretch.set(stretchKey, status);
    mapped.push({ advisory, road, status });
  }
  if (reasons.length > 0) {
    return { kind: 'uncertain', reasons, headline: 'NHMP data needs owner review' };
  }
  if (!feedComplete) {
    return {
      kind: 'uncertain',
      reasons: [`NHMP feed still had more pages after ${MAX_FEED_PAGES} pages; a priority-road advisory could be missed, so no status was guessed.`],
      headline: 'NHMP feed incomplete'
    };
  }

  const lastVerifiedAt = now.toISOString();
  if (mapped.length === 0) {
    const value: PublicRoadConditions = {
      road: 'M-3 / M-4',
      section: 'No active NHMP advisory listed for M-3, M-4, M-2, M-5, M-1 or N-5',
      direction: 'Both directions',
      status: 'open',
      reason: 'No active closure, restriction or fog advisory in the official NHMP feed at last check.',
      heavyVehicleRestriction: 'No heavy-vehicle restriction reported by NHMP.',
      freightImpact: 'Roads open per NHMP at last check; still confirm before dispatch in fog season or call 130.',
      sourceName: NHMP_SOURCE_NAME,
      sourceUrl: NHMP_SOURCE_URL,
      officialAt: lastVerifiedAt,
      lastVerifiedAt,
      expiresAt: new Date(nowMs + 6 * 60 * 60 * 1000).toISOString(),
      jobRunId,
      sourceType: 'official',
      headline: 'Official NHMP: no active advisory on M-3, M-4, M-2, M-5, M-1 or N-5 at last check — confirm NHMP 130 before dispatch'
    };
    return { kind: 'publish', value, headline: 'No active NHMP advisory on priority roads', advisoryCount: 0 };
  }

  mapped.sort((a, b) => {
    const roadDiff = ROAD_PRIORITY.indexOf(a.road as (typeof ROAD_PRIORITY)[number]) - ROAD_PRIORITY.indexOf(b.road as (typeof ROAD_PRIORITY)[number]);
    if (roadDiff !== 0) return roadDiff;
    const statusDiff = STATUS_RANK[b.status] - STATUS_RANK[a.status];
    if (statusDiff !== 0) return statusDiff;
    return parseIso(b.advisory.published_at) - parseIso(a.advisory.published_at);
  });
  const top = mapped[0];
  const advisory = top.advisory;
  const advisoryExpiry = parseIso(advisory.expires_at);
  const expiresMs = Math.min(
    Number.isNaN(advisoryExpiry) ? nowMs + 6 * 60 * 60 * 1000 : advisoryExpiry,
    nowMs + 8 * 60 * 60 * 1000
  );
  const visibility = advisory.visibility_meters != null ? ` Visibility about ${advisory.visibility_meters} m.` : '';
  const others = mapped.length > 1 ? ` ${mapped.length - 1} more active NHMP advisory/advisories on priority roads — see NHMP for full list.` : '';
  const section = sectionText(advisory);
  const value: PublicRoadConditions = {
    road: top.road,
    section,
    direction: directionText(advisory.carriageway),
    status: top.status,
    reason: clean(`${clean(advisory.reason_label) || clean(advisory.category) || 'NHMP advisory'}.${visibility} ${clean(advisory.message, 350)}`),
    heavyVehicleRestriction: heavyRestrictionText(advisory, top.status),
    freightImpact: clean(`${freightImpactText(top.status, advisory)}${others}`),
    sourceName: NHMP_SOURCE_NAME,
    sourceUrl: NHMP_SOURCE_URL,
    officialAt: new Date(parseIso(advisory.published_at)).toISOString(),
    lastVerifiedAt,
    expiresAt: new Date(Math.max(expiresMs, nowMs + 15 * 60 * 1000)).toISOString(),
    jobRunId,
    sourceType: 'official',
    headline: `Official NHMP: ${top.road} ${top.status.replace(/_/g, ' ')} — ${section}`
  };
  return {
    kind: 'publish',
    value,
    headline: `${top.road} ${top.status.replace(/_/g, ' ')} — ${value.section}`,
    advisoryCount: mapped.length
  };
}

/** METAR text -> one-line fog-risk context (never official status). */
export function summariseMetarContext(text: string): string {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const readings: string[] = [];
  for (const line of lines) {
    const icao = line.split(/\s+/)[0]?.toUpperCase();
    if (!icao || !/^[A-Z]{4}$/.test(icao)) continue;
    const visToken = line.split(/\s+/).find((t) => /^\d{4}$/.test(t));
    if (visToken) readings.push(`${icao} visibility ${visToken === '9999' ? '10 km+' : `${Number(visToken)} m`}`);
  }
  return readings.length
    ? `METAR fog-risk context only (not official closure): ${readings.join('; ')}.`
    : 'METAR fog-risk context unavailable.';
}

/** Geo RSS -> one-line news context (never official status). */
export function summariseGeoContext(xml: string): string {
  const titles = [...String(xml || '').matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g)]
    .map((m) => clean(m[1].replace(/<[^>]+>/g, ' '), 160))
    .filter((t) => /motorway|fog|nhmp|traffic/i.test(t))
    .slice(0, 3);
  return titles.length
    ? `Geo News context only (not official closure): ${titles.join(' | ')}`
    : 'Geo News context: no motorway/fog headline found.';
}

export interface FetchResult {
  ok: boolean;
  status: number;
  text: string;
  contentType: string;
}

export type FetchFn = (url: string, init?: Record<string, unknown>) => Promise<FetchResult>;

export const defaultFetch: FetchFn = async (url, init) => {
  const res = await fetch(url, init as RequestInit);
  return { ok: res.ok, status: res.status, text: await res.text(), contentType: res.headers.get('content-type') || '' };
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<unknown>;
}

/** Retry network errors, 429 and 5xx with backoff. Other 4xx fail fast. */
export async function fetchWithRetry(
  fetchFn: FetchFn,
  url: string,
  init: Record<string, unknown> = {},
  options: RetryOptions = {}
): Promise<FetchResult> {
  const attempts = options.attempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const sleepFn = options.sleepFn ?? sleep;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const result = await fetchFn(url, init);
      const retryable = result.status === 429 || result.status >= 500;
      if (!retryable || attempt === attempts) return result;
    } catch (err) {
      lastError = err;
      if (attempt === attempts) throw err;
    }
    await sleepFn(baseDelayMs * 2 ** (attempt - 1));
  }
  throw lastError instanceof Error ? lastError : new Error('Fetch failed.');
}

/** Fetch the NHMP advisory feed pages (cursor pagination, capped). */
export async function fetchNhmpFeed(
  fetchFn: FetchFn,
  apiBase: string,
  retry: RetryOptions = {}
): Promise<unknown[]> {
  const base = apiBase.replace(/\/+$/, '');
  const payloads: unknown[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_FEED_PAGES; page++) {
    const params = new URLSearchParams({ limit: String(FEED_PAGE_LIMIT) });
    if (cursor) params.set('cursor', cursor);
    const result = await fetchWithRetry(
      fetchFn,
      `${base}/api/v1/advisories?${params.toString()}`,
      { headers: { Accept: 'application/json', 'User-Agent': 'WarraichGoods-MunshiRoadRunner/1.0 (+https://warraichgoods.eu.cc)' } },
      retry
    );
    if (!result.ok) {
      throw new Error(`NHMP gateway returned HTTP ${result.status}.`);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(result.text);
    } catch {
      // The gateway sometimes answers non-browser clients with an HTML
      // "Access Denied" page. That is a source failure, never data.
      throw new Error('NHMP gateway returned non-JSON (possible access block); no status was guessed.');
    }
    payloads.push(payload);
    const pagination = (payload as Record<string, unknown>)?.pagination as Record<string, unknown> | undefined;
    cursor = typeof pagination?.next_cursor === 'string' && pagination.next_cursor ? pagination.next_cursor : null;
    if (!cursor) break;
  }
  return payloads;
}

export async function fetchContext(fetchFn: FetchFn): Promise<RoadRunnerContext> {
  let metarFogRisk = 'METAR fog-risk context unavailable.';
  let geoNews = 'Geo News context unavailable.';
  try {
    const metar = await fetchFn('https://metar.vatsim.net/metar.php?id=OPFA,OPLA,OPMT', {});
    if (metar.ok) metarFogRisk = summariseMetarContext(metar.text);
  } catch { /* context only */ }
  try {
    const geo = await fetchFn('https://www.geo.tv/rss/1/1', {});
    if (geo.ok) geoNews = summariseGeoContext(geo.text);
  } catch { /* context only */ }
  return { metarFogRisk, geoNews };
}


// ---------------------------------------------------------------------------
// Reported fallback (free news RSS) — only when NHMP direct fails/uncertain
// ---------------------------------------------------------------------------

export const REPORTED_FRESH_MS = 3 * 60 * 60 * 1000;
export const GEO_NEWS_RSS_URL = 'https://www.geo.tv/rss/1/1';
export const BING_NEWS_QUERIES = [
  'NHMP M-3 motorway closed fog',
  'NHMP M-4 motorway closed fog',
  'NHMP motorway closed fog Pakistan',
  'NHMP motorway reopened fog Pakistan'
] as const;

export function bingNewsRssUrl(query: string): string {
  return `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
}

export interface NewsItem {
  publisher: string;
  url: string;
  title: string;
  description: string;
  publishedAt: number; // epoch ms, NaN if unreadable
  nhmpAttributed: boolean;
}

export interface RoadClaim {
  road: string;
  sectionKey: string;
  sectionDisplay: string;
  status: 'closed' | 'open';
  publisher: string;
  url: string;
  title: string;
  publishedAt: number;
  nhmpAttributed: boolean;
}

function cleanXmlText(raw: string): string {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function xmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return match ? cleanXmlText(match[1]) : '';
}

/** Bing wraps the publisher URL in an apiclick redirect; unwrap it. */
export function unwrapBingUrl(link: string): string {
  try {
    const parsed = new URL(link);
    const target = parsed.searchParams.get('url');
    if (target && /^https:\/\//i.test(target)) return target;
    if (parsed.hostname.endsWith('bing.com')) {
      parsed.protocol = 'https:';
      return parsed.toString();
    }
    return /^https:\/\//i.test(link) ? link : '';
  } catch {
    return '';
  }
}

/** Parse Bing News RSS (publisher in <News:Source>) or Geo News RSS. */
export function parseNewsRss(xml: string, kind: 'bing' | 'geo'): NewsItem[] {
  const items: NewsItem[] = [];
  for (const match of String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const title = xmlTag(block, 'title');
    const description = xmlTag(block, 'description');
    const rawLink = xmlTag(block, 'link');
    const url = kind === 'bing' ? unwrapBingUrl(rawLink) : (/^https:\/\//i.test(rawLink) ? rawLink : '');
    const publisher = kind === 'geo' ? 'Geo News' : xmlTag(block, 'News:Source');
    if (!title || !url || !publisher) continue;
    items.push({
      publisher: clean(publisher, 120),
      url,
      title: clean(title, 300),
      description: clean(description, 600),
      publishedAt: Date.parse(xmlTag(block, 'pubDate')),
      nhmpAttributed: /\bNHMP\b|National Highways (?:and|&) Motorway Police|Motorway Police/i.test(`${title} ${description}`)
    });
  }
  return items;
}

const PLACE = "[A-Z][A-Za-z']+(?:\\s+(?:[A-Z][A-Za-z']+|Interchange|Toll Plaza)){0,3}";
const GENERIC_PLACES = new Set(['motorway', 'motorways', 'traffic', 'fog', 'pakistan', 'nhmp', 'section', 'the']);

function normalisePlace(place: string): string {
  return place.toLowerCase().replace(/\b(interchange|toll plaza)\b/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractSection(segment: string): { key: string; display: string } | null {
  if (/\b(entire|whole|completely)\b/i.test(segment)) {
    return { key: 'entire', display: 'Entire motorway (as reported)' };
  }
  const patterns = [
    new RegExp(`\\b(?:from|between)\\s+(${PLACE})\\s+(?:to|and|-|–|—)\\s+(${PLACE})`),
    new RegExp(`\\b(${PLACE})\\s*(?:-|–|—)\\s*(${PLACE})\\s+(?:section|stretch)\\b`, 'i'),
    new RegExp(`\\b(${PLACE})\\s+to\\s+(${PLACE})\\s+(?:section|stretch)\\b`, 'i')
  ];
  for (const pattern of patterns) {
    const m = segment.match(pattern);
    if (!m) continue;
    const a = normalisePlace(m[1]);
    const b = normalisePlace(m[2]);
    if (!a || !b || a === b || GENERIC_PLACES.has(a) || GENERIC_PLACES.has(b)) continue;
    const [first, second] = [a, b].sort();
    return { key: `${first}|${second}`, display: `${clean(m[1], 80)} to ${clean(m[2], 80)} (as reported)` };
  }
  return null;
}

const CLOSED_RE = /\b(closed|closure|shut|blocked|suspended|halted|sealed)\b/i;
const OPEN_RE = /\b(reopened|re-opened|opened|restored|open for traffic|cleared for traffic|is open|remains open|now open)\b/i;
const ALL_OTHER_OPEN_RE = /\b(all other|remaining|other) motorways?\b[^.]{0,40}\b(open|opened|reopened)\b/i;

function statusInWindow(window: string): 'closed' | 'open' | null {
  const text = window.replace(ALL_OTHER_OPEN_RE, ' ');
  const closed = CLOSED_RE.test(text) && !/\b(not|no|never)\s+(?:\w+\s+){0,2}(closed|closure|shut|blocked)\b/i.test(text);
  const open = OPEN_RE.test(text) && !/\b(not|no|never)\s+(?:\w+\s+){0,2}(open|reopened|opened)\b/i.test(text);
  if (closed === open) return null; // both or neither: ambiguous, never guess
  return closed ? 'closed' : 'open';
}

/**
 * Extract explicit road+section+status claims from one news item.
 * A claim needs a priority road code, an unambiguous closed/open verb in
 * the same clause window, and a named section (or explicit "entire").
 * "All other motorways open" is returned separately and never becomes a
 * claim for a specific road by itself.
 */
export function extractRoadClaims(item: NewsItem): { claims: RoadClaim[]; allOtherOpen: boolean } {
  const text = `${item.title}. ${item.description}`;
  const allOtherOpen = ALL_OTHER_OPEN_RE.test(text);
  const claims: RoadClaim[] = [];
  for (const clause of text.split(/[.;\n]/)) {
    const roads = [...clause.matchAll(/\b([MN])-?\s?(\d{1,2})\b/gi)]
      .map((m) => ({ road: `${m[1].toUpperCase()}-${m[2]}`, index: m.index ?? 0, end: (m.index ?? 0) + m[0].length }))
      .filter((r) => (ROAD_PRIORITY as readonly string[]).includes(r.road));
    roads.forEach((entry, i) => {
      const nextStart = i + 1 < roads.length ? roads[i + 1].index : clause.length;
      const prevEnd = i > 0 ? roads[i - 1].end : 0;
      // Status verb may precede the road ("NHMP closed M-3 from ...") or
      // follow it ("M-3 closed from ..."); section follows the road code.
      const window = clause.slice(Math.max(prevEnd, entry.index - 90), nextStart);
      const status = statusInWindow(window);
      if (!status) return;
      const section = extractSection(clause.slice(entry.end, nextStart));
      if (!section) return;
      claims.push({
        road: entry.road,
        sectionKey: section.key,
        sectionDisplay: section.display,
        status,
        publisher: item.publisher,
        url: item.url,
        title: item.title,
        publishedAt: item.publishedAt,
        nhmpAttributed: item.nhmpAttributed
      });
    });
  }
  return { claims, allOtherOpen };
}

function publisherKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Corroboration decision for the reported fallback. Pure.
 * Publishes only if >=2 distinct publishers, each fresh (<=3h old, not
 * future-dated), agree on the same road + section + status, with no fresh
 * opposing claim for that road + section. NHMP-attributed corroboration
 * is preferred when several groups qualify.
 */
export function decideReportedFallback(items: NewsItem[], now: Date, jobRunId: string): RoadDecision {
  const nowMs = now.getTime();
  const reasons: string[] = [];
  const fresh = items.filter((item) => {
    if (Number.isNaN(item.publishedAt)) return false;
    const age = nowMs - item.publishedAt;
    return age <= REPORTED_FRESH_MS && age >= -15 * 60 * 1000;
  });
  const staleCount = items.length - fresh.length;
  if (staleCount > 0) reasons.push(`${staleCount} news item(s) ignored as stale (>3h), future-dated, or undated.`);

  const claims: RoadClaim[] = [];
  const allOtherPublishers = new Set<string>();
  for (const item of fresh) {
    const extracted = extractRoadClaims(item);
    claims.push(...extracted.claims);
    if (extracted.allOtherOpen) allOtherPublishers.add(publisherKey(item.publisher));
  }
  if (claims.length === 0) {
    reasons.push('No fresh report named a priority motorway (M-3/M-4/M-2/M-5/M-1/N-5) with a named section and a clear closed/open status.');
    return { kind: 'uncertain', reasons, headline: 'Reported fallback: no corroborated road report' };
  }

  const byRoadSection = new Map<string, RoadClaim[]>();
  for (const claim of claims) {
    const key = `${claim.road}|${claim.sectionKey}`;
    byRoadSection.set(key, [...(byRoadSection.get(key) || []), claim]);
  }

  interface Candidate { claims: RoadClaim[]; publishers: Map<string, RoadClaim> }
  const candidates: Candidate[] = [];
  for (const [key, group] of byRoadSection) {
    const statuses = new Set(group.map((c) => c.status));
    if (statuses.size > 1) {
      reasons.push(`Fresh reports disagree on ${key.split('|')[0]} (${group[0].sectionDisplay}): both closed and open reported — not publishing either.`);
      continue;
    }
    const publishers = new Map<string, RoadClaim>();
    for (const claim of group) {
      const pk = publisherKey(claim.publisher);
      const existing = publishers.get(pk);
      if (!existing || claim.publishedAt > existing.publishedAt) publishers.set(pk, claim);
    }
    if (publishers.size >= 2) candidates.push({ claims: group, publishers });
    else reasons.push(`Single-source only: ${group[0].road} ${group[0].status} (${group[0].sectionDisplay}) reported by ${group[0].publisher} alone — needs a second independent publisher.`);
  }
  if (candidates.length === 0) {
    return { kind: 'uncertain', reasons, headline: 'Reported fallback: no corroborated road report' };
  }

  candidates.sort((a, b) => {
    const aClaims = [...a.publishers.values()];
    const bClaims = [...b.publishers.values()];
    const attributed = Number(bClaims.every((c) => c.nhmpAttributed)) - Number(aClaims.every((c) => c.nhmpAttributed));
    if (attributed !== 0) return attributed;
    const roadDiff = ROAD_PRIORITY.indexOf(aClaims[0].road as (typeof ROAD_PRIORITY)[number])
      - ROAD_PRIORITY.indexOf(bClaims[0].road as (typeof ROAD_PRIORITY)[number]);
    if (roadDiff !== 0) return roadDiff;
    const statusDiff = Number(bClaims[0].status === 'closed') - Number(aClaims[0].status === 'closed');
    if (statusDiff !== 0) return statusDiff;
    return Math.max(...bClaims.map((c) => c.publishedAt)) - Math.max(...aClaims.map((c) => c.publishedAt));
  });

  const chosen = [...candidates[0].publishers.values()]
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, 5);
  const top = chosen[0];
  const oldest = Math.min(...chosen.map((c) => c.publishedAt));
  const expiresMs = oldest + REPORTED_FRESH_MS;
  if (expiresMs <= nowMs) {
    reasons.push('Corroborating reports are already past the 3-hour reported expiry.');
    return { kind: 'uncertain', reasons, headline: 'Reported fallback: corroboration already stale' };
  }
  const names = chosen.map((c) => c.publisher);
  const times = chosen.map((c) => `${c.publisher} ${new Date(c.publishedAt).toISOString()}`).join('; ');
  const attributedNote = chosen.every((c) => c.nhmpAttributed)
    ? 'Both/all reports attribute the update to NHMP.'
    : chosen.some((c) => c.nhmpAttributed)
      ? 'At least one report attributes the update to NHMP.'
      : 'Reports do not all attribute the update to NHMP.';
  const allOtherNote = top.status === 'closed' && allOtherPublishers.size >= 2
    ? ' Corroborating reports also explicitly said all other motorways were open at report time.'
    : '';
  const headline = `Reported (not official): ${top.road} ${top.status}, ${top.sectionDisplay} — confirm NHMP 130 before dispatch`;
  const reportedSources: ReportedRoadSource[] = chosen.map((c) => ({
    name: c.publisher,
    url: c.url,
    publishedAt: new Date(c.publishedAt).toISOString()
  }));
  const value: PublicRoadConditions = {
    road: top.road,
    section: top.sectionDisplay,
    direction: 'Direction not named in reports',
    status: top.status,
    reason: clean(`Reported by ${names.join(' and ')} (${times}). ${attributedNote} NHMP direct feed was unavailable, so this is reported news, not official NHMP status.${allOtherNote} Confirm NHMP 130 before dispatch.`),
    heavyVehicleRestriction: top.status === 'closed'
      ? 'Reported closed to all traffic, including heavy vehicles — not official; confirm NHMP 130.'
      : 'No heavy-vehicle restriction in the corroborating reports — not official; confirm NHMP 130.',
    freightImpact: top.status === 'closed'
      ? 'Reported closure: loaded trucks should hold departure for this section until NHMP 130 confirms.'
      : 'Reported reopening: confirm NHMP 130 before dispatching loaded trucks on this section.',
    sourceName: clean(`Reported: ${names.join(' + ')} (not official NHMP)`, 300),
    sourceUrl: top.url,
    // For reported updates officialAt carries the latest report time.
    officialAt: new Date(top.publishedAt).toISOString(),
    lastVerifiedAt: now.toISOString(),
    expiresAt: new Date(expiresMs).toISOString(),
    jobRunId,
    sourceType: 'reported',
    headline,
    reportedSources
  };
  return { kind: 'publish', value, headline, advisoryCount: 0, sourceCount: chosen.length };
}

/** Fetch Bing News RSS queries + Geo News RSS and decide corroboration. */
export async function fetchReportedFallback(
  fetchFn: FetchFn,
  now: Date,
  jobRunId: string
): Promise<RoadDecision> {
  const items: NewsItem[] = [];
  const fetchErrors: string[] = [];
  const seen = new Set<string>();
  const addItems = (parsed: NewsItem[]) => {
    for (const item of parsed) {
      const key = `${publisherKey(item.publisher)}|${item.url}|${item.title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  };
  const headers = { Accept: 'application/rss+xml, application/xml', 'User-Agent': 'WarraichGoods-MunshiRoadRunner/1.0 (+https://warraichgoods.eu.cc)' };
  for (const query of BING_NEWS_QUERIES) {
    try {
      const result = await fetchFn(bingNewsRssUrl(query), { headers });
      if (result.ok) addItems(parseNewsRss(result.text, 'bing'));
      else fetchErrors.push(`Bing News RSS "${query}" returned HTTP ${result.status}.`);
    } catch {
      fetchErrors.push(`Bing News RSS "${query}" could not be fetched.`);
    }
  }
  try {
    const geo = await fetchFn(GEO_NEWS_RSS_URL, { headers });
    if (geo.ok) addItems(parseNewsRss(geo.text, 'geo'));
    else fetchErrors.push(`Geo News RSS returned HTTP ${geo.status}.`);
  } catch {
    fetchErrors.push('Geo News RSS could not be fetched.');
  }
  const decision = decideReportedFallback(items, now, jobRunId);
  if (decision.kind === 'uncertain' && fetchErrors.length > 0) {
    return { ...decision, reasons: [...decision.reasons, ...fetchErrors] };
  }
  return decision;
}

// ---------------------------------------------------------------------------
// Firestore REST (service account, no extra dependency)
// ---------------------------------------------------------------------------

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function getFirestoreAccessToken(
  account: ServiceAccount,
  fetchFn: FetchFn,
  now: Date = new Date()
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp: iat + 3600
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = base64Url(signer.sign(account.private_key));
  const result = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`
    }).toString()
  });
  if (!result.ok) throw new Error(`Firestore token exchange failed with HTTP ${result.status}.`);
  const parsed = JSON.parse(result.text) as { access_token?: string };
  if (!parsed.access_token) throw new Error('Firestore token exchange returned no access token.');
  return parsed.access_token;
}

type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { nullValue: null }
  | { arrayValue: { values: FirestoreValue[] } }
  | { mapValue: { fields: Record<string, FirestoreValue> } };

export function encodeFirestoreFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const encode = (value: unknown): FirestoreValue => {
    if (value === null || value === undefined) return { nullValue: null };
    if (typeof value === 'boolean') return { booleanValue: value };
    if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
    if (typeof value === 'object') return { mapValue: { fields: encodeFirestoreFields(value as Record<string, unknown>) } };
    return { stringValue: String(value) };
  };
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) fields[key] = encode(value);
  }
  return fields;
}

export function decodeFirestoreFields(fields: Record<string, FirestoreValue> | undefined): Record<string, unknown> {
  const decode = (value: FirestoreValue): unknown => {
    if ('stringValue' in value) return value.stringValue;
    if ('booleanValue' in value) return value.booleanValue;
    if ('integerValue' in value) return Number(value.integerValue);
    if ('doubleValue' in value) return value.doubleValue;
    if ('nullValue' in value) return null;
    if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
    if ('mapValue' in value) return decodeFirestoreFields(value.mapValue.fields);
    return null;
  };
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields || {})) out[key] = decode(value);
  return out;
}

export interface FirestoreClient {
  getDoc(path: string): Promise<Record<string, unknown> | null>;
  patchDoc(path: string, data: Record<string, unknown>): Promise<void>;
}

export function createFirestoreClient(projectId: string, accessToken: string, fetchFn: FetchFn): FirestoreClient {
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
  return {
    async getDoc(path) {
      const result = await fetchFn(`${base}/${path}`, { headers });
      if (result.status === 404) return null;
      if (!result.ok) throw new Error(`Firestore read ${path} failed with HTTP ${result.status}.`);
      const parsed = JSON.parse(result.text) as { fields?: Record<string, FirestoreValue> };
      return decodeFirestoreFields(parsed.fields);
    },
    async patchDoc(path, data) {
      const params = new URLSearchParams();
      for (const key of Object.keys(data)) params.append('updateMask.fieldPaths', key);
      const result = await fetchFn(`${base}/${path}?${params.toString()}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ fields: encodeFirestoreFields(data) })
      });
      if (!result.ok) throw new Error(`Firestore write ${path} failed with HTTP ${result.status}.`);
    }
  };
}

// ---------------------------------------------------------------------------
// Run orchestration
// ---------------------------------------------------------------------------

export interface RoadRunOutcome {
  outcome: 'published' | 'no_change' | 'uncertain_draft' | 'source_failure_draft' | 'paused' | 'dry_run';
  headline: string;
  detail: string;
  jobRunId: string;
}

function shortHash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 10);
}

export function buildApprovalDraft(
  reasons: string[],
  context: RoadRunnerContext,
  now: Date,
  jobRunId: string
): MunshiApprovalItem {
  const day = now.toISOString().slice(0, 10).replace(/-/g, '');
  const iso = now.toISOString();
  return {
    // Deterministic per day + reason: repeat failures refresh one draft
    // instead of spamming the Approval Desk three times a day.
    id: `approval_road_${day}_${shortHash(reasons.join('|'))}`,
    kind: 'alert',
    title: 'Road runner needs review — public road status not updated',
    body: [
      `Run ${jobRunId} at ${iso} (PKT schedule 07:00/11:00/19:00).`,
      'The public road document was left unchanged (it will show stale) because:',
      ...reasons.map((r) => `- ${r}`),
      context.metarFogRisk,
      context.geoNews,
      `Official source: ${NHMP_SOURCE_URL} — call 130 for current conditions.`,
      'Approve = you have checked NHMP yourself. This draft never publishes anything by itself.'
    ].join('\n').slice(0, 8000),
    sourceJobId: ROAD_JOB_ID,
    status: 'pending',
    createdAt: iso,
    updatedAt: iso
  };
}

export function buildAuditEntry(outcome: RoadRunOutcome, context: RoadRunnerContext, now: Date): MunshiAuditEntry {
  const iso = now.toISOString();
  return {
    id: `audit_road_${outcome.jobRunId}`,
    actor: 'munshi',
    action: 'road_runner_run',
    relatedId: ROAD_JOB_ID,
    result: outcome.outcome === 'published' || outcome.outcome === 'no_change' ? 'ok' : outcome.outcome === 'paused' ? 'info' : 'error',
    detail: `${outcome.headline}. ${outcome.detail} ${context.metarFogRisk} ${context.geoNews}`.slice(0, 500),
    createdAt: iso,
    updatedAt: iso
  };
}

export interface RoadRunnerDeps {
  fetchFn?: FetchFn;
  firestore: FirestoreClient | null; // null = dry run (no writes)
  now?: Date;
  apiBase?: string;
  retry?: RetryOptions;
  jobRunId?: string;
}

export async function runRoadJob(deps: RoadRunnerDeps): Promise<RoadRunOutcome> {
  const fetchFn = deps.fetchFn ?? defaultFetch;
  const now = deps.now ?? new Date();
  const jobRunId = deps.jobRunId ?? `road_${now.toISOString().replace(/[^0-9]/g, '').slice(0, 14)}`;
  const context = await fetchContext(fetchFn);
  const baseJob = DEFAULT_MUNSHI_JOBS.find((j) => j.id === ROAD_JOB_ID) as MunshiJob;

  const finish = async (outcome: RoadRunOutcome, jobPatch: Partial<MunshiJob>, draft?: MunshiApprovalItem) => {
    if (deps.firestore) {
      const existingJob = await deps.firestore.getDoc(`creatorMunshi/jobs/items/${ROAD_JOB_ID}`).catch(() => null);
      const job: MunshiJob = {
        ...baseJob,
        ...(existingJob as Partial<MunshiJob> | null),
        ...jobPatch,
        id: ROAD_JOB_ID,
        runnerReady: true,
        lastRunAt: now.toISOString(),
        lastResult: `${outcome.headline} — ${outcome.detail}`.slice(0, 500),
        updatedAt: now.toISOString()
      };
      await deps.firestore.patchDoc(`creatorMunshi/jobs/items/${ROAD_JOB_ID}`, job as unknown as Record<string, unknown>);
      const audit = buildAuditEntry(outcome, context, now);
      await deps.firestore.patchDoc(`creatorMunshi/audit/items/${audit.id}`, audit as unknown as Record<string, unknown>);
      if (draft) {
        await deps.firestore.patchDoc(`creatorMunshi/approvals/items/${draft.id}`, draft as unknown as Record<string, unknown>);
      }
    }
    return outcome;
  };

  // Owner pause wins: an existing job document with enabled=false means
  // Zahdan paused it in Munshi. No document yet = first run after
  // activation (merge + secret), so proceed and record enabled=true.
  if (deps.firestore) {
    const existingJob = await deps.firestore.getDoc(`creatorMunshi/jobs/items/${ROAD_JOB_ID}`);
    if (existingJob && existingJob.enabled === false) {
      return finish(
        { outcome: 'paused', headline: 'Road job paused by owner', detail: 'Skipped NHMP check; enable the job in Munshi to resume.', jobRunId },
        { enabled: false, status: 'paused' }
      );
    }
  }

  // NHMP direct first (official). Only on source failure / uncertain data
  // does the free reported fallback run; it must corroborate or publish
  // nothing (stale + Approval Desk draft, as before).
  let decision: RoadDecision;
  let primaryFailure: { kind: 'source' | 'uncertain'; headline: string; reasons: string[] } | null = null;
  try {
    const payloads = await fetchNhmpFeed(fetchFn, deps.apiBase ?? DEFAULT_NHMP_API_BASE, deps.retry);
    decision = decideRoadUpdate(payloads, now, jobRunId);
    if (decision.kind === 'uncertain') {
      primaryFailure = { kind: 'uncertain', headline: decision.headline, reasons: decision.reasons };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    primaryFailure = {
      kind: 'source',
      headline: 'NHMP source failure — public status left unchanged (stale)',
      reasons: [message]
    };
    decision = { kind: 'uncertain', reasons: [message], headline: primaryFailure.headline };
  }

  if (primaryFailure) {
    const fallback = await fetchReportedFallback(fetchFn, now, jobRunId);
    if (fallback.kind === 'publish') {
      decision = fallback;
    } else {
      const reasons = [...primaryFailure.reasons, ...fallback.reasons];
      const outcome: RoadRunOutcome = {
        outcome: deps.firestore
          ? (primaryFailure.kind === 'source' ? 'source_failure_draft' : 'uncertain_draft')
          : 'dry_run',
        headline: primaryFailure.headline,
        detail: reasons.join(' '),
        jobRunId
      };
      return finish(outcome, { enabled: true, status: 'error' }, buildApprovalDraft(reasons, context, now, jobRunId));
    }
  }
  if (decision.kind !== 'publish') {
    // Unreachable: uncertain NHMP data always routes through the fallback.
    const outcome: RoadRunOutcome = {
      outcome: deps.firestore ? 'uncertain_draft' : 'dry_run',
      headline: decision.headline,
      detail: decision.reasons.join(' '),
      jobRunId
    };
    return finish(outcome, { enabled: true, status: 'error' }, buildApprovalDraft(decision.reasons, context, now, jobRunId));
  }

  const validation = validatePublicRoadConditions(decision.value, now);
  if (!validation.ok || !validation.value) {
    const reasons = [`Built road update failed Phase 1 schema validation: ${validation.errors.join('; ')}`];
    const outcome: RoadRunOutcome = {
      outcome: deps.firestore ? 'uncertain_draft' : 'dry_run',
      headline: 'Road update failed schema validation — not published',
      detail: reasons[0],
      jobRunId
    };
    return finish(outcome, { enabled: true, status: 'error' }, buildApprovalDraft(reasons, context, now, jobRunId));
  }

  if (!deps.firestore) {
    return {
      outcome: 'dry_run',
      headline: decision.headline,
      detail: validation.value.sourceType === 'reported'
        ? `Dry run only — would publish reported (not official) ${validation.value.road} ${validation.value.status} corroborated by ${decision.sourceCount ?? 0} publishers; confirm NHMP 130. ${context.metarFogRisk}`
        : `Dry run only — would publish ${validation.value.road} ${validation.value.status} (${decision.advisoryCount} priority advisories). ${context.metarFogRisk}`,
      jobRunId
    };
  }

  const previousRaw = await deps.firestore.getDoc('publicRoadConditions/current');
  const previous = previousRaw ? validatePublicRoadConditions(previousRaw, now) : null;
  if (previous?.ok && previous.value && !previous.stale && isDuplicateRoadUpdate(previous.value, validation.value)) {
    return finish(
      { outcome: 'no_change', headline: decision.headline, detail: 'Same update already published and still fresh; public document not rewritten.', jobRunId },
      { enabled: true, status: 'ready' }
    );
  }

  await deps.firestore.patchDoc('publicRoadConditions/current', validation.value as unknown as Record<string, unknown>);
  return finish(
    {
      outcome: 'published',
      headline: decision.headline,
      detail: validation.value.sourceType === 'reported'
        ? `Published reported (not official) ${validation.value.road} ${validation.value.status} corroborated by ${decision.sourceCount ?? 0} publishers because NHMP direct was unavailable; expires ${validation.value.expiresAt}; confirm NHMP 130.`
        : `Published ${validation.value.road} ${validation.value.status} from NHMP (${decision.advisoryCount} priority advisories).`,
      jobRunId
    },
    { enabled: true, status: 'ready' }
  );
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run') || process.env.ROAD_RUNNER_DRY_RUN === '1';
  const apiBase = process.env.NHMP_API_BASE || DEFAULT_NHMP_API_BASE;
  if (dryRun) {
    const outcome = await runRoadJob({ firestore: null, apiBase });
    console.log(JSON.stringify(outcome, null, 2));
    return;
  }
  const secretJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!secretJson) {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON secret is not set. See docs/munshi-road-runner.md — scheduler is not active until Zahdan adds it.');
    process.exitCode = 1;
    return;
  }
  let account: ServiceAccount;
  try {
    account = JSON.parse(secretJson) as ServiceAccount;
  } catch {
    console.error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    process.exitCode = 1;
    return;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || account.project_id;
  if (!projectId || !account.client_email || !account.private_key) {
    console.error('Service account JSON is missing project_id / client_email / private_key.');
    process.exitCode = 1;
    return;
  }
  const token = await getFirestoreAccessToken(account, defaultFetch);
  const firestore = createFirestoreClient(projectId, token, defaultFetch);
  const outcome = await runRoadJob({ firestore, apiBase });
  console.log(JSON.stringify(outcome, null, 2));
  // Handled source failures already produced a draft + audit + error job
  // status; keep the workflow green so a fog-season NHMP block does not
  // look like a code failure. Config/write errors above still fail.
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
