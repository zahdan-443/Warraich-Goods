// Munshi foundation: jobs registry, approval desk, audit log and the
// public road-conditions schema. Pure logic only. Phase 2A adds the road
// runner in scripts/munshi-road-runner.ts (GitHub Actions schedule);
// private Munshi data never enters the public road document, and the
// validation below enforces an allowlist.

export type MunshiPermissionLevel = 'green' | 'yellow' | 'red';
export type MunshiJobStatus = 'foundation' | 'paused' | 'ready' | 'running' | 'error';

export interface MunshiJob {
  id: string;
  nameEn: string;
  nameUr: string;
  descriptionEn: string;
  descriptionUr: string;
  schedulePkt: string[]; // "HH:mm" in Asia/Karachi
  enabled: boolean;
  permission: MunshiPermissionLevel;
  status: MunshiJobStatus;
  runnerReady: boolean;
  lastRunAt?: string;
  lastResult?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export type MunshiApprovalKind =
  | 'social_post'
  | 'customer_followup'
  | 'website_change'
  | 'review_reply'
  | 'alert'
  | 'other';
export type MunshiApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface MunshiApprovalItem {
  id: string;
  kind: MunshiApprovalKind;
  title: string;
  body: string;
  sourceJobId?: string;
  status: MunshiApprovalStatus;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

export interface MunshiAuditEntry {
  id: string;
  actor: 'owner' | 'munshi' | 'system';
  action: string;
  relatedId?: string;
  result: 'ok' | 'error' | 'info';
  detail: string;
  createdAt: string;
  updatedAt: string;
  _deleted?: boolean;
}

const FOUNDATION_TS = '2026-12-29T00:00:00.000Z';

export const DEFAULT_MUNSHI_JOBS: MunshiJob[] = [
  {
    id: 'job_road_conditions',
    nameEn: 'Road Conditions Publisher',
    nameUr: 'سڑک کی صورتحال',
    descriptionEn: 'Checks official NHMP status (M-3/M-4 first) and publishes the public road update. Keyless Workload Identity (WIF) login is active — no stored key/secret. See docs/munshi-road-runner.md.',
    descriptionUr: 'سرکاری NHMP صورتحال (پہلے M-3/M-4) چیک کر کے عوامی اپڈیٹ شائع کرتا ہے۔ بغیر کلید Workload Identity لاگ ان فعال ہے۔',
    schedulePkt: ['07:00', '11:00', '19:00'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_morning_briefing',
    nameEn: 'Morning Briefing',
    nameUr: 'صبح کی بریفنگ',
    descriptionEn: 'Pickups, open orders, overdue parties, receivables, document expiries and road/fog alerts. Generated in-app (offline, Phase 4) when Munshi opens / on demand; owner enables.',
    descriptionUr: 'پک اپ، کھلے آرڈرز، بقایا پارٹیاں، وصولیاں، دستاویزات اور سڑک/دھند الرٹ۔',
    schedulePkt: ['08:00'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_evening_closing',
    nameEn: 'Evening Closing',
    nameUr: 'شام کا حساب',
    descriptionEn: 'Delivered/pending loads, advance and balance pending, tomorrow pickups and follow-ups. Generated in-app (offline, Phase 4) when Munshi opens / on demand; owner enables.',
    descriptionUr: 'ڈیلیور/باقی لوڈ، ایڈوانس اور بقایا، کل کے پک اپ اور فالو اپ۔',
    schedulePkt: ['20:00'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_party_followup',
    nameEn: 'Party Follow-up Radar',
    nameUr: 'پارٹی فالو اپ',
    descriptionEn: 'Ranks parties to contact and drafts messages in-app (offline, Phase 4). Drafts always wait for owner approval — never auto-sent.',
    descriptionUr: 'رابطے کے لیے پارٹیوں کی ترتیب اور مسودہ تیار کرے گا۔ مسودہ ہمیشہ منظوری کا منتظر رہے گا — خودکار نہیں بھیجا جائے گا۔',
    schedulePkt: ['10:00'],
    enabled: false,
    permission: 'yellow',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_document_watch',
    nameEn: 'Document & Quality Watch',
    nameUr: 'دستاویزات کی نگرانی',
    descriptionEn: 'Licence, fitness, registration and route-permit expiry alerts plus order missing-field checks. Read-only, generated in-app (offline, Phase 4).',
    descriptionUr: 'لائسنس، فٹنس اور ٹوکن ختم ہونے کے الرٹ اور بلٹی/آرڈر کی کمی کی جانچ۔',
    schedulePkt: ['09:00'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  }  ,
  {
    id: 'job_backhaul_matcher',
    nameEn: 'Backhaul Matcher',
    nameUr: 'واپسی لوڈ میچر',
    descriptionEn: 'Matches an empty vehicle city to open loads heading to Samundri and nearby named cities, with score and explanation. Outreach drafts wait for owner approval — never sent automatically.',
    descriptionUr: 'خالی گاڑی کے شہر سے سمندری اور قریبی نامزد شہروں کی طرف کھلے لوڈ ملاتا ہے۔ مسودہ منظوری کا منتظر رہے گا — خودکار نہیں بھیجا جائے گا۔',
    schedulePkt: ['10:30'],
    enabled: false,
    permission: 'yellow',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_rate_khata_guardian',
    nameEn: 'Rate & Khata Guardian',
    nameUr: 'ریٹ و کھاتہ نگران',
    descriptionEn: 'Read-only alerts: missing/low advance, delivered balance pending, receivable parties, duplicate or unusual expenses. Never edits khata, rates or balances.',
    descriptionUr: 'صرف پڑھنے والے الرٹ: ایڈوانس کی کمی، ڈیلیور بقایا، وصول طلب پارٹیاں، دہرے یا غیر معمولی اخراجات۔ کھاتہ یا ریٹ کبھی تبدیل نہیں کرتا۔',
    schedulePkt: ['20:30'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_growth_drafts',
    nameEn: 'Weekly Growth Drafts',
    nameUr: 'ہفتہ وار گروتھ مسودے',
    descriptionEn: 'Weekly social/Google draft calendar for all channels (Phase 5, in-app). Drafts wait for owner approval — never auto-posted.',
    descriptionUr: 'تمام چینلز کے لیے ہفتہ وار مسودے۔ منظوری کے بغیر کبھی شائع نہیں ہوتے۔',
    schedulePkt: ['09:00'],
    enabled: false,
    permission: 'yellow',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_website_watchdog',
    nameEn: 'Website Watchdog',
    nameUr: 'ویب سائٹ نگران',
    descriptionEn: 'Read-only checks of warraichgoods.eu.cc key pages and road-data staleness (Phase 5, in-app). Alerts become approval drafts; nothing is edited automatically.',
    descriptionUr: 'ویب سائٹ کے اہم صفحات اور سڑک ڈیٹا کی جانچ۔ الرٹ منظوری مسودہ بنتا ہے۔',
    schedulePkt: ['08:30'],
    enabled: false,
    permission: 'green',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  },
  {
    id: 'job_feedback_summary',
    nameEn: 'Feedback & Release Notes',
    nameUr: 'فیڈ بیک و ریلیز نوٹس',
    descriptionEn: 'Driver Dost feedback/review summary, reply drafts and Urdu/English release-note drafts (Phase 5, in-app). Never sent automatically.',
    descriptionUr: 'فیڈ بیک خلاصہ، جواب مسودے اور ریلیز نوٹس۔ خودکار نہیں بھیجے جاتے۔',
    schedulePkt: ['11:00'],
    enabled: false,
    permission: 'yellow',
    status: 'paused',
    runnerReady: true,
    createdAt: FOUNDATION_TS,
    updatedAt: FOUNDATION_TS
  }
];

/** Green + enabled + runner ready is the only auto-run combination. */
export function canMunshiJobAutoRun(job: MunshiJob): boolean {
  return job.enabled && job.runnerReady && job.permission === 'green' && job.status !== 'error';
}

/** Next scheduled run (ISO) for "HH:mm" PKT times. Asia/Karachi is UTC+5, no DST. */
export function nextMunshiJobRunPkt(schedulePkt: string[], from: Date = new Date()): string | null {
  const times = schedulePkt
    .map((t) => /^(\d{1,2}):(\d{2})$/.exec(t.trim()))
    .filter(Boolean)
    .map((m) => Number(m![1]) * 60 + Number(m![2]))
    .filter((mins) => mins >= 0 && mins < 24 * 60)
    .sort((a, b) => a - b);
  if (times.length === 0) return null;
  const pktOffsetMs = 5 * 60 * 60 * 1000;
  const pktNow = new Date(from.getTime() + pktOffsetMs);
  const nowMins = pktNow.getUTCHours() * 60 + pktNow.getUTCMinutes();
  for (const mins of times) {
    if (mins > nowMins) {
      const target = Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate(), Math.floor(mins / 60), mins % 60) - pktOffsetMs;
      return new Date(target).toISOString();
    }
  }
  const first = times[0];
  const target = Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate() + 1, Math.floor(first / 60), first % 60) - pktOffsetMs;
  return new Date(target).toISOString();
}

export type ApprovalAction = 'approve' | 'reject' | 'edit';

export function transitionApproval(
  item: MunshiApprovalItem,
  action: ApprovalAction,
  editedBody?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; item: MunshiApprovalItem; error?: string } {
  if (item.status !== 'pending') {
    return { ok: false, item, error: `Already ${item.status}; decision is final.` };
  }
  if (action === 'edit') {
    const body = String(editedBody ?? '').trim();
    if (!body) return { ok: false, item, error: 'Edited draft cannot be empty.' };
    return { ok: true, item: { ...item, body, updatedAt: nowIso } };
  }
  return {
    ok: true,
    item: {
      ...item,
      status: action === 'approve' ? 'approved' : 'rejected',
      decidedAt: nowIso,
      updatedAt: nowIso
    }
  };
}

export function createAuditEntry(
  input: Omit<MunshiAuditEntry, 'id' | 'createdAt' | 'updatedAt'>,
  id: string,
  nowIso: string = new Date().toISOString()
): MunshiAuditEntry {
  return {
    ...input,
    id,
    detail: String(input.detail || '').slice(0, 500),
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

// ---------------------------------------------------------------------------
// Public road conditions — allowlisted public fields only
// ---------------------------------------------------------------------------

export type PublicRoadStatus = 'open' | 'partially_open' | 'closed' | 'heavy_vehicles_restricted' | 'unknown';

/** 'official' = NHMP direct feed. 'reported' = corroborated news fallback
 * (never official; headline must say so and point to NHMP 130). */
export type PublicRoadSourceType = 'official' | 'reported';

export interface ReportedRoadSource {
  name: string;
  url: string;
  publishedAt: string;
}

export interface PublicRoadConditions {
  road: string;
  section: string;
  direction: string;
  status: PublicRoadStatus;
  reason: string;
  heavyVehicleRestriction: string;
  freightImpact: string;
  sourceName: string;
  sourceUrl: string;
  officialAt: string;
  lastVerifiedAt: string;
  expiresAt: string;
  jobRunId: string;
  /** Absent on pre-fallback documents; treat absent as 'official'. */
  sourceType?: PublicRoadSourceType;
  /** Required for reported updates; must carry the not-official warning. */
  headline?: string;
  /** Required (>=2 distinct publishers) for reported updates only. */
  reportedSources?: ReportedRoadSource[];
}

export const PUBLIC_ROAD_FIELDS = [
  'road', 'section', 'direction', 'status', 'reason', 'heavyVehicleRestriction',
  'freightImpact', 'sourceName', 'sourceUrl', 'officialAt', 'lastVerifiedAt',
  'expiresAt', 'jobRunId', 'sourceType', 'headline', 'reportedSources'
] as const;

export const REPORTED_ROAD_MAX_AGE_MS = 3 * 60 * 60 * 1000;

const ROAD_STATUSES: PublicRoadStatus[] = ['open', 'partially_open', 'closed', 'heavy_vehicles_restricted', 'unknown'];
export const ROAD_STALE_ACTIVE_MS = 90 * 60 * 1000;

export interface PublicRoadValidation {
  ok: boolean;
  errors: string[];
  stale: boolean;
  value?: PublicRoadConditions;
}

export function validatePublicRoadConditions(input: unknown, now: Date = new Date()): PublicRoadValidation {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Public road update must be an object.'], stale: true };
  }
  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(PUBLIC_ROAD_FIELDS as readonly string[]).includes(key)) {
      errors.push(`Field not allowed in public road data: ${key}`);
    }
  }
  const text = (key: string, required = true): string => {
    const value = typeof record[key] === 'string' ? (record[key] as string).trim() : '';
    if (required && !value) errors.push(`Missing required field: ${key}`);
    if (value.length > 600) errors.push(`Field too long: ${key}`);
    return value;
  };
  const value: PublicRoadConditions = {
    road: text('road'),
    section: text('section'),
    direction: text('direction', false),
    status: text('status') as PublicRoadStatus,
    reason: text('reason', false),
    heavyVehicleRestriction: text('heavyVehicleRestriction', false),
    freightImpact: text('freightImpact', false),
    sourceName: text('sourceName'),
    sourceUrl: text('sourceUrl'),
    officialAt: text('officialAt'),
    lastVerifiedAt: text('lastVerifiedAt'),
    expiresAt: text('expiresAt'),
    jobRunId: text('jobRunId')
  };
  const sourceTypeRaw = typeof record.sourceType === 'string' ? record.sourceType.trim() : '';
  if (sourceTypeRaw) {
    if (sourceTypeRaw === 'official' || sourceTypeRaw === 'reported') value.sourceType = sourceTypeRaw;
    else errors.push(`Invalid sourceType: ${sourceTypeRaw}`);
  }
  const headline = text('headline', false);
  if (headline) value.headline = headline;
  if (record.reportedSources !== undefined) {
    if (!Array.isArray(record.reportedSources)) {
      errors.push('reportedSources must be an array.');
    } else {
      const sources: ReportedRoadSource[] = [];
      for (const entry of record.reportedSources) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push('Each reported source must be an object.');
          continue;
        }
        const e = entry as Record<string, unknown>;
        for (const key of Object.keys(e)) {
          if (!['name', 'url', 'publishedAt'].includes(key)) {
            errors.push(`Field not allowed in reported source: ${key}`);
          }
        }
        const name = typeof e.name === 'string' ? e.name.trim().slice(0, 120) : '';
        const url = typeof e.url === 'string' ? e.url.trim() : '';
        const publishedAt = typeof e.publishedAt === 'string' ? e.publishedAt.trim() : '';
        if (!name) errors.push('Reported source is missing its publisher name.');
        try {
          if (new URL(url).protocol !== 'https:') errors.push('Reported source url must be https.');
        } catch {
          errors.push('Reported source url must be a valid https URL.');
        }
        if (Number.isNaN(Date.parse(publishedAt))) errors.push('Reported source publishedAt must be an ISO time.');
        sources.push({ name, url, publishedAt });
      }
      value.reportedSources = sources;
    }
  }
  if (!ROAD_STATUSES.includes(value.status)) errors.push(`Invalid status: ${value.status || '(empty)'}`);
  try {
    const url = new URL(value.sourceUrl);
    if (url.protocol !== 'https:') errors.push('sourceUrl must be https.');
  } catch {
    if (value.sourceUrl) errors.push('sourceUrl must be a valid https URL.');
  }
  const official = Date.parse(value.officialAt);
  const verified = Date.parse(value.lastVerifiedAt);
  const expires = Date.parse(value.expiresAt);
  if (value.officialAt && Number.isNaN(official)) errors.push('officialAt must be an ISO time.');
  if (value.lastVerifiedAt && Number.isNaN(verified)) errors.push('lastVerifiedAt must be an ISO time.');
  if (value.expiresAt && Number.isNaN(expires)) errors.push('expiresAt must be an ISO time.');
  if (!Number.isNaN(verified) && verified > now.getTime() + 15 * 60 * 1000) {
    errors.push('lastVerifiedAt cannot be in the future.');
  }
  if (!Number.isNaN(expires) && !Number.isNaN(verified) && expires <= verified) {
    errors.push('expiresAt must be after lastVerifiedAt.');
  }
  if (value.sourceType === 'reported') {
    const sources = value.reportedSources || [];
    const publishers = new Set(sources.map((src) => src.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()));
    if (sources.length < 2 || publishers.size < 2) {
      errors.push('Reported road update needs at least 2 distinct publishers.');
    }
    if (sources.length > 5) errors.push('Reported road update may list at most 5 sources.');
    if (!value.headline || !/reported/i.test(value.headline) || !/not official/i.test(value.headline) || !/130/.test(value.headline)) {
      errors.push('Reported headline must say reported, not official, and confirm NHMP 130.');
    }
    if (!Number.isNaN(verified)) {
      for (const src of sources) {
        const published = Date.parse(src.publishedAt);
        if (!Number.isNaN(published) && (verified - published > REPORTED_ROAD_MAX_AGE_MS || published - verified > 15 * 60 * 1000)) {
          errors.push('Reported sources must be fresh (within 3 hours of verification).');
          break;
        }
      }
      if (!Number.isNaN(expires) && expires - verified > REPORTED_ROAD_MAX_AGE_MS) {
        errors.push('Reported road update must expire within 3 hours of verification.');
      }
    }
  } else if (value.reportedSources && value.reportedSources.length > 0) {
    errors.push('reportedSources are only allowed on reported road updates.');
  }
  const activeEvent = value.status === 'closed' || value.status === 'partially_open' || value.status === 'heavy_vehicles_restricted';
  const stale = Number.isNaN(verified) || Number.isNaN(expires)
    ? true
    : now.getTime() > expires || (activeEvent && now.getTime() - verified > ROAD_STALE_ACTIVE_MS);
  return { ok: errors.length === 0, errors, stale, value: errors.length === 0 ? value : undefined };
}

export function isDuplicateRoadUpdate(
  previous: PublicRoadConditions | null | undefined,
  next: PublicRoadConditions
): boolean {
  if (!previous) return false;
  const core: Array<keyof PublicRoadConditions> = [
    'road', 'section', 'direction', 'status', 'reason', 'heavyVehicleRestriction', 'sourceUrl', 'officialAt',
    'sourceType', 'headline'
  ];
  return core.every((key) => previous[key] === next[key])
    && JSON.stringify(previous.reportedSources || []) === JSON.stringify(next.reportedSources || []);
}
