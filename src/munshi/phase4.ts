// Munshi Phase 4 — daily work (deterministic, offline-first, pure logic).
// No Gemini / network call happens in this phase; an optional online polish
// step may be layered on later. Green = read-only generation, yellow =
// drafts that wait for owner approval (never auto-sent), red = blocked.

import { createAuditEntry } from './foundation';
import type { MunshiApprovalItem, MunshiAuditEntry, MunshiPermissionLevel } from './foundation';
import type {
  MunshiBranchOrderSummary,
  MunshiBranchRegistersSnapshot,
  MunshiKhataSnapshot,
  MunshiOrder,
  MunshiPartyContactSummary,
  MunshiPartyContactsSnapshot,
  MunshiTask
} from './types';

export type Phase4Lang = 'en' | 'ur' | 'roman';

/** Named pickup / backhaul cities customers recognise (public wording). */
export const BACKHAUL_NEARBY_CITIES = [
  'Samundri',
  'Faisalabad',
  'Gojra',
  'Tandlianwala',
  'Dijkot',
  'Rajana',
  'Kamalia',
  'Mamun Kanjan',
  'مرید والا',
  'Kanjwani',
  'کھدر والا'
] as const;

export interface Phase4Vehicle {
  reg: string;
  model?: string;
  capacity?: number;
  regExpiry?: string;
  routePermitExpiry?: string;
  fitnessExpiry?: string;
}

export interface Phase4Driver {
  name: string;
  phone?: string;
  licenseExpiry?: string;
}

const OPEN_ORDER_STATUSES = ['new', 'assigned', 'loaded', 'dispatched'];
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const money = (n: number) => `PKR ${Math.round(n).toLocaleString('en-US')}`;

export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return dateIso.slice(0, 10);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number | null {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00.000Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

const isOpenOrder = (o: MunshiOrder) => !o._deleted && OPEN_ORDER_STATUSES.includes(o.status);
const isOpenBranchOrder = (o: MunshiBranchOrderSummary) =>
  !/(delivered|cancel|complete|closed|done)/i.test(o.status || '');

function partyList(
  input?: MunshiPartyContactsSnapshot | MunshiPartyContactSummary[] | null
): MunshiPartyContactSummary[] {
  if (!input) return [];
  return Array.isArray(input) ? input : input.head || [];
}

// ---------------------------------------------------------------------------
// Document & quality watch (also used inside the briefing)
// ---------------------------------------------------------------------------

export interface DocumentAlert {
  id: string;
  kind: 'expiry_expired' | 'expiry_soon' | 'missing_field';
  severity: 'high' | 'medium' | 'low';
  message: string;
  ref?: string;
  daysLeft?: number;
}

export interface DocumentQualityWatch {
  permission: MunshiPermissionLevel;
  readOnly: true;
  alerts: DocumentAlert[];
  expiredCount: number;
  expiringSoonCount: number;
  missingFieldCount: number;
}

export function documentQualityWatch(input: {
  vehicles?: Phase4Vehicle[];
  drivers?: Phase4Driver[];
  orders?: MunshiOrder[];
  date?: string;
}): DocumentQualityWatch {
  const date = (input.date || new Date().toISOString()).slice(0, 10);
  const alerts: DocumentAlert[] = [];
  const checkExpiry = (label: string, expiry: string | undefined, ref: string) => {
    if (!expiry) return;
    const days = daysBetween(date, expiry);
    if (days === null) return;
    if (days < 0) {
      alerts.push({
        id: `doc_expired_${ref}_${label}`,
        kind: 'expiry_expired',
        severity: 'high',
        message: `${ref} ${label} expired ${Math.abs(days)} day(s) ago (${expiry.slice(0, 10)}). Renew before dispatch.`,
        ref,
        daysLeft: days
      });
    } else if (days <= 30) {
      alerts.push({
        id: `doc_soon_${ref}_${label}`,
        kind: 'expiry_soon',
        severity: days <= 7 ? 'high' : 'medium',
        message: `${ref} ${label} expires in ${days} day(s) (${expiry.slice(0, 10)}).`,
        ref,
        daysLeft: days
      });
    }
  };

  for (const v of input.vehicles || []) {
    checkExpiry('registration', v.regExpiry, v.reg);
    checkExpiry('route permit', v.routePermitExpiry, v.reg);
    checkExpiry('fitness', v.fitnessExpiry, v.reg);
  }
  for (const d of input.drivers || []) {
    checkExpiry('licence', d.licenseExpiry, d.name);
  }
  for (const o of (input.orders || []).filter(isOpenOrder)) {
    const missing: string[] = [];
    if (!o.partyPhone?.trim()) missing.push('partyPhone');
    if (!o.vehicleNo?.trim()) missing.push('vehicle');
    if (!o.driverName?.trim()) missing.push('driver');
    if (!o.goodsDescription?.trim()) missing.push('goods');
    if (!o.estimatedFreight || o.estimatedFreight <= 0) missing.push('freight');
    if (missing.length > 0) {
      alerts.push({
        id: `doc_missing_${o.id}`,
        kind: 'missing_field',
        severity: missing.length >= 3 ? 'medium' : 'low',
        message: `Order ${o.orderNo} (${o.origin} → ${o.destination}) is missing: ${missing.join(', ')}.`,
        ref: o.orderNo
      });
    }
  }
  alerts.sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
  return {
    permission: 'green',
    readOnly: true,
    alerts,
    expiredCount: alerts.filter((a) => a.kind === 'expiry_expired').length,
    expiringSoonCount: alerts.filter((a) => a.kind === 'expiry_soon').length,
    missingFieldCount: alerts.filter((a) => a.kind === 'missing_field').length
  };
}

// ---------------------------------------------------------------------------
// Daily briefing (morning / evening)
// ---------------------------------------------------------------------------

export interface BriefingSection {
  id: string;
  title: string;
  lines: string[];
  count?: number;
}

export interface DailyBriefing {
  slot: 'morning' | 'evening';
  date: string;
  lang: Phase4Lang;
  permission: MunshiPermissionLevel;
  sections: BriefingSection[];
  summaryText: string;
  counts: {
    todayPickups: number;
    tomorrowPickups: number;
    openOrders: number;
    deliveredOrders: number;
    pendingOrders: number;
    overdueParties: number;
    documentAlerts: number;
  };
  advancePending: number;
  balancePending: number;
  totalReceivable: number;
}

const L = {
  en: {
    morning: 'Morning Briefing — Warraich Goods Transport Company',
    evening: 'Evening Closing — Warraich Goods Transport Company',
    date: 'Date',
    pickups: 'Pickups',
    today: 'Today',
    tomorrow: 'Tomorrow',
    orders: 'Orders',
    open: 'Open',
    delivered: 'Delivered',
    pending: 'Pending (not yet dispatched)',
    money: 'Advance / Balance',
    advancePending: 'Advance still to collect on open orders',
    balancePending: 'Balance pending on delivered orders',
    parties: 'Overdue / reminder parties',
    receivables: 'Receivables',
    totalReceivable: 'Total receivable',
    documents: 'Document expiries (expired / within 30 days)',
    road: 'Road / fog',
    roadFallback: 'No verified road update cached. Confirm motorway status with NHMP 130 before dispatch.',
    none: 'None',
    tasks: 'Open tasks / due reminders'
  },
  ur: {
    morning: 'صبح کی بریفنگ — وڑائچ گڈز ٹرانسپورٹ کمپنی',
    evening: 'شام کا حساب — وڑائچ گڈز ٹرانسپورٹ کمپنی',
    date: 'تاریخ',
    pickups: 'پک اپ',
    today: 'آج',
    tomorrow: 'کل',
    orders: 'آرڈرز',
    open: 'کھلے',
    delivered: 'ڈیلیور',
    pending: 'باقی (ابھی روانہ نہیں)',
    money: 'ایڈوانس / بقایا',
    advancePending: 'کھلے آرڈرز پر وصول طلب ایڈوانس',
    balancePending: 'ڈیلیور آرڈرز پر بقایا رقم',
    parties: 'بقایا / یاددہانی والی پارٹیاں',
    receivables: 'وصولیاں',
    totalReceivable: 'کل وصول طلب',
    documents: 'دستاویزات (ختم شدہ / 30 دن کے اندر)',
    road: 'سڑک / دھند',
    roadFallback: 'کوئی تصدیق شدہ سڑک اپڈیٹ محفوظ نہیں۔ روانگی سے پہلے NHMP 130 سے تصدیق کریں۔',
    none: 'کوئی نہیں',
    tasks: 'کھلے کام / یاددہانیاں'
  },
  roman: {
    morning: 'Subah ki Briefing — Warraich Goods Transport Company',
    evening: 'Shaam ka Hisab — Warraich Goods Transport Company',
    date: 'Tareekh',
    pickups: 'Pickups',
    today: 'Aaj',
    tomorrow: 'Kal',
    orders: 'Orders',
    open: 'Khulay',
    delivered: 'Delivered',
    pending: 'Pending (abhi dispatch nahi)',
    money: 'Advance / Baqaya',
    advancePending: 'Khulay orders par advance lena baqi',
    balancePending: 'Delivered orders par balance baqi',
    parties: 'Overdue / reminder parties',
    receivables: 'Wasooliyan',
    totalReceivable: 'Total lene hain',
    documents: 'Documents (expired / 30 din ke andar)',
    road: 'Road / dhund',
    roadFallback: 'Koi verified road update cached nahi. Dispatch se pehle NHMP 130 se confirm karein.',
    none: 'Koi nahi',
    tasks: 'Khulay kaam / reminders'
  }
} as const;

export function buildDailyBriefing(input: {
  slot: 'morning' | 'evening';
  date?: string;
  orders: MunshiOrder[];
  tasks?: MunshiTask[];
  khata?: MunshiKhataSnapshot | null;
  partyContacts?: MunshiPartyContactsSnapshot | MunshiPartyContactSummary[] | null;
  branchRegisters?: MunshiBranchRegistersSnapshot | null;
  vehicles?: Phase4Vehicle[];
  drivers?: Phase4Driver[];
  roadStatusText?: string;
  lang?: Phase4Lang;
}): DailyBriefing {
  const lang = input.lang || 'en';
  const t = L[lang];
  const date = (input.date || new Date().toISOString()).slice(0, 10);
  const tomorrow = addDaysIso(date, 1);
  const orders = (input.orders || []).filter((o) => !o._deleted);
  const open = orders.filter(isOpenOrder);
  const delivered = orders.filter((o) => o.status === 'delivered');
  const pending = open.filter((o) => o.status === 'new' || o.status === 'assigned');
  const todayPickups = open.filter((o) => o.pickupDate?.slice(0, 10) === date);
  const tomorrowPickups = open.filter((o) => o.pickupDate?.slice(0, 10) === tomorrow);
  const branchOpen = (input.branchRegisters?.orders || []).filter(isOpenBranchOrder);
  const branchToday = branchOpen.filter((o) => o.date?.slice(0, 10) === date);

  // Advance pending = freight not yet covered by advance on open orders
  // where advance is short of the usual expectation is guardian territory;
  // here report the plain uncovered amount, capped per order at freight.
  const advancePending = open.reduce(
    (sum, o) => sum + Math.max(0, (o.estimatedFreight || 0) - (o.advance || 0)),
    0
  );
  const balancePending = delivered.reduce(
    (sum, o) => sum + Math.max(0, (o.estimatedFreight || 0) - (o.advance || 0)),
    0
  );

  const parties = partyList(input.partyContacts);
  const overdue = parties.filter((p) => p.isOverdue || p.isReminderDue);
  const khata = input.khata || null;
  const receivableParties = (khata?.parties || []).filter((p) => p.status === 'get' && p.balance > 0);
  const totalReceivable = khata?.totalReceivable ?? receivableParties.reduce((s, p) => s + p.balance, 0);

  const docs = documentQualityWatch({
    vehicles: input.vehicles,
    drivers: input.drivers,
    orders,
    date
  });
  const expiryAlerts = docs.alerts.filter((a) => a.kind !== 'missing_field');

  const openTasks = (input.tasks || []).filter((x) => !x._deleted && x.status === 'open');
  const dueReminders = openTasks.filter(
    (x) => x.isReminder && x.dueAt && x.dueAt.slice(0, 10) <= tomorrow
  );

  const pickupLine = (o: MunshiOrder) =>
    `• ${o.orderNo} ${o.partyName}: ${o.origin} → ${o.destination}${o.goodsDescription ? ` (${o.goodsDescription})` : ''}`;
  const cap = (lines: string[], n = 6) =>
    lines.length > n ? [...lines.slice(0, n), `• … +${lines.length - n}`] : lines;

  const sections: BriefingSection[] = [
    {
      id: 'pickups',
      title: t.pickups,
      count: todayPickups.length + tomorrowPickups.length,
      lines: cap([
        `${t.today}: ${todayPickups.length + branchToday.length}`,
        ...todayPickups.map(pickupLine),
        ...branchToday.map((o) => `• ${o.customerName}: ${o.pickupLocation} → ${o.dropoffLocation} (${o.branchLabel})`),
        `${t.tomorrow}: ${tomorrowPickups.length}`,
        ...tomorrowPickups.map(pickupLine)
      ])
    },
    {
      id: 'orders',
      title: t.orders,
      count: open.length,
      lines: [
        `${t.open}: ${open.length}`,
        `${t.delivered}: ${delivered.length}`,
        `${t.pending}: ${pending.length}`
      ]
    },
    {
      id: 'money',
      title: t.money,
      lines: [
        `${t.advancePending}: ${money(advancePending)}`,
        `${t.balancePending}: ${money(balancePending)}`
      ]
    },
    {
      id: 'parties',
      title: t.parties,
      count: overdue.length,
      lines: overdue.length
        ? cap(overdue.map((p) => `• ${p.name} — ${p.daysSinceLastOrder} din, last freight ${money(p.lastFreight || 0)}`))
        : [`• ${t.none}`]
    },
    {
      id: 'receivables',
      title: t.receivables,
      count: receivableParties.length,
      lines: cap([
        `${t.totalReceivable}: ${money(totalReceivable)}`,
        ...receivableParties
          .slice()
          .sort((a, b) => b.balance - a.balance)
          .map((p) => `• ${p.name}: ${money(p.balance)}`)
      ])
    },
    {
      id: 'documents',
      title: t.documents,
      count: expiryAlerts.length,
      lines: expiryAlerts.length ? cap(expiryAlerts.map((a) => `• ${a.message}`)) : [`• ${t.none}`]
    },
    {
      id: 'tasks',
      title: t.tasks,
      count: openTasks.length,
      lines: cap([
        `${t.open}: ${openTasks.length}`,
        ...dueReminders.map((x) => `• ${x.title}${x.dueAt ? ` (${x.dueAt.slice(0, 16).replace('T', ' ')})` : ''}`)
      ])
    },
    {
      id: 'road',
      title: t.road,
      lines: [input.roadStatusText?.trim() || t.roadFallback]
    }
  ];

  const heading = input.slot === 'morning' ? t.morning : t.evening;
  const summaryText = [
    heading,
    `${t.date}: ${date}`,
    ...sections.flatMap((s) => [`— ${s.title}`, ...s.lines])
  ].join('\n');

  return {
    slot: input.slot,
    date,
    lang,
    permission: 'green',
    sections,
    summaryText,
    counts: {
      todayPickups: todayPickups.length + branchToday.length,
      tomorrowPickups: tomorrowPickups.length,
      openOrders: open.length,
      deliveredOrders: delivered.length,
      pendingOrders: pending.length,
      overdueParties: overdue.length,
      documentAlerts: expiryAlerts.length
    },
    advancePending,
    balancePending,
    totalReceivable
  };
}

// ---------------------------------------------------------------------------
// Backhaul matcher (yellow drafts, never sent)
// ---------------------------------------------------------------------------

export interface BackhaulMatch {
  id: string;
  source: 'order' | 'branch_order' | 'party_contact';
  partyName: string;
  partyPhone: string;
  origin: string;
  destination: string;
  goods: string;
  freight: number;
  pickupDate: string;
  score: number;
  reasons: string[];
  draft: string;
  permission: MunshiPermissionLevel;
}

function cityMatch(city: string, target: string): 'exact' | 'contains' | null {
  const a = norm(city);
  const b = norm(target);
  if (!a || !b) return null;
  if (a === b) return 'exact';
  if (a.includes(b) || b.includes(a)) return 'contains';
  return null;
}

function nearbyDestination(destination: string): { city: string; kind: 'exact' | 'contains' } | null {
  for (const city of BACKHAUL_NEARBY_CITIES) {
    const kind = cityMatch(destination, city);
    if (kind) return { city, kind };
  }
  return null;
}

function parseWeightTonnes(weight: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(kg|kilo|ton|tons|mann|man)?/i.exec(String(weight || ''));
  if (!m) return null;
  const value = Number(m[1]);
  if (!value) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'kg' || unit === 'kilo') return value / 1000;
  if (unit === 'mann' || unit === 'man') return (value * 40) / 1000;
  return value; // assume tonnes when unit is ton or unstated large freight weight
}

export function matchBackhaul(input: {
  emptyCity: string;
  date?: string;
  vehicleCapacity?: number; // tonnes
  orders: MunshiOrder[];
  branchOrders?: MunshiBranchOrderSummary[];
  branchRegisters?: MunshiBranchRegistersSnapshot | null;
  partyContacts?: MunshiPartyContactsSnapshot | MunshiPartyContactSummary[] | null;
}): BackhaulMatch[] {
  const emptyCity = String(input.emptyCity || '').trim();
  if (!emptyCity) return [];
  const date = (input.date || new Date().toISOString()).slice(0, 10);
  const tomorrow = addDaysIso(date, 1);
  const matches: BackhaulMatch[] = [];

  const consider = (candidate: Omit<BackhaulMatch, 'score' | 'reasons' | 'draft' | 'permission'> & { weight?: string; bonus?: number; bonusReason?: string }) => {
    const dest = nearbyDestination(candidate.destination);
    if (!dest) return;
    const originKind = cityMatch(candidate.origin, emptyCity);
    if (!originKind) return;
    const reasons: string[] = [];
    let score = 0;
    if (norm(dest.city) === 'samundri' && dest.kind === 'exact') {
      score += 40;
      reasons.push('Destination is Samundri (home base)');
    } else if (dest.kind === 'exact') {
      score += 30;
      reasons.push(`Destination ${dest.city} is a named nearby city`);
    } else {
      score += 20;
      reasons.push(`Destination matches nearby city ${dest.city}`);
    }
    if (originKind === 'exact') {
      score += 40;
      reasons.push(`Pickup is in ${emptyCity}, where the vehicle is empty`);
    } else {
      score += 25;
      reasons.push(`Pickup ${candidate.origin} matches empty city ${emptyCity}`);
    }
    const pickup = candidate.pickupDate?.slice(0, 10);
    if (pickup === date) {
      score += 10;
      reasons.push('Pickup is today');
    } else if (pickup === tomorrow) {
      score += 5;
      reasons.push('Pickup is tomorrow');
    }
    if (input.vehicleCapacity && candidate.weight) {
      const tonnes = parseWeightTonnes(candidate.weight);
      if (tonnes !== null) {
        if (tonnes <= input.vehicleCapacity) {
          score += 10;
          reasons.push(`Weight ${candidate.weight} fits ${input.vehicleCapacity} ton capacity`);
        } else {
          score -= 20;
          reasons.push(`Weight ${candidate.weight} may exceed ${input.vehicleCapacity} ton capacity`);
        }
      }
    }
    if (candidate.freight > 0) {
      score += 5;
      reasons.push(`Freight ${money(candidate.freight)}`);
    }
    if (candidate.bonus) {
      score += candidate.bonus;
      if (candidate.bonusReason) reasons.push(candidate.bonusReason);
    }
    const draft =
      `Assalam o Alaikum ${candidate.partyName} sahib, Warraich Goods Transport Company Samundri se rabta kar rahe hain. ` +
      `Hamari gaari ${emptyCity} mein khaali hai aur ${candidate.origin} se ${candidate.destination} ke liye load le sakti hai` +
      `${candidate.goods ? ` (${candidate.goods})` : ''}. Agar aap ka maal tayyar hai to barah-e-karam tafseel aur waqt bata dein, hum munasib rate par booking kar dein ge. Shukriya.`;
    const { weight: _weight, bonus: _bonus, bonusReason: _bonusReason, ...rest } = candidate;
    matches.push({ ...rest, score, reasons, draft, permission: 'yellow' });
  };

  for (const o of (input.orders || []).filter(isOpenOrder)) {
    consider({
      id: `backhaul_order_${o.id}`,
      source: 'order',
      partyName: o.partyName,
      partyPhone: o.partyPhone || '',
      origin: o.origin,
      destination: o.destination,
      goods: o.goodsDescription || '',
      freight: o.estimatedFreight || 0,
      pickupDate: o.pickupDate || '',
      weight: o.weight
    });
  }
  const branchOrders = input.branchOrders || input.branchRegisters?.orders || [];
  for (const o of branchOrders.filter(isOpenBranchOrder)) {
    consider({
      id: `backhaul_branch_${o.id}`,
      source: 'branch_order',
      partyName: o.customerName,
      partyPhone: o.customerMobile || '',
      origin: o.pickupLocation,
      destination: o.dropoffLocation,
      goods: o.goodsType || '',
      freight: o.estimateFare || 0,
      pickupDate: o.date || '',
      weight: o.weight
    });
  }
  for (const p of partyList(input.partyContacts)) {
    consider({
      id: `backhaul_party_${p.id}`,
      source: 'party_contact',
      partyName: p.name,
      partyPhone: p.phone || '',
      origin: p.fromCity,
      destination: p.toCity,
      goods: p.itemName || '',
      freight: p.lastFreight || 0,
      pickupDate: p.nextReminderDate || '',
      weight: p.weight,
      bonus: p.isOverdue || p.isReminderDue ? 8 : 0,
      bonusReason: p.isOverdue || p.isReminderDue ? 'Party is overdue / reminder due for a new order' : undefined
    });
  }

  return matches.sort((a, b) => b.score - a.score || b.freight - a.freight);
}

// ---------------------------------------------------------------------------
// Party follow-up radar (yellow drafts, never auto-sent)
// ---------------------------------------------------------------------------

export interface PartyFollowup {
  partyId: string;
  name: string;
  phone: string;
  score: number;
  reasons: string[];
  balance: number;
  lastFreight: number;
  daysSinceLastOrder: number;
  draft: string;
  permission: MunshiPermissionLevel;
}

export function partyFollowupRadar(
  partyContacts: MunshiPartyContactsSnapshot | MunshiPartyContactSummary[] | null | undefined,
  khata?: MunshiKhataSnapshot | null,
  limit = 10
): PartyFollowup[] {
  const balances = new Map<string, number>();
  for (const p of khata?.parties || []) {
    if (p.status === 'get' && p.balance > 0) balances.set(norm(p.name), p.balance);
  }
  const ranked = partyList(partyContacts).map((p) => {
    const reasons: string[] = [];
    let score = 0;
    if (p.isOverdue) {
      score += 40 + Math.min(20, Math.max(0, p.daysSinceLastOrder - (p.overdueDaysThreshold || 0)));
      reasons.push(`Overdue: ${p.daysSinceLastOrder} days since last order`);
    }
    if (p.isReminderDue) {
      score += 25;
      reasons.push(`Reminder due (${p.nextReminderDate || 'today'})`);
    }
    const balance = balances.get(norm(p.name)) || 0;
    if (balance > 0) {
      score += 20 + Math.min(15, Math.floor(balance / 50000));
      reasons.push(`Receivable balance ${money(balance)}`);
    }
    if (p.lastFreight > 0) {
      score += Math.min(10, Math.floor(p.lastFreight / 50000));
      reasons.push(`Last freight ${money(p.lastFreight)} (${p.fromCity} → ${p.toCity})`);
    }
    const balanceLine = balance > 0 ? ` Aap ke khaate mein ${money(balance)} baqaya bhi hai, us ki adaigi ki tafseel bhi bata dein.` : '';
    const draft =
      `Assalam o Alaikum ${p.name} sahib, Warraich Goods Transport Company Samundri se rabta kar rahe hain. ` +
      `Aakhri order ko ${p.daysSinceLastOrder} din ho gaye hain${p.itemName ? ` (${p.itemName}, ${p.fromCity} se ${p.toCity})` : ''}. ` +
      `Agar naya load tayyar hai to barah-e-karam bata dein, hum gaari arrange kar dein ge.${balanceLine} Shukriya.`;
    return {
      partyId: p.id,
      name: p.name,
      phone: p.phone || '',
      score,
      reasons,
      balance,
      lastFreight: p.lastFreight || 0,
      daysSinceLastOrder: p.daysSinceLastOrder || 0,
      draft,
      permission: 'yellow' as MunshiPermissionLevel
    };
  });
  return ranked
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || b.balance - a.balance)
    .slice(0, Math.max(0, limit));
}

// ---------------------------------------------------------------------------
// Rate & khata guardian (read-only alerts; red actions blocked)
// ---------------------------------------------------------------------------

export interface GuardianAlert {
  id: string;
  kind:
    | 'advance_missing'
    | 'advance_low'
    | 'balance_pending_delivered'
    | 'receivable_party'
    | 'duplicate_expense'
    | 'unusual_expense';
  severity: 'high' | 'medium' | 'low';
  message: string;
  ref?: string;
  amount?: number;
}

export const PHASE4_BLOCKED_RED_ACTIONS = [
  'Sending any customer message without owner approval',
  'Editing or deleting khata entries, bills or expenses',
  'Changing freight rates or marking balances paid',
  'Deleting orders, bilties or party contacts',
  'Publishing anything public (website / social) from daily-work data'
] as const;

export function rateKhataGuardian(input: {
  orders: MunshiOrder[];
  khata?: MunshiKhataSnapshot | null;
}): {
  permission: MunshiPermissionLevel;
  readOnly: true;
  alerts: GuardianAlert[];
  blockedRedActions: string[];
} {
  const alerts: GuardianAlert[] = [];
  const orders = (input.orders || []).filter((o) => !o._deleted);

  for (const o of orders.filter(isOpenOrder)) {
    if (!o.estimatedFreight || o.estimatedFreight <= 0) continue;
    if (!o.advance || o.advance <= 0) {
      alerts.push({
        id: `guard_adv_missing_${o.id}`,
        kind: 'advance_missing',
        severity: 'high',
        message: `Order ${o.orderNo} (${o.partyName}, ${o.origin} → ${o.destination}) has no advance against freight ${money(o.estimatedFreight)}.`,
        ref: o.orderNo,
        amount: o.estimatedFreight
      });
    } else if (o.advance < o.estimatedFreight * 0.2) {
      alerts.push({
        id: `guard_adv_low_${o.id}`,
        kind: 'advance_low',
        severity: 'medium',
        message: `Order ${o.orderNo} advance ${money(o.advance)} is below 20% of freight ${money(o.estimatedFreight)}.`,
        ref: o.orderNo,
        amount: o.advance
      });
    }
  }
  for (const o of orders.filter((x) => x.status === 'delivered')) {
    const balance = (o.estimatedFreight || 0) - (o.advance || 0);
    if (balance > 0) {
      alerts.push({
        id: `guard_balance_${o.id}`,
        kind: 'balance_pending_delivered',
        severity: 'high',
        message: `Delivered order ${o.orderNo} (${o.partyName}) still has balance ${money(balance)} pending.`,
        ref: o.orderNo,
        amount: balance
      });
    }
  }

  const khata = input.khata || null;
  for (const p of (khata?.parties || []).filter((x) => x.status === 'get' && x.balance > 0)) {
    alerts.push({
      id: `guard_receivable_${p.id}`,
      kind: 'receivable_party',
      severity: p.balance >= 100000 ? 'high' : 'medium',
      message: `${p.name} (${p.kind}) receivable balance ${money(p.balance)}.`,
      ref: p.name,
      amount: p.balance
    });
  }

  const expenses = khata?.recentExpenses || [];
  const seen = new Map<string, number>();
  for (const e of expenses) {
    const key = `${e.date?.slice(0, 10)}|${e.amount}|${norm(e.category)}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      const [date, amount, category] = key.split('|');
      alerts.push({
        id: `guard_dup_expense_${key}`,
        kind: 'duplicate_expense',
        severity: 'medium',
        message: `Possible duplicate expense: ${count} × ${money(Number(amount))} (${category}) on ${date}. Check before paying again.`,
        amount: Number(amount)
      });
    }
  }

  const byCategory = new Map<string, number[]>();
  for (const e of expenses) {
    const list = byCategory.get(norm(e.category)) || [];
    list.push(e.amount);
    byCategory.set(norm(e.category), list);
  }
  for (const [category, amounts] of byCategory) {
    if (amounts.length < 4) continue; // not enough data for a median baseline
    const sorted = amounts.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    if (median <= 0) continue;
    for (const amount of amounts) {
      if (amount > median * 3) {
        alerts.push({
          id: `guard_unusual_${category}_${amount}`,
          kind: 'unusual_expense',
          severity: 'medium',
          message: `Unusual ${category} expense ${money(amount)} is over 3× the category median ${money(median)}. Verify receipt.`,
          amount
        });
      }
    }
  }

  const severityRank = { high: 0, medium: 1, low: 2 } as const;
  alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || (b.amount || 0) - (a.amount || 0));
  return {
    permission: 'green',
    readOnly: true,
    alerts,
    blockedRedActions: [...PHASE4_BLOCKED_RED_ACTIONS]
  };
}

// ---------------------------------------------------------------------------
// Approval drafts + audit helpers
// ---------------------------------------------------------------------------

let draftCounter = 0;
const defaultId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${(++draftCounter).toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export function approvalDraftsFromPhase4(input: {
  backhaul?: BackhaulMatch[];
  party?: PartyFollowup[];
  nowIso?: string;
  idFactory?: (prefix: string) => string;
}): MunshiApprovalItem[] {
  const now = input.nowIso || new Date().toISOString();
  const makeId = input.idFactory || defaultId;
  const items: MunshiApprovalItem[] = [];
  for (const m of input.backhaul || []) {
    items.push({
      id: makeId('appr'),
      kind: 'customer_followup',
      title: `Backhaul draft — ${m.partyName} (${m.origin} → ${m.destination})`,
      body: m.draft,
      sourceJobId: 'job_backhaul_matcher',
      status: 'pending',
      createdAt: now,
      updatedAt: now
    });
  }
  for (const p of input.party || []) {
    items.push({
      id: makeId('appr'),
      kind: 'customer_followup',
      title: `Party follow-up draft — ${p.name}`,
      body: p.draft,
      sourceJobId: 'job_party_followup',
      status: 'pending',
      createdAt: now,
      updatedAt: now
    });
  }
  return items;
}

export function phase4AuditEntries(
  items: MunshiApprovalItem[],
  nowIso?: string,
  idFactory?: (prefix: string) => string
): MunshiAuditEntry[] {
  const makeId = idFactory || defaultId;
  return items.map((item) =>
    createAuditEntry(
      {
        actor: 'munshi',
        action: 'approval_draft_queued',
        relatedId: item.id,
        result: 'info',
        detail: `${item.title} queued for owner approval (source ${item.sourceJobId || 'phase4'}). Nothing was sent.`
      },
      makeId('audit'),
      nowIso
    )
  );
}
