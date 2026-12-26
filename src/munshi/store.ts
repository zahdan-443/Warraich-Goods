import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from '../utils/firebase';
import { isOwnerEmail } from '../utils/authUtils';
import { DEFAULT_HEAD_OFFICE_BRANCH } from '../utils/branchContext';
import { safeStorage } from '../utils/storageCore';
import { sendSystemNotification } from '../utils/notifications';
import type {
  BuildContextInput,
  MunshiBriefing,
  MunshiChatMessage,
  MunshiChatThread,
  MunshiContextSnapshot,
  MunshiNote,
  MunshiOrder,
  MunshiOutboxItem,
  MunshiTask
} from './types';

const PREFIX = 'wg_munshi_creator_v1_';
const KEYS = {
  threads: `${PREFIX}threads`,
  messages: `${PREFIX}messages`,
  orders: `${PREFIX}orders`,
  tasks: `${PREFIX}tasks`,
  notes: `${PREFIX}notes`,
  briefings: `${PREFIX}briefings`,
  outbox: `${PREFIX}outbox`,
  lastSync: `${PREFIX}last_sync`
} as const;

type SyncCollection = MunshiOutboxItem['collection'];

export function createMunshiId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readJsonArray<T>(key: string): T[] {
  try {
    const raw = safeStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(key: string, items: T[]): void {
  try {
    safeStorage.setItem(key, JSON.stringify(items));
  } catch {
    // storageCore already mirrors to memory/IDB
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function mergeRecordsLww<T extends { id: string; updatedAt: string; _deleted?: boolean }>(
  localItems: T[],
  remoteItems: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of localItems) {
    if (item?.id) map.set(item.id, item);
  }
  for (const remote of remoteItems) {
    if (!remote?.id) continue;
    const existing = map.get(remote.id);
    if (!existing) {
      map.set(remote.id, remote);
      continue;
    }
    const existingTime = Date.parse(existing.updatedAt || '') || 0;
    const remoteTime = Date.parse(remote.updatedAt || '') || 0;
    if (remoteTime >= existingTime) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values());
}

function activeOnly<T extends { _deleted?: boolean }>(items: T[]): T[] {
  return items.filter((item) => !item._deleted);
}

// ---------------------------------------------------------------------------
// Outbox queue
// ---------------------------------------------------------------------------

export function loadOutbox(): MunshiOutboxItem[] {
  return readJsonArray<MunshiOutboxItem>(KEYS.outbox);
}

function enqueueOutbox(col: SyncCollection, docId: string, data: Record<string, unknown>): void {
  const outbox = loadOutbox().filter((item) => !(item.collection === col && item.docId === docId));
  outbox.push({
    id: createMunshiId('out'),
    collection: col,
    docId,
    data: stripUndefined(data),
    createdAt: new Date().toISOString(),
    retryCount: 0
  });
  writeJsonArray(KEYS.outbox, outbox.slice(-400));
}

export function getLastMunshiSyncTime(): string | null {
  return safeStorage.getItem(KEYS.lastSync);
}

// ---------------------------------------------------------------------------
// Collection getters & upserts
// ---------------------------------------------------------------------------

export function loadMunshiThreads(includeDeleted = false): MunshiChatThread[] {
  const list = readJsonArray<MunshiChatThread>(KEYS.threads);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) =>
    (b.lastMessageAt || b.updatedAt).localeCompare(a.lastMessageAt || a.updatedAt)
  );
}

export function upsertMunshiThread(thread: MunshiChatThread): MunshiChatThread {
  const now = new Date().toISOString();
  const next: MunshiChatThread = { ...thread, updatedAt: now };
  const all = loadMunshiThreads(true).filter((t) => t.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.threads, all.slice(0, 60));
  enqueueOutbox('threads', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function loadMunshiMessages(threadId?: string, includeDeleted = false): MunshiChatMessage[] {
  const list = readJsonArray<MunshiChatMessage>(KEYS.messages);
  const filtered = threadId ? list.filter((m) => m.threadId === threadId) : list;
  return (includeDeleted ? filtered : activeOnly(filtered)).sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
}

export function upsertMunshiMessage(msg: MunshiChatMessage): MunshiChatMessage {
  const now = new Date().toISOString();
  const next: MunshiChatMessage = {
    ...msg,
    // Never sync large raw data URLs to Firestore; keep compact text & proposals
    imagePreview: msg.imagePreview && msg.imagePreview.length > 35000 ? undefined : msg.imagePreview,
    updatedAt: now
  };
  const all = readJsonArray<MunshiChatMessage>(KEYS.messages).filter((m) => m.id !== next.id);
  all.push(next);
  // Keep latest 500 messages locally for snappy offline access
  const trimmed = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-500);
  writeJsonArray(KEYS.messages, trimmed);
  enqueueOutbox('messages', next.id, {
    ...next,
    imagePreview: undefined
  } as unknown as Record<string, unknown>);
  return next;
}

export function loadMunshiOrders(includeDeleted = false): MunshiOrder[] {
  const list = readJsonArray<MunshiOrder>(KEYS.orders);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export function getNextOrderNo(existing: MunshiOrder[]): string {
  let maxSeq = 100;
  for (const order of existing) {
    const m = order.orderNo?.match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `ORD-${maxSeq + 1}`;
}

export function upsertMunshiOrder(order: MunshiOrder): MunshiOrder {
  const now = new Date().toISOString();
  const next: MunshiOrder = {
    ...order,
    branchId: 'head',
    updatedAt: now
  };
  const all = loadMunshiOrders(true).filter((o) => o.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.orders, all.slice(0, 400));
  enqueueOutbox('orders', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiOrder(id: string): void {
  const existing = loadMunshiOrders(true).find((o) => o.id === id);
  if (!existing) return;
  upsertMunshiOrder({ ...existing, _deleted: true });
}

export function loadMunshiTasks(includeDeleted = false): MunshiTask[] {
  const list = readJsonArray<MunshiTask>(KEYS.tasks);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) =>
    (a.dueAt || '9999-12-31').localeCompare(b.dueAt || '9999-12-31')
  );
}

export function upsertMunshiTask(task: MunshiTask): MunshiTask {
  const now = new Date().toISOString();
  const next: MunshiTask = { ...task, updatedAt: now };
  const all = loadMunshiTasks(true).filter((t) => t.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.tasks, all.slice(0, 400));
  enqueueOutbox('tasks', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiTask(id: string): void {
  const existing = loadMunshiTasks(true).find((t) => t.id === id);
  if (!existing) return;
  upsertMunshiTask({ ...existing, _deleted: true });
}

export function loadMunshiNotes(includeDeleted = false): MunshiNote[] {
  const list = readJsonArray<MunshiNote>(KEYS.notes);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function upsertMunshiNote(note: MunshiNote): MunshiNote {
  const now = new Date().toISOString();
  const next: MunshiNote = { ...note, updatedAt: now };
  const all = loadMunshiNotes(true).filter((n) => n.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.notes, all.slice(0, 400));
  enqueueOutbox('notes', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiNote(id: string): void {
  const existing = loadMunshiNotes(true).find((n) => n.id === id);
  if (!existing) return;
  upsertMunshiNote({ ...existing, _deleted: true });
}

export function loadMunshiBriefings(includeDeleted = false): MunshiBriefing[] {
  const list = readJsonArray<MunshiBriefing>(KEYS.briefings);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export function upsertMunshiBriefing(briefing: MunshiBriefing): MunshiBriefing {
  const now = new Date().toISOString();
  const next: MunshiBriefing = { ...briefing, updatedAt: now };
  const all = loadMunshiBriefings(true).filter((b) => b.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.briefings, all.slice(0, 90));
  enqueueOutbox('briefings', next.id, next as unknown as Record<string, unknown>);
  return next;
}

// ---------------------------------------------------------------------------
// Bidirectional Cloud Sync (strictly Creator-only: creatorMunshi/{col}/items/{id})
// ---------------------------------------------------------------------------

function canSyncCloud(): boolean {
  const user = auth.currentUser;
  if (!user || !user.email) return false;
  if (!isOwnerEmail(user.email)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return true;
}

export interface MunshiSyncResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  pendingRemaining: number;
  error?: string;
}

let syncInFlight: Promise<MunshiSyncResult> | null = null;

export async function syncMunshiWithCloud(): Promise<MunshiSyncResult> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async (): Promise<MunshiSyncResult> => {
    if (!canSyncCloud()) {
      return {
        ok: false,
        pushed: 0,
        pulled: 0,
        pendingRemaining: loadOutbox().length,
        error: 'Offline or Creator account not signed in.'
      };
    }

    let pushed = 0;
    let pulled = 0;
    const outbox = loadOutbox();
    const failed: MunshiOutboxItem[] = [];

    for (const item of outbox) {
      try {
        const ref = doc(db, 'creatorMunshi', item.collection, 'items', item.docId);
        await setDoc(ref, stripUndefined(item.data), { merge: true });
        pushed += 1;
      } catch (err) {
        const nextRetry = item.retryCount + 1;
        if (nextRetry < 12) {
          failed.push({ ...item, retryCount: nextRetry });
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied')) {
          failed.push(...outbox.slice(outbox.indexOf(item) + 1));
          writeJsonArray(KEYS.outbox, failed);
          return {
            ok: false,
            pushed,
            pulled,
            pendingRemaining: failed.length,
            error: 'Firestore rules update needed for creatorMunshi collection.'
          };
        }
      }
    }

    writeJsonArray(KEYS.outbox, failed);

    const collections: Array<{ name: SyncCollection; key: string; maxKeep: number }> = [
      { name: 'threads', key: KEYS.threads, maxKeep: 60 },
      { name: 'messages', key: KEYS.messages, maxKeep: 500 },
      { name: 'orders', key: KEYS.orders, maxKeep: 400 },
      { name: 'tasks', key: KEYS.tasks, maxKeep: 400 },
      { name: 'notes', key: KEYS.notes, maxKeep: 400 },
      { name: 'briefings', key: KEYS.briefings, maxKeep: 90 }
    ];

    try {
      for (const meta of collections) {
        const snap = await getDocs(collection(db, 'creatorMunshi', meta.name, 'items'));
        const remoteItems: Array<{ id: string; updatedAt: string; _deleted?: boolean }> = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data() as { id?: string; updatedAt?: string; _deleted?: boolean };
          if (data && typeof data === 'object') {
            remoteItems.push({
              ...data,
              id: data.id || docSnap.id,
              updatedAt: data.updatedAt || ''
            });
          }
        });
        if (remoteItems.length > 0) {
          const localItems = readJsonArray<{ id: string; updatedAt: string; _deleted?: boolean }>(meta.key);
          const merged = mergeRecordsLww(localItems, remoteItems).slice(0, meta.maxKeep);
          writeJsonArray(meta.key, merged);
          pulled += remoteItems.length;
        }
      }
      safeStorage.setItem(KEYS.lastSync, new Date().toISOString());
      return {
        ok: true,
        pushed,
        pulled,
        pendingRemaining: failed.length
      };
    } catch (err) {
      return {
        ok: false,
        pushed,
        pulled,
        pendingRemaining: failed.length,
        error: err instanceof Error ? err.message : 'Sync interrupted.'
      };
    }
  })();

  try {
    return await syncInFlight;
  } finally {
    syncInFlight = null;
  }
}

export function exportMunshiBackupJson(): string {
  const payload = {
    app: 'Driver Dost — Munshi AI',
    branch: 'Warraich Goods Transport Company (head)',
    exportedAt: new Date().toISOString(),
    threads: loadMunshiThreads(true),
    messages: loadMunshiMessages(undefined, true),
    orders: loadMunshiOrders(true),
    tasks: loadMunshiTasks(true),
    notes: loadMunshiNotes(true),
    briefings: loadMunshiBriefings(true)
  };
  return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// Context Snapshot Builder (strictly Head Office anchored)
// ---------------------------------------------------------------------------

export function buildMunshiContextSnapshot(input: BuildContextInput): MunshiContextSnapshot {
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const currentTimePkt = (() => {
    try {
      return now.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return now.toTimeString().slice(0, 5);
    }
  })();

  const openOrders = input.orders.filter(
    (o) => !o._deleted && !['delivered', 'cancelled'].includes(o.status)
  );
  const openTasks = input.tasks.filter((t) => !t._deleted && t.status === 'open');
  const dueReminders = openTasks.filter(
    (t) => t.isReminder && t.dueAt && new Date(t.dueAt).getTime() <= Date.now() + 24 * 3600 * 1000
  );
  const latestFuel = input.fuelLogs[0];

  const recentBilties = [...input.bilties]
    .filter((b) => !b._deleted)
    .slice(0, 40)
    .map((b) => ({
      biltyNo: b.biltyNo || '',
      date: b.date || '',
      sendingCity: b.sendingCity || '',
      receivingCity: b.receivingCity || '',
      senderName: b.senderName || '',
      receiverName: b.receiverName || '',
      itemDescription: b.itemDescription || '',
      weight: b.weight || '',
      vehicleNo: b.vehicleNo || '',
      driverName: b.driverName || '',
      total: Number(b.total) || 0,
      advance: Number(b.advance) || 0,
      payable: Number(b.payable) || 0
    }));

  const recentTrips = [...input.trips].slice(0, 30).map((t) => ({
    name: t.name || '',
    date: t.date || '',
    origin: t.origin,
    dest: t.dest,
    dist: Number(t.dist) || 0,
    total: Number(t.total) || 0,
    expectedIncome: t.expectedIncome ?? t.totalIncome,
    vehicleNo: t.vehicleNo
  }));

  const routes = input.routes.slice(0, 25).map((r) => ({
    from: r.from,
    to: r.to,
    dist: r.dist,
    toll: r.toll
  }));

  const vehicles = input.vehicles.slice(0, 25).map((v) => ({
    reg: v.reg,
    model: v.model,
    capacity: v.capacity,
    owner: v.owner
  }));

  const drivers = input.drivers.slice(0, 25).map((d) => ({
    name: d.name,
    phone: d.phone,
    lictype: d.lictype
  }));

  const pinnedNotes = input.notes
    .filter((n) => !n._deleted)
    .sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1))
    .slice(0, 12)
    .map((n) => ({
      title: n.title,
      content: n.content.slice(0, 280),
      category: n.category
    }));

  return {
    branchId: 'head',
    branchNameEn: DEFAULT_HEAD_OFFICE_BRANCH.nameEn,
    branchNameUr: DEFAULT_HEAD_OFFICE_BRANCH.nameUr,
    ownerName: 'Zahdan Nasar Warraich',
    ownerEmail: 'warraichgoods43@gmail.com',
    uiLang: input.uiLang,
    todayIso,
    currentTimePkt,
    latestFuelDiesel: latestFuel?.diesel,
    latestFuelPetrol: latestFuel?.petrol,
    openOrdersCount: openOrders.length,
    openTasksCount: openTasks.length,
    dueRemindersCount: dueReminders.length,
    recentBilties,
    recentTrips,
    routes,
    vehicles,
    drivers,
    pinnedNotes,
    openOrders: openOrders.slice(0, 12).map((o) => ({
      orderNo: o.orderNo,
      partyName: o.partyName,
      origin: o.origin,
      destination: o.destination,
      goodsDescription: o.goodsDescription,
      weight: o.weight,
      status: o.status,
      pickupDate: o.pickupDate
    })),
    openTasks: openTasks.slice(0, 15).map((t) => ({
      title: t.title,
      category: t.category,
      priority: t.priority,
      dueAt: t.dueAt,
      isReminder: t.isReminder
    })),
    googleConnected: Boolean(input.googleConnected)
  };
}

// ---------------------------------------------------------------------------
// Due Reminder Notification Checker (Status Bar / Service Worker)
// ---------------------------------------------------------------------------

export function checkAndNotifyDueMunshiReminders(): number {
  const tasks = loadMunshiTasks(false);
  const now = Date.now();
  let fired = 0;
  for (const task of tasks) {
    if (task.status !== 'open' || !task.isReminder || task.notified || !task.dueAt) continue;
    const dueMs = Date.parse(task.dueAt);
    if (!Number.isFinite(dueMs) || dueMs > now) continue;
    void sendSystemNotification('Munshi Reminder', task.title, {
      tag: `munshi_reminder_${task.id}`,
      bypassThrottle: true
    });
    upsertMunshiTask({ ...task, notified: true });
    fired += 1;
  }
  return fired;
}
