import { collection, getDocs, setDoc, doc } from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID,
  verifyEmailVerifiedOwner
} from './authUtils';
import { getPakistanDateKey } from './dateUtils';
import type { Language } from '../types';

export interface PartyContact {
  id: string;
  branchId: string;
  name: string;
  phone: string;
  itemName: string;
  weight: string;
  fromCity: string;
  toCity: string;
  lastFreight: number;
  lastOrderDate: string; // YYYY-MM-DD
  nextReminderDate?: string; // YYYY-MM-DD
  overdueDaysThreshold: number;
  notes?: string;
  linkedReminderId?: string;
  createdAt: string;
  updatedAt: number;
  _deleted?: boolean;
}

export interface PartyContactInput {
  id?: string;
  name: string;
  phone?: string;
  itemName?: string;
  weight?: string;
  fromCity?: string;
  toCity?: string;
  lastFreight?: number;
  lastOrderDate?: string;
  nextReminderDate?: string;
  overdueDaysThreshold?: number;
  notes?: string;
  linkedReminderId?: string;
}

export interface PartyContactBiltyPrefill {
  branchId: string;
  partyName: string;
  partyPhone: string;
  itemName: string;
  weight: string;
  fromCity: string;
  toCity: string;
  lastFreight: number;
}

export const PARTY_CONTACTS_UPDATED_EVENT = 'driverdost:party_contacts_updated';
export const DEFAULT_PARTY_OVERDUE_DAYS = 14;

function storageKey(branchId: string): string {
  const clean = String(branchId || DEFAULT_HEAD_OFFICE_BRANCH_ID).trim() || DEFAULT_HEAD_OFFICE_BRANCH_ID;
  return `dd_party_contacts_v1_${clean}`;
}

export function normalizePartyPhoneDigits(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizePartyNameKey(name?: string | null): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function generatePartyContactId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `pc_${Date.now().toString(36)}_${rand}`;
}

export function isValidPartyContactId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function readRawList(branchId: string): PartyContact[] {
  try {
    const raw = localStorage.getItem(storageKey(branchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRawList(branchId: string, list: PartyContact[]): void {
  try {
    localStorage.setItem(storageKey(branchId), JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PARTY_CONTACTS_UPDATED_EVENT, { detail: { branchId } })
    );
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function getAllPartyContactsRaw(branchId: string): PartyContact[] {
  return readRawList(branchId);
}

export function getDaysSinceDate(dateStr?: string, todayStr: string = getPakistanDateKey()): number {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return -1;
  const a = Date.parse(`${dateStr}T00:00:00Z`);
  const b = Date.parse(`${todayStr}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return -1;
  return Math.max(0, Math.floor((b - a) / 86_400_000));
}

export function isPartyOverdue(
  contact: PartyContact,
  todayStr: string = getPakistanDateKey()
): boolean {
  if (contact._deleted) return false;
  const days = getDaysSinceDate(contact.lastOrderDate, todayStr);
  if (days < 0) return false;
  const threshold = Math.max(1, Number(contact.overdueDaysThreshold) || DEFAULT_PARTY_OVERDUE_DAYS);
  return days >= threshold;
}

export function isPartyReminderDue(
  contact: PartyContact,
  todayStr: string = getPakistanDateKey()
): boolean {
  if (contact._deleted) return false;
  if (!contact.nextReminderDate || !/^\d{4}-\d{2}-\d{2}$/.test(contact.nextReminderDate)) return false;
  return contact.nextReminderDate <= todayStr;
}

export function getPartyContacts(branchId: string): PartyContact[] {
  const today = getPakistanDateKey();
  return readRawList(branchId)
    .filter((c) => !c._deleted)
    .sort((a, b) => {
      const aDue = isPartyReminderDue(a, today) ? 1 : 0;
      const bDue = isPartyReminderDue(b, today) ? 1 : 0;
      if (aDue !== bDue) return bDue - aDue;
      const aOver = isPartyOverdue(a, today) ? 1 : 0;
      const bOver = isPartyOverdue(b, today) ? 1 : 0;
      if (aOver !== bOver) return bOver - aOver;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
}

export function findMatchingPartyContact(
  branchId: string,
  phone?: string,
  name?: string
): PartyContact | undefined {
  const active = readRawList(branchId).filter((c) => !c._deleted);
  const phoneKey = normalizePartyPhoneDigits(phone);
  if (phoneKey.length >= 7) {
    const byPhone = active.find((c) => normalizePartyPhoneDigits(c.phone) === phoneKey);
    if (byPhone) return byPhone;
  }
  const nameKey = normalizePartyNameKey(name);
  if (nameKey) {
    return active.find((c) => normalizePartyNameKey(c.name) === nameKey);
  }
  return undefined;
}

export async function syncPartyContactToFirestore(
  branchId: string,
  contact: PartyContact
): Promise<boolean> {
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (!isValidPartyContactId(contact.id)) return false;
  try {
    const ref = doc(db, 'branches', branchId, 'partyContacts', contact.id);
    await setDoc(
      ref,
      stripUndefined({
        ...contact,
        branchId,
        _deleted: contact._deleted === true
      }),
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn(`[PartyContacts] sync warning (${branchId}/${contact.id}):`, err);
    return false;
  }
}

export async function fetchPartyContactsFromFirestore(branchId: string): Promise<PartyContact[]> {
  if (!db || !auth.currentUser || !branchId) return getPartyContacts(branchId);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return getPartyContacts(branchId);
  try {
    const snap = await getDocs(collection(db, 'branches', branchId, 'partyContacts'));
    const localList = readRawList(branchId);
    const byId = new Map<string, PartyContact>();
    for (const item of localList) {
      byId.set(item.id, item);
    }
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<PartyContact>;
      if (!data || !docSnap.id) return;
      const incoming: PartyContact = {
        id: String(data.id || docSnap.id),
        branchId,
        name: String(data.name || ''),
        phone: String(data.phone || ''),
        itemName: String(data.itemName || ''),
        weight: String(data.weight || ''),
        fromCity: String(data.fromCity || ''),
        toCity: String(data.toCity || ''),
        lastFreight: Math.max(0, Number(data.lastFreight) || 0),
        lastOrderDate: String(data.lastOrderDate || getPakistanDateKey()),
        nextReminderDate: data.nextReminderDate ? String(data.nextReminderDate) : undefined,
        overdueDaysThreshold: Math.max(
          1,
          Number(data.overdueDaysThreshold) || DEFAULT_PARTY_OVERDUE_DAYS
        ),
        notes: data.notes ? String(data.notes) : undefined,
        linkedReminderId: data.linkedReminderId ? String(data.linkedReminderId) : undefined,
        createdAt: String(data.createdAt || new Date().toISOString()),
        updatedAt: Number(data.updatedAt) || 0,
        _deleted: data._deleted === true
      };
      const existing = byId.get(incoming.id);
      if (!existing || incoming.updatedAt >= (existing.updatedAt || 0)) {
        byId.set(incoming.id, incoming);
      }
    });
    const merged = Array.from(byId.values());
    writeRawList(branchId, merged);
    return getPartyContacts(branchId);
  } catch (err) {
    console.warn(`[PartyContacts] fetch warning (${branchId}):`, err);
    return getPartyContacts(branchId);
  }
}

async function syncReminderWithMunshiIfOwner(
  contact: PartyContact,
  prevReminderDate?: string
): Promise<string | undefined> {
  if (!verifyEmailVerifiedOwner(auth.currentUser)) {
    return contact.linkedReminderId;
  }
  const nextDate = contact.nextReminderDate?.trim() || '';
  if (!nextDate && !contact.linkedReminderId) return undefined;

  try {
    const munshiStore = await import('../munshi/store');
    const tasks = munshiStore.loadMunshiTasks();
    const existingTask = contact.linkedReminderId
      ? tasks.find((t) => t.id === contact.linkedReminderId)
      : undefined;

    if (!nextDate) {
      if (existingTask && !existingTask._deleted) {
        munshiStore.upsertMunshiTask({
          ...existingTask,
          status: 'done',
          updatedAt: new Date().toISOString()
        });
      }
      return contact.linkedReminderId;
    }

    if (prevReminderDate === nextDate && existingTask && existingTask.status === 'open') {
      return existingTask.id;
    }

    const branchTag =
      contact.branchId === WARRAICH_MINI_MAZDA_BRANCH_ID
        ? 'Warraich Mini Mazda'
        : 'Warraich Goods';
    const route = [contact.fromCity, contact.toCity].filter(Boolean).join(' → ');
    const notesParts = [
      `Branch: ${branchTag}`,
      contact.phone ? `Phone: ${contact.phone}` : '',
      contact.itemName ? `Item: ${contact.itemName}` : '',
      contact.weight ? `Weight: ${contact.weight}` : '',
      route ? `Route: ${route}` : '',
      contact.lastFreight > 0 ? `Last Freight: Rs ${contact.lastFreight.toLocaleString('en-PK')}` : '',
      contact.notes ? `Notes: ${contact.notes}` : ''
    ].filter(Boolean);

    const nowIso = new Date().toISOString();
    const saved = munshiStore.upsertMunshiTask({
      id: existingTask?.id || `task_pc_${contact.id}`,
      title: `Order follow-up: ${contact.name}${route ? ` (${route})` : ''}`,
      category: 'followup',
      priority: 'normal',
      isReminder: true,
      dueAt: `${nextDate}T09:00`,
      remindAt: `${nextDate}T09:00`,
      notified: false,
      status: 'open',
      notes: notesParts.join(' | '),
      createdAt: existingTask?.createdAt || nowIso,
      updatedAt: nowIso
    });
    return saved.id;
  } catch {
    return contact.linkedReminderId;
  }
}

export function upsertPartyContact(
  branchId: string,
  input: PartyContactInput,
  options?: { skipFirestore?: boolean; skipReminderSync?: boolean }
): PartyContact {
  const list = readRawList(branchId);
  const existing =
    (input.id ? list.find((c) => c.id === input.id) : undefined) ||
    findMatchingPartyContact(branchId, input.phone, input.name);

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const cleanId = existing?.id || (input.id && isValidPartyContactId(input.id) ? input.id : generatePartyContactId());
  const prevReminderDate = existing?.nextReminderDate;

  const contact: PartyContact = {
    id: cleanId,
    branchId,
    name: String(input.name ?? existing?.name ?? '').trim(),
    phone: String(input.phone ?? existing?.phone ?? '').trim(),
    itemName: String(input.itemName ?? existing?.itemName ?? '').trim(),
    weight: String(input.weight ?? existing?.weight ?? '').trim(),
    fromCity: String(input.fromCity ?? existing?.fromCity ?? '').trim(),
    toCity: String(input.toCity ?? existing?.toCity ?? '').trim(),
    lastFreight:
      input.lastFreight !== undefined && Number.isFinite(Number(input.lastFreight))
        ? Math.max(0, Math.round(Number(input.lastFreight)))
        : existing?.lastFreight ?? 0,
    lastOrderDate: String(input.lastOrderDate ?? existing?.lastOrderDate ?? getPakistanDateKey()).trim() || getPakistanDateKey(),
    nextReminderDate:
      input.nextReminderDate !== undefined
        ? input.nextReminderDate.trim() || undefined
        : existing?.nextReminderDate,
    overdueDaysThreshold:
      input.overdueDaysThreshold !== undefined && Number.isFinite(Number(input.overdueDaysThreshold))
        ? Math.max(1, Math.min(365, Math.round(Number(input.overdueDaysThreshold))))
        : existing?.overdueDaysThreshold ?? DEFAULT_PARTY_OVERDUE_DAYS,
    notes:
      input.notes !== undefined
        ? input.notes.trim() || undefined
        : existing?.notes,
    linkedReminderId: input.linkedReminderId ?? existing?.linkedReminderId,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: now,
    _deleted: false
  };

  const nextList = [...list.filter((c) => c.id !== contact.id), contact];
  writeRawList(branchId, nextList);

  if (!options?.skipReminderSync && (contact.nextReminderDate || contact.linkedReminderId)) {
    void syncReminderWithMunshiIfOwner(contact, prevReminderDate).then((linkedId) => {
      if (linkedId && linkedId !== contact.linkedReminderId) {
        const latestList = readRawList(branchId);
        const idx = latestList.findIndex((c) => c.id === contact.id);
        if (idx >= 0) {
          latestList[idx] = { ...latestList[idx], linkedReminderId: linkedId };
          writeRawList(branchId, latestList);
          if (!options?.skipFirestore) {
            void syncPartyContactToFirestore(branchId, latestList[idx]);
          }
        }
      }
    });
  }

  if (!options?.skipFirestore) {
    void syncPartyContactToFirestore(branchId, contact);
  }
  return contact;
}

export function deletePartyContact(
  branchId: string,
  id: string,
  options?: { skipFirestore?: boolean }
): void {
  const list = readRawList(branchId);
  const existing = list.find((c) => c.id === id);
  if (!existing) return;
  const tombstone: PartyContact = {
    ...existing,
    _deleted: true,
    updatedAt: Date.now()
  };
  writeRawList(
    branchId,
    list.map((c) => (c.id === id ? tombstone : c))
  );
  if (!options?.skipFirestore) {
    void syncPartyContactToFirestore(branchId, tombstone);
  }
}

export function autoUpsertPartyContactFromBilty(
  branchId: string,
  bilty: {
    senderName?: string;
    senderMobile?: string;
    senderPhone?: string;
    itemDescription?: string;
    goodsDescription?: string;
    weight?: string | number;
    sendingCity?: string;
    fromCity?: string;
    receivingCity?: string;
    toCity?: string;
    total?: number | string;
    freightAmount?: number | string;
    date?: string;
  }
): PartyContact | null {
  const name = String(bilty.senderName || '').trim();
  const phone = String(bilty.senderMobile || bilty.senderPhone || '').trim();
  if (!name && normalizePartyPhoneDigits(phone).length < 7) return null;

  const itemName = String(bilty.itemDescription || bilty.goodsDescription || '').trim();
  const weight = bilty.weight !== undefined && bilty.weight !== null ? String(bilty.weight).trim() : '';
  const fromCity = String(bilty.sendingCity || bilty.fromCity || '').trim();
  const toCity = String(bilty.receivingCity || bilty.toCity || '').trim();
  const rawFreight = Number(bilty.total ?? bilty.freightAmount ?? 0);
  const lastFreight = Number.isFinite(rawFreight) && rawFreight > 0 ? Math.round(rawFreight) : 0;
  const rawDate = String(bilty.date || '').trim();
  const lastOrderDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getPakistanDateKey();

  const existing = findMatchingPartyContact(branchId, phone, name);
  return upsertPartyContact(
    branchId,
    {
      id: existing?.id,
      name: name || existing?.name || phone,
      phone: phone || existing?.phone || '',
      itemName: itemName || existing?.itemName || '',
      weight: weight || existing?.weight || '',
      fromCity: fromCity || existing?.fromCity || '',
      toCity: toCity || existing?.toCity || '',
      lastFreight: lastFreight > 0 ? lastFreight : existing?.lastFreight ?? 0,
      lastOrderDate
    },
    { skipReminderSync: true }
  );
}

export function buildPartyFollowUpWhatsAppText(
  contact: PartyContact,
  lang: Language,
  branchLabel?: string
): string {
  const company =
    branchLabel ||
    (contact.branchId === WARRAICH_MINI_MAZDA_BRANCH_ID
      ? lang === 'ur'
        ? 'وڑائچ منی مزدا ٹرانسپورٹ'
        : 'Warraich Mini Mazda Transport'
      : lang === 'ur'
        ? 'وڑائچ گڈز ٹرانسپورٹ کمپنی'
        : 'Warraich Goods Transport Company');

  const route = [contact.fromCity, contact.toCity].filter(Boolean).join(' → ');
  const freightStr = contact.lastFreight > 0 ? `Rs ${contact.lastFreight.toLocaleString('en-PK')}` : '';

  if (lang === 'ur') {
    return [
      `السلام علیکم ${contact.name || 'صاحب'}!`,
      `${company} کی طرف سے رابطہ کیا جا رہا ہے۔`,
      contact.itemName || route
        ? `آپ کے آخری آرڈر (${[contact.itemName, contact.weight, route].filter(Boolean).join(' · ')})${freightStr ? ` کا کرایہ ${freightStr}` : ''} کے بعد کیا نیا مال روانہ کرنا ہے؟`
        : 'کیا آپ کا کوئی نیا مال یا آرڈر بک کرنا ہے؟',
      'گاڑی بروقت دستیاب ہے۔ براہِ کرم آرڈر کے لیے جواب دیں۔ شکریہ!'
    ].join('\n');
  }

  return [
    `Assalam-o-Alaikum ${contact.name || 'Sir'},`,
    `Greetings from ${company}.`,
    contact.itemName || route
      ? `Following up after your last shipment (${[contact.itemName, contact.weight, route].filter(Boolean).join(' · ')})${freightStr ? ` at ${freightStr}` : ''}. Do you have a new load ready?`
      : 'Do you have any upcoming shipment or order to book?',
    'Vehicles are available for prompt dispatch. Please reply to confirm. Thank you!'
  ].join('\n');
}

export function buildPartyContactBiltyPrefill(contact: PartyContact): PartyContactBiltyPrefill {
  return {
    branchId: contact.branchId,
    partyName: contact.name,
    partyPhone: contact.phone,
    itemName: contact.itemName,
    weight: contact.weight,
    fromCity: contact.fromCity,
    toCity: contact.toCity,
    lastFreight: contact.lastFreight
  };
}

export function buildPartyContactsMunshiSnapshot() {
  const today = getPakistanDateKey();
  const summarize = (branchId: string, branchName: string, readOnly = false) =>
    getPartyContacts(branchId)
      .slice(0, 60)
      .map((c) => ({
        id: c.id,
        branchId,
        branchName,
        readOnly,
        name: c.name,
        phone: c.phone,
        itemName: c.itemName,
        weight: c.weight,
        fromCity: c.fromCity,
        toCity: c.toCity,
        lastFreight: c.lastFreight,
        lastOrderDate: c.lastOrderDate,
        nextReminderDate: c.nextReminderDate || '',
        overdueDaysThreshold: c.overdueDaysThreshold,
        daysSinceLastOrder: getDaysSinceDate(c.lastOrderDate, today),
        isOverdue: isPartyOverdue(c, today),
        isReminderDue: isPartyReminderDue(c, today),
        notes: c.notes || ''
      }));

  return {
    head: summarize(DEFAULT_HEAD_OFFICE_BRANCH_ID, 'Warraich Goods Transport Company', false),
    miniMazda: summarize(WARRAICH_MINI_MAZDA_BRANCH_ID, 'Warraich Mini Mazda Adda (Read-Only)', true)
  };
}
