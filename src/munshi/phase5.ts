// Munshi Phase 5 — growth drafts + website watchdog (approval-first).
// Deterministic, no Gemini. Yellow = drafts wait for owner approval;
// nothing here posts, sends, edits or deletes anything, ever.

import { createAuditEntry } from './foundation';
import type { MunshiApprovalItem, MunshiAuditEntry, MunshiPermissionLevel } from './foundation';
import { BACKHAUL_NEARBY_CITIES, addDaysIso } from './phase4';

export const GROWTH_CHANNELS = [
  'facebook', 'instagram', 'threads', 'x', 'linkedin', 'youtube', 'tiktok', 'google'
] as const;
export type GrowthChannel = (typeof GROWTH_CHANNELS)[number];

export const CHANNEL_LABELS: Record<GrowthChannel, string> = {
  facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', x: 'X (Twitter)',
  linkedin: 'LinkedIn', youtube: 'YouTube Shorts', tiktok: 'TikTok',
  google: 'Google Business Profile'
};

const WEBSITE = 'https://warraichgoods.eu.cc';
const ROAD_PAGE = `${WEBSITE}/motorway-road-conditions-pakistan/`;
// Approved contact exceptions only: TikTok captions (no WhatsApp button there)
// and Day 1 / Day 7 Facebook, Threads and YouTube description footers.
const WHATSAPP = '+92 300 5370443';
const PICKUP_CITIES = BACKHAUL_NEARBY_CITIES.join(', ');
const PICKUP_SHORT = 'Samundri, Faisalabad, Gojra, Tandlianwala and nearby cities';

interface Theme { keyword: string; headline: string; body: string; hashtags: string }
const THEMES: Theme[] = [
  { keyword: 'Goods Transport in Samundri', headline: 'Goods Transport in Samundri — Dedicated Full Truckload',
    body: `Warraich Goods Transport Company provides dedicated full vehicles only (no part load) from ${PICKUP_CITIES} to destinations across Pakistan.`,
    hashtags: '#GoodsTransport #Samundri #TruckTransport #Pakistan' },
  { keyword: 'Truck Rental in Samundri', headline: 'Truck Rental in Samundri — Mazda, Shahzor, JAC & Bedford',
    body: `Need a full truck from ${PICKUP_SHORT}? Warraich Goods offers dedicated vehicles for commercial goods, machinery and bulk loads across Pakistan.`,
    hashtags: '#TruckRental #Samundri #Faisalabad #GoodsTransport' },
  { keyword: 'Home Shifting in Samundri', headline: 'Home Shifting in Samundri — Full Vehicle, Safe Loading',
    body: `Moving home from ${PICKUP_SHORT}? Book a dedicated full vehicle with Warraich Goods Transport Company for careful loading and direct delivery.`,
    hashtags: '#HomeShifting #Samundri #HouseShifting #TruckRental' },
  { keyword: 'Return Load to Samundri', headline: 'Return Load to Samundri & Faisalabad — Backhaul Available',
    body: `Load available from anywhere in Pakistan towards Samundri, Faisalabad, Gojra, Tandlianwala, مرید والا, کھدر والا and nearby cities? Warraich Goods runs dedicated backhaul vehicles.`,
    hashtags: '#ReturnLoad #Backhaul #Samundri #Faisalabad' },
  { keyword: 'Commercial Goods Transport in Samundri', headline: 'Commercial Goods Transport in Samundri for Factories & Traders',
    body: `Textile, machinery, building material and bulk commercial loads — dedicated full truckload transport from ${PICKUP_SHORT} across Pakistan.`,
    hashtags: '#CommercialTransport #Samundri #FullTruckload #Logistics' },
  { keyword: 'Transport Company in Samundri', headline: 'Transport Company in Samundri — Warraich Goods',
    body: `Warraich Goods Transport Company, Samundri: dedicated full vehicles, experienced drivers and routes across Pakistan. Check motorway conditions before dispatch: ${ROAD_PAGE}`,
    hashtags: '#TransportCompany #Samundri #Motorway #RoadConditions' },
  { keyword: 'Samundri to Karachi / Lahore Truck Transport', headline: 'Samundri to Karachi & Lahore Truck Transport',
    body: `Dedicated full truckload from ${PICKUP_SHORT} to Lahore, Karachi and cities across Pakistan, with return load to Samundri and nearby cities.`,
    hashtags: '#SamundriToKarachi #SamundriToLahore #TruckTransport #Backhaul' }
];

export interface GrowthDraft {
  id: string; day: number; date: string; channel: GrowthChannel;
  keyword: string; text: string; permission: MunshiPermissionLevel; autoPost: false;
}

function contactLine(channel: GrowthChannel, day: number): string {
  if (channel === 'tiktok') return `\nWhatsApp booking: ${WHATSAPP}`;
  if ((channel === 'facebook' || channel === 'threads' || channel === 'youtube') && (day === 1 || day === 7)) {
    return `\nBook on WhatsApp: ${WHATSAPP}\n${WEBSITE}`;
  }
  if (channel === 'x' || channel === 'linkedin' || channel === 'google') {
    return `\nBook via the WhatsApp button on our website: ${WEBSITE}`;
  }
  return ''; // Instagram + other days: clean caption, contact stays in profile/bio link
}

export function buildWeeklyGrowthDrafts(input: {
  startDate?: string;
  channels?: GrowthChannel[];
} = {}): GrowthDraft[] {
  const start = (input.startDate || new Date().toISOString()).slice(0, 10);
  const channels = input.channels?.length ? input.channels : [...GROWTH_CHANNELS];
  const drafts: GrowthDraft[] = [];
  THEMES.forEach((theme, i) => {
    const day = i + 1;
    const date = addDaysIso(start, i);
    for (const channel of channels) {
      const short = channel === 'x' || channel === 'threads';
      const text = short
        ? `${theme.headline}\n${theme.body}${contactLine(channel, day)}\n${theme.hashtags}`
        : `${theme.headline}\n\n${theme.body}${contactLine(channel, day)}\n\n${theme.hashtags}`;
      drafts.push({
        id: `growth_${date}_day${day}_${channel}`, day, date, channel,
        keyword: theme.keyword, text, permission: 'yellow', autoPost: false
      });
    }
  });
  return drafts;
}

/** Guardrails every growth draft must pass before it may be queued. */
export function validateGrowthDraft(draft: GrowthDraft): string[] {
  const errors: string[] = [];
  const text = draft.text;
  if (/50\s*km|radius of/i.test(text)) errors.push('Internal radius wording must never be public; name pickup cities instead.');
  if (/مریدوالہ|خدروالا/.test(text)) errors.push('Use exact Urdu spellings مرید والا and کھدر والا.');
  const phoneAllowed = draft.channel === 'tiktok'
    || ((draft.channel === 'facebook' || draft.channel === 'threads' || draft.channel === 'youtube')
      && (draft.day === 1 || draft.day === 7));
  if (!phoneAllowed && /(\+92|0)3\d{2}[\s-]?\d{7}/.test(text)) {
    errors.push(`Phone number is not allowed in ${CHANNEL_LABELS[draft.channel]} Day ${draft.day} caption (hybrid contact strategy).`);
  }
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) errors.push('Email must not appear in captions/bios.');
  if (draft.channel === 'google' && /(PKR|Rs\.?|روپے)\s*[\d,]+/i.test(text)) {
    errors.push('No prices on Google Business Profile drafts.');
  }
  if (draft.autoPost !== false) errors.push('Growth drafts must never auto-post.');
  return errors;
}

// ---------------------------------------------------------------------------
// Website watchdog (green read-only checks; alerts become yellow drafts)
// ---------------------------------------------------------------------------

export interface WatchPage { path: string; label: string; expect: string[] }
export const WATCH_PAGES: WatchPage[] = [
  { path: '/', label: 'Homepage', expect: ['Warraich Goods', 'Samundri'] },
  { path: '/fleet/', label: 'Fleet', expect: ['Warraich Goods'] },
  { path: '/booking/', label: 'Booking', expect: ['Warraich Goods'] },
  { path: '/motorway-road-conditions-pakistan/', label: 'Road conditions', expect: ['NHMP', '130'] },
  { path: '/sitemap.xml', label: 'Sitemap', expect: ['motorway-road-conditions-pakistan'] }
];

export interface WatchAlert {
  id: string; url: string; label: string;
  kind: 'http_error' | 'fetch_failed' | 'missing_keyword' | 'banned_wording' | 'road_stale';
  severity: 'high' | 'medium'; message: string;
}
export interface WatchdogResult {
  permission: MunshiPermissionLevel; readOnly: true; checkedAt: string;
  pagesChecked: number; alerts: WatchAlert[];
}

export function evaluateWatchPage(input: {
  page: WatchPage; status: number | null; body: string; baseUrl?: string;
}): WatchAlert[] {
  const url = `${(input.baseUrl || WEBSITE).replace(/\/$/, '')}${input.page.path}`;
  const alerts: WatchAlert[] = [];
  if (input.status === null) {
    alerts.push({ id: `watch_fetch_${input.page.path}`, url, label: input.page.label, kind: 'fetch_failed', severity: 'high', message: `${input.page.label} (${url}) could not be fetched.` });
    return alerts;
  }
  if (input.status >= 400) {
    alerts.push({ id: `watch_http_${input.page.path}`, url, label: input.page.label, kind: 'http_error', severity: 'high', message: `${input.page.label} (${url}) returned HTTP ${input.status}.` });
    return alerts;
  }
  for (const word of input.page.expect) {
    if (!input.body.includes(word)) {
      alerts.push({ id: `watch_kw_${input.page.path}_${word}`, url, label: input.page.label, kind: 'missing_keyword', severity: 'medium', message: `${input.page.label} (${url}) is missing expected text "${word}".` });
    }
  }
  if (/50\s*km|radius of 50/i.test(input.body)) {
    alerts.push({ id: `watch_banned_${input.page.path}`, url, label: input.page.label, kind: 'banned_wording', severity: 'high', message: `${input.page.label} (${url}) contains internal radius wording that must not be public.` });
  }
  return alerts;
}

export function roadStaleAlert(input: {
  lastVerifiedAt?: string | null; expiresAt?: string | null; now?: Date;
}): WatchAlert | null {
  const now = input.now || new Date();
  const verified = input.lastVerifiedAt ? Date.parse(input.lastVerifiedAt) : NaN;
  const expires = input.expiresAt ? Date.parse(input.expiresAt) : NaN;
  const stale = Number.isNaN(verified) || (!Number.isNaN(expires) && now.getTime() > expires)
    || now.getTime() - verified > 24 * 60 * 60 * 1000;
  if (!stale) return null;
  return {
    id: 'watch_road_stale', url: ROAD_PAGE, label: 'Road conditions', kind: 'road_stale', severity: 'medium',
    message: Number.isNaN(verified)
      ? 'Road page has no verified official/reported update yet; it must keep showing the NHMP 130 fallback, never a guessed status.'
      : `Road update is stale (last verified ${input.lastVerifiedAt}); page must show stale warning + NHMP 130.`
  };
}

type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<{ status: number; text: () => Promise<string> }>;

export async function runWebsiteWatchdog(input: {
  fetcher?: Fetcher; baseUrl?: string; timeoutMs?: number;
  roadLastVerifiedAt?: string | null; roadExpiresAt?: string | null; now?: Date;
} = {}): Promise<WatchdogResult> {
  const fetcher: Fetcher = input.fetcher || ((url, init) => fetch(url, init));
  const base = (input.baseUrl || WEBSITE).replace(/\/$/, '');
  const alerts: WatchAlert[] = [];
  for (const page of WATCH_PAGES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 10000);
    try {
      const res = await fetcher(`${base}${page.path}`, { signal: controller.signal });
      const body = (await res.text()).slice(0, 200000);
      alerts.push(...evaluateWatchPage({ page, status: res.status, body, baseUrl: base }));
    } catch {
      alerts.push(...evaluateWatchPage({ page, status: null, body: '', baseUrl: base }));
    } finally {
      clearTimeout(timer);
    }
  }
  const road = roadStaleAlert({ lastVerifiedAt: input.roadLastVerifiedAt, expiresAt: input.roadExpiresAt, now: input.now });
  if (road) alerts.push(road);
  return {
    permission: 'green', readOnly: true,
    checkedAt: (input.now || new Date()).toISOString(),
    pagesChecked: WATCH_PAGES.length, alerts
  };
}

// ---------------------------------------------------------------------------
// Feedback / review summary + release-note drafts (yellow)
// ---------------------------------------------------------------------------

export interface FeedbackItem { rating?: number; text: string; source?: string; date?: string }
export interface FeedbackSummary {
  count: number; averageRating: number | null;
  positive: number; negative: number; themes: Array<{ theme: string; count: number }>;
  summaryText: string; replyDrafts: string[]; permission: MunshiPermissionLevel;
}

const THEME_WORDS: Array<[string, RegExp]> = [
  ['timely delivery', /time|timely|jaldi|وقت|on time/i],
  ['driver behaviour', /driver|ڈرائیور|behaviour|behavior/i],
  ['price / rate', /rate|price|kiraya|کرایہ|expensive|cheap/i],
  ['loading / safety', /loading|safe|safety|damage|لوڈنگ/i],
  ['app / bilty', /app|bilty|بلٹی|ledger|khata/i],
  ['communication', /call|whatsapp|response|reply|جواب/i]
];

export function summarizeFeedback(items: FeedbackItem[]): FeedbackSummary {
  const clean = (items || []).filter((i) => i.text?.trim());
  const ratings = clean.map((i) => i.rating).filter((r): r is number => typeof r === 'number' && r >= 1 && r <= 5);
  const average = ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null;
  const positive = ratings.filter((r) => r >= 4).length;
  const negative = ratings.filter((r) => r <= 2).length;
  const themes = THEME_WORDS
    .map(([theme, re]) => ({ theme, count: clean.filter((i) => re.test(i.text)).length }))
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count);
  const summaryText = [
    `Driver Dost / Warraich Goods feedback summary: ${clean.length} item(s)`
      + (average !== null ? `, average ${average}/5 (${positive} positive, ${negative} negative)` : ''),
    themes.length ? `Top themes: ${themes.map((t) => `${t.theme} (${t.count})`).join(', ')}` : 'No repeated theme detected.',
    'Reply drafts below wait for owner approval — nothing is sent automatically.'
  ].join('\n');
  const replyDrafts = clean.slice(0, 5).map((i) => (i.rating !== undefined && i.rating <= 2)
    ? `Assalam o Alaikum, aap ki raaye ka shukriya. Takleef ke liye mazrat — barah-e-karam tafseel bata dein taake hum behtari la saken. — Warraich Goods Transport Company, Samundri`
    : `Assalam o Alaikum, aap ke achay alfaz ka bohat shukriya. Warraich Goods Transport Company Samundri hamesha behtar service ki koshish kare gi.`);
  return { count: clean.length, averageRating: average, positive, negative, themes, summaryText, replyDrafts, permission: 'yellow' };
}

export function buildReleaseNoteDraft(input: { version: string; changes: string[] }): {
  en: string; ur: string; permission: MunshiPermissionLevel;
} {
  const changes = (input.changes || []).map((c) => c.trim()).filter(Boolean);
  const list = changes.length ? changes : ['General improvements and fixes'];
  return {
    en: `Driver Dost ${input.version} — What's new\n${list.map((c) => `• ${c}`).join('\n')}\nThank you for using Driver Dost by Warraich Goods Transport Company, Samundri.`,
    ur: `ڈرائیور دوست ${input.version} — نیا کیا ہے\n${list.map((c) => `• ${c}`).join('\n')}\nوڑائچ گڈز ٹرانسپورٹ کمپنی سمندری کی طرف سے شکریہ۔`,
    permission: 'yellow'
  };
}

// ---------------------------------------------------------------------------
// Approval drafts + audit
// ---------------------------------------------------------------------------

let counter = 0;
const defaultId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${(++counter).toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export function approvalDraftsFromPhase5(input: {
  growth?: GrowthDraft[]; watchdog?: WatchdogResult | null;
  feedback?: FeedbackSummary | null; releaseNote?: { en: string; ur: string } | null;
  nowIso?: string; idFactory?: (prefix: string) => string;
}): MunshiApprovalItem[] {
  const now = input.nowIso || new Date().toISOString();
  const makeId = input.idFactory || defaultId;
  const items: MunshiApprovalItem[] = [];
  for (const d of input.growth || []) {
    if (validateGrowthDraft(d).length > 0) continue; // invalid drafts are never queued
    items.push({
      id: makeId('appr'), kind: 'social_post',
      title: `Day ${d.day} ${CHANNEL_LABELS[d.channel]} draft — ${d.keyword} (${d.date})`,
      body: d.text, sourceJobId: 'job_growth_drafts', status: 'pending', createdAt: now, updatedAt: now
    });
  }
  for (const a of input.watchdog?.alerts || []) {
    items.push({
      id: makeId('appr'), kind: 'website_change',
      title: `Website watchdog: ${a.label} — ${a.kind}`,
      body: `${a.message}\nSuggested action: owner reviews the page; Munshi must not edit, delete or republish anything automatically.`,
      sourceJobId: 'job_website_watchdog', status: 'pending', createdAt: now, updatedAt: now
    });
  }
  if (input.feedback && input.feedback.count > 0) {
    items.push({
      id: makeId('appr'), kind: 'review_reply',
      title: 'Feedback summary + review reply drafts',
      body: [input.feedback.summaryText, '', ...input.feedback.replyDrafts.map((r, i) => `Reply ${i + 1}: ${r}`)].join('\n'),
      sourceJobId: 'job_feedback_summary', status: 'pending', createdAt: now, updatedAt: now
    });
  }
  if (input.releaseNote) {
    items.push({
      id: makeId('appr'), kind: 'other', title: 'Driver Dost release-note draft (EN + Urdu)',
      body: `${input.releaseNote.en}\n\n${input.releaseNote.ur}`,
      sourceJobId: 'job_feedback_summary', status: 'pending', createdAt: now, updatedAt: now
    });
  }
  return items;
}

export function phase5AuditEntries(
  items: MunshiApprovalItem[], nowIso?: string, idFactory?: (prefix: string) => string
): MunshiAuditEntry[] {
  const makeId = idFactory || defaultId;
  return items.map((item) => createAuditEntry({
    actor: 'munshi', action: 'approval_draft_queued', relatedId: item.id, result: 'info',
    detail: `${item.title} queued for owner approval (source ${item.sourceJobId || 'phase5'}). Nothing was posted, sent, edited or deleted.`
  }, makeId('audit'), nowIso));
}

export const PHASE5_BLOCKED_RED_ACTIONS = [
  'Auto-posting to any social channel or Google Business Profile',
  'Deleting or editing approved Google listings, products or services',
  'Listing prices on Google drafts',
  'Editing the live website from a watchdog alert without owner approval',
  'Sending review replies or customer messages automatically'
] as const;
