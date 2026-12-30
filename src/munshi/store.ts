import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from '../utils/firebase';
import {
  isOwnerEmail,
  verifyEmailVerifiedOwner,
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID
} from '../utils/authUtils';
import {
  DEFAULT_HEAD_OFFICE_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH
} from '../utils/branchContext';
import { readQuickLedgerSnapshot } from '../miniMazda/storage';
import { normalizeOrderStatus } from '../miniMazda/orderMatch';
import { buildPartyContactsMunshiSnapshot } from '../utils/partyContactsStore';
import { safeStorage } from '../utils/storageCore';
import { sendSystemNotification } from '../utils/notifications';
import {
  calculateAccountBalance,
  getAllLedgerEntries,
  getLedgerAccounts
} from '../utils/ledgerStorage';
import {
  calculateEmployeeLedgerSummary,
  calculateReceivingPointSummary,
  getAllBills,
  getAllDailyExpenses,
  getAllEmployeeEntries,
  getAllEmployees,
  getAllReceivingEntries,
  getAllReceivingPoints,
  getTodayIsoDate
} from '../utils/khataModulesStorage';
import {
  BUILT_IN_GEMS,
  DEFAULT_PROMPT_TEMPLATES,
  DEFAULT_WEBSITE_SNAPSHOTS
} from './defaults';
import { DEFAULT_MUNSHI_JOBS } from './foundation';
import type { MunshiApprovalItem, MunshiAuditEntry, MunshiJob } from './foundation';
import type {
  BuildContextInput,
  MunshiBranchDriverSummary,
  MunshiBranchOrderSummary,
  MunshiBranchRegistersSnapshot,
  MunshiBriefing,
  MunshiCanvasDoc,
  MunshiChatMessage,
  MunshiChatThread,
  MunshiContextSnapshot,
  MunshiGem,
  MunshiKhataSnapshot,
  MunshiMemory,
  MunshiNote,
  MunshiOrder,
  MunshiOutboxItem,
  MunshiPromptTemplate,
  MunshiRoutingMode,
  MunshiTask,
  MunshiWebsiteSnapshot
} from './types';

const PREFIX = 'wg_munshi_creator_v1_';
const KEYS = {
  threads: `${PREFIX}threads`,
  messages: `${PREFIX}messages`,
  orders: `${PREFIX}orders`,
  tasks: `${PREFIX}tasks`,
  notes: `${PREFIX}notes`,
  briefings: `${PREFIX}briefings`,
  memories: `${PREFIX}memories`,
  gems: `${PREFIX}gems`,
  prompts: `${PREFIX}prompts`,
  canvas: `${PREFIX}canvas`,
  websites: `${PREFIX}websites`,
  jobs: `${PREFIX}jobs`,
  approvals: `${PREFIX}approvals`,
  audit: `${PREFIX}audit`,
  routingMode: `${PREFIX}routing_mode`,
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
// Offline-First Routing Mode Preference (defaults to 'offline_first')
// ---------------------------------------------------------------------------

export function getMunshiRoutingMode(): MunshiRoutingMode {
  const raw = safeStorage.getItem(KEYS.routingMode);
  if (raw === 'offline_only' || raw === 'online_prefer' || raw === 'offline_first') {
    return raw;
  }
  return 'offline_first';
}

export function setMunshiRoutingMode(mode: MunshiRoutingMode): void {
  safeStorage.setItem(KEYS.routingMode, mode);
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
  writeJsonArray(KEYS.outbox, outbox.slice(-500));
}

export function getLastMunshiSyncTime(): string | null {
  return safeStorage.getItem(KEYS.lastSync);
}

// ---------------------------------------------------------------------------
// Threads & Messages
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
  writeJsonArray(KEYS.threads, all.slice(0, 80));
  enqueueOutbox('threads', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiThread(threadId: string): void {
  const existing = loadMunshiThreads(true).find((t) => t.id === threadId);
  if (!existing) return;
  upsertMunshiThread({ ...existing, _deleted: true });
  const msgs = loadMunshiMessages(threadId, false);
  for (const msg of msgs) {
    upsertMunshiMessage({ ...msg, _deleted: true });
  }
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
    imagePreview: msg.imagePreview && msg.imagePreview.length > 35000 ? undefined : msg.imagePreview,
    streaming: undefined,
    updatedAt: now
  };
  const all = readJsonArray<MunshiChatMessage>(KEYS.messages).filter((m) => m.id !== next.id);
  all.push(next);
  const trimmed = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-600);
  writeJsonArray(KEYS.messages, trimmed);
  enqueueOutbox('messages', next.id, {
    ...next,
    imagePreview: undefined
  } as unknown as Record<string, unknown>);
  return next;
}

export function truncateMunshiMessagesFrom(threadId: string, fromMessageId: string): MunshiChatMessage[] {
  const threadMsgs = loadMunshiMessages(threadId, false);
  const idx = threadMsgs.findIndex((m) => m.id === fromMessageId);
  if (idx < 0) return threadMsgs;
  const toDelete = threadMsgs.slice(idx);
  for (const msg of toDelete) {
    upsertMunshiMessage({ ...msg, _deleted: true });
  }
  return threadMsgs.slice(0, idx);
}

// ---------------------------------------------------------------------------
// Orders, Tasks, Notes, Briefings
// ---------------------------------------------------------------------------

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
// Persistent AI Memory
// ---------------------------------------------------------------------------

export function loadMunshiMemories(includeDeleted = false): MunshiMemory[] {
  const list = readJsonArray<MunshiMemory>(KEYS.memories);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function upsertMunshiMemory(memory: MunshiMemory): MunshiMemory {
  const now = new Date().toISOString();
  const next: MunshiMemory = {
    ...memory,
    fact: String(memory.fact || '').trim().slice(0, 400),
    updatedAt: now
  };
  const all = loadMunshiMemories(true).filter((m) => m.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.memories, all.slice(0, 200));
  enqueueOutbox('memories', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiMemory(id: string): void {
  const existing = loadMunshiMemories(true).find((m) => m.id === id);
  if (!existing) return;
  upsertMunshiMemory({ ...existing, _deleted: true });
}

// ---------------------------------------------------------------------------
// Custom Gems (Personas)
// ---------------------------------------------------------------------------

export function loadMunshiGems(includeDeleted = false): MunshiGem[] {
  const stored = readJsonArray<MunshiGem>(KEYS.gems);
  const byId = new Map<string, MunshiGem>();
  for (const builtIn of BUILT_IN_GEMS) {
    byId.set(builtIn.id, builtIn);
  }
  for (const item of stored) {
    if (!item?.id) continue;
    byId.set(item.id, item);
  }
  const merged = Array.from(byId.values());
  return (includeDeleted ? merged : activeOnly(merged)).sort((a, b) => {
    if (Boolean(a.isBuiltIn) !== Boolean(b.isBuiltIn)) return a.isBuiltIn ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function upsertMunshiGem(gem: MunshiGem): MunshiGem {
  const now = new Date().toISOString();
  const next: MunshiGem = { ...gem, updatedAt: now };
  const all = readJsonArray<MunshiGem>(KEYS.gems).filter((g) => g.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.gems, all.slice(0, 80));
  enqueueOutbox('gems', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiGem(id: string): void {
  const existing = readJsonArray<MunshiGem>(KEYS.gems).find((g) => g.id === id);
  if (!existing || existing.isBuiltIn) return;
  upsertMunshiGem({ ...existing, _deleted: true });
}

// ---------------------------------------------------------------------------
// Saved Prompt Templates
// ---------------------------------------------------------------------------

export function loadMunshiPrompts(includeDeleted = false): MunshiPromptTemplate[] {
  const stored = readJsonArray<MunshiPromptTemplate>(KEYS.prompts);
  const list = stored.length > 0 || safeStorage.getItem(KEYS.prompts) !== null ? stored : DEFAULT_PROMPT_TEMPLATES;
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function upsertMunshiPrompt(template: MunshiPromptTemplate): MunshiPromptTemplate {
  const now = new Date().toISOString();
  const existingList = loadMunshiPrompts(true);
  const next: MunshiPromptTemplate = { ...template, updatedAt: now };
  const all = existingList.filter((p) => p.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.prompts, all.slice(0, 120));
  enqueueOutbox('prompts', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiPrompt(id: string): void {
  const existing = loadMunshiPrompts(true).find((p) => p.id === id);
  if (!existing) return;
  upsertMunshiPrompt({ ...existing, _deleted: true });
}

// ---------------------------------------------------------------------------
// Canvas Documents
// ---------------------------------------------------------------------------

export function loadMunshiCanvasDocs(includeDeleted = false): MunshiCanvasDoc[] {
  const list = readJsonArray<MunshiCanvasDoc>(KEYS.canvas);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
}

export function upsertMunshiCanvasDoc(docItem: MunshiCanvasDoc): MunshiCanvasDoc {
  const now = new Date().toISOString();
  const next: MunshiCanvasDoc = {
    ...docItem,
    title: String(docItem.title || 'Untitled Draft').slice(0, 140),
    content: String(docItem.content || '').slice(0, 80000),
    updatedAt: now
  };
  const all = loadMunshiCanvasDocs(true).filter((c) => c.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.canvas, all.slice(0, 80));
  enqueueOutbox('canvas', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function deleteMunshiCanvasDoc(id: string): void {
  const existing = loadMunshiCanvasDocs(true).find((c) => c.id === id);
  if (!existing) return;
  upsertMunshiCanvasDoc({ ...existing, _deleted: true });
}

// ---------------------------------------------------------------------------
// Cached Official Website Snapshots (readable completely offline!)
// ---------------------------------------------------------------------------

export function loadMunshiWebsiteSnapshots(): MunshiWebsiteSnapshot[] {
  const stored = readJsonArray<MunshiWebsiteSnapshot>(KEYS.websites);
  const byId = new Map<string, MunshiWebsiteSnapshot>();
  for (const fallback of DEFAULT_WEBSITE_SNAPSHOTS) {
    byId.set(fallback.id, fallback);
  }
  for (const item of stored) {
    if (item?.id && !item._deleted) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

export function upsertMunshiWebsiteSnapshot(snapshot: MunshiWebsiteSnapshot): MunshiWebsiteSnapshot {
  const now = new Date().toISOString();
  const next: MunshiWebsiteSnapshot = {
    ...snapshot,
    text: String(snapshot.text || '').slice(0, 12000),
    updatedAt: now
  };
  const all = readJsonArray<MunshiWebsiteSnapshot>(KEYS.websites).filter((w) => w.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.websites, all);
  enqueueOutbox('websites', next.id, next as unknown as Record<string, unknown>);
  return next;
}

// ---------------------------------------------------------------------------
// Phase 1 Foundation: Jobs registry, Approval Desk, Audit log
// (private creator data — synced only under creatorMunshi, never public)
// ---------------------------------------------------------------------------

export function loadMunshiJobs(includeDeleted = false): MunshiJob[] {
  const stored = readJsonArray<MunshiJob>(KEYS.jobs);
  const byId = new Map<string, MunshiJob>();
  for (const job of DEFAULT_MUNSHI_JOBS) byId.set(job.id, job);
  for (const item of stored) {
    if (!item?.id) continue;
    const base = byId.get(item.id);
    // Defaults own name/schedule/permission; stored copy owns owner state.
    // A stored Phase 1 'foundation' status must not hide a runner that
    // has since shipped (road job, Phase 2A).
    const status = base?.runnerReady && item.status === 'foundation' ? base.status : item.status;
    byId.set(item.id, base ? { ...base, enabled: item.enabled, status, lastRunAt: item.lastRunAt, lastResult: item.lastResult, updatedAt: item.updatedAt, _deleted: item._deleted } : item);
  }
  const merged = Array.from(byId.values());
  return includeDeleted ? merged : activeOnly(merged);
}

export function upsertMunshiJob(job: MunshiJob): MunshiJob {
  const now = new Date().toISOString();
  const next: MunshiJob = { ...job, updatedAt: now };
  const all = readJsonArray<MunshiJob>(KEYS.jobs).filter((j) => j.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.jobs, all.slice(0, 50));
  enqueueOutbox('jobs', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function loadMunshiApprovals(includeDeleted = false): MunshiApprovalItem[] {
  const list = readJsonArray<MunshiApprovalItem>(KEYS.approvals);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) => {
    if ((a.status === 'pending') !== (b.status === 'pending')) return a.status === 'pending' ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function upsertMunshiApproval(item: MunshiApprovalItem): MunshiApprovalItem {
  const now = new Date().toISOString();
  const next: MunshiApprovalItem = { ...item, title: String(item.title || '').slice(0, 200), body: String(item.body || '').slice(0, 8000), updatedAt: now };
  const all = loadMunshiApprovals(true).filter((a) => a.id !== next.id);
  all.unshift(next);
  writeJsonArray(KEYS.approvals, all.slice(0, 200));
  enqueueOutbox('approvals', next.id, next as unknown as Record<string, unknown>);
  return next;
}

export function loadMunshiAudit(includeDeleted = false): MunshiAuditEntry[] {
  const list = readJsonArray<MunshiAuditEntry>(KEYS.audit);
  return (includeDeleted ? list : activeOnly(list)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function appendMunshiAudit(entry: MunshiAuditEntry): MunshiAuditEntry {
  const all = loadMunshiAudit(true).filter((a) => a.id !== entry.id);
  all.unshift(entry);
  writeJsonArray(KEYS.audit, all.slice(0, 500));
  enqueueOutbox('audit', entry.id, entry as unknown as Record<string, unknown>);
  return entry;
}

// ---------------------------------------------------------------------------
// Bidirectional Cloud Sync (strictly Creator-only: creatorMunshi/{col}/items/{id})
// ---------------------------------------------------------------------------

function canSyncCloud(): boolean {
  const user = auth.currentUser;
  if (!user || !user.email) return false;
  if (!verifyEmailVerifiedOwner(user)) return false;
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
      { name: 'threads', key: KEYS.threads, maxKeep: 80 },
      { name: 'messages', key: KEYS.messages, maxKeep: 600 },
      { name: 'orders', key: KEYS.orders, maxKeep: 400 },
      { name: 'tasks', key: KEYS.tasks, maxKeep: 400 },
      { name: 'notes', key: KEYS.notes, maxKeep: 400 },
      { name: 'briefings', key: KEYS.briefings, maxKeep: 90 },
      { name: 'memories', key: KEYS.memories, maxKeep: 200 },
      { name: 'gems', key: KEYS.gems, maxKeep: 80 },
      { name: 'prompts', key: KEYS.prompts, maxKeep: 120 },
      { name: 'canvas', key: KEYS.canvas, maxKeep: 80 },
      { name: 'websites', key: KEYS.websites, maxKeep: 10 },
      { name: 'jobs', key: KEYS.jobs, maxKeep: 50 },
      { name: 'approvals', key: KEYS.approvals, maxKeep: 200 },
      { name: 'audit', key: KEYS.audit, maxKeep: 500 }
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
    memories: loadMunshiMemories(true),
    gems: loadMunshiGems(true),
    prompts: loadMunshiPrompts(true),
    canvas: loadMunshiCanvasDocs(true),
    websites: loadMunshiWebsiteSnapshots(),
    briefings: loadMunshiBriefings(true),
    jobs: loadMunshiJobs(true),
    approvals: loadMunshiApprovals(true),
    audit: loadMunshiAudit(true)
  };
  return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// Live Driver Dost Khata Snapshot Reader (Offline-First!)
// ---------------------------------------------------------------------------

export function buildKhataSnapshotFromLocalStores(): MunshiKhataSnapshot {
  try {
    const accounts = getLedgerAccounts();
    const entries = getAllLedgerEntries();
    let totalReceivable = 0;
    let totalPayable = 0;

    const parties = accounts.slice(0, 60).map((acc) => {
      const accEntries = entries.filter((e) => e.accountId === acc.id);
      const { balance, status } = calculateAccountBalance(acc, accEntries);
      if (balance > 0) totalReceivable += balance;
      else if (balance < 0) totalPayable += Math.abs(balance);
      return {
        id: acc.id,
        name: acc.name,
        kind: acc.kind,
        phone: acc.phone,
        balance,
        status
      };
    });

    const bills = getAllBills().slice(0, 25).map((b) => ({
      billNumber: b.billNumber,
      date: b.date,
      partyName: b.partyName,
      total: Number(b.total) || 0,
      advance: Number(b.advance) || 0,
      balance: Number(b.balance) || 0,
      status: b.status
    }));

    const todayIso = getTodayIsoDate();
    const allExpenses = getAllDailyExpenses();
    const dailyExpensesTotalToday = allExpenses
      .filter((e) => e.date === todayIso)
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const recentExpenses = allExpenses.slice(0, 25).map((e) => ({
      date: e.date,
      category: e.category,
      amount: Number(e.amount) || 0,
      vehicleNo: e.vehicleNo,
      notes: e.notes
    }));

    const empEntries = getAllEmployeeEntries();
    const employees = getAllEmployees().slice(0, 30).map((emp) => {
      const summary = calculateEmployeeLedgerSummary(empEntries.filter((e) => e.employeeId === emp.id));
      return {
        name: emp.name,
        role: emp.role,
        phone: emp.phone,
        netBalance: summary.netBalance,
        status: summary.status
      };
    });

    const rpEntries = getAllReceivingEntries();
    const receivingPoints = getAllReceivingPoints().slice(0, 25).map((pt) => {
      const summary = calculateReceivingPointSummary(rpEntries.filter((e) => e.pointId === pt.id));
      return {
        name: pt.name,
        city: pt.city,
        pendingBalance: summary.pendingBalance,
        phone: pt.phone
      };
    });

    return {
      parties,
      totalReceivable: Math.round(totalReceivable),
      totalPayable: Math.round(totalPayable),
      recentBills: bills,
      recentExpenses,
      dailyExpensesTotalToday: Math.round(dailyExpensesTotalToday),
      employees,
      receivingPoints
    };
  } catch {
    return {
      parties: [],
      totalReceivable: 0,
      totalPayable: 0,
      recentBills: [],
      recentExpenses: [],
      dailyExpensesTotalToday: 0,
      employees: [],
      receivingPoints: []
    };
  }
}

export function buildBranchRegistersSnapshot(): MunshiBranchRegistersSnapshot {
  const targets = [
    {
      branchId: DEFAULT_HEAD_OFFICE_BRANCH_ID,
      branch: DEFAULT_HEAD_OFFICE_BRANCH,
      label: 'Warraich Goods Transport Company (Head Office)',
      readOnly: false
    },
    {
      branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
      branch: DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
      label: 'Warraich Mini Mazda Adda (Read-Only)',
      readOnly: true
    }
  ];

  const drivers: MunshiBranchDriverSummary[] = [];
  const orders: MunshiBranchOrderSummary[] = [];

  for (const target of targets) {
    try {
      const snap = readQuickLedgerSnapshot(target.branchId, target.branch);
      if (!snap) continue;
      for (const d of snap.drivers || []) {
        if (d._deleted) continue;
        drivers.push({
          id: d.id,
          branchId: target.branchId,
          branchLabel: target.label,
          readOnly: target.readOnly,
          date: d.date || '',
          driverName: d.driverName || '',
          driverPhone: d.mobileNumber || '',
          gariNumber: d.gariNumber || '',
          gariFeet: d.gariFeet || '',
          city: d.city || '',
          weight: d.weightCapacity || '',
          weightUnit: d.weightUnit || '',
          status: d.status || 'Available',
          notes: d.notes || ''
        });
      }
      for (const o of snap.orders || []) {
        if (o._deleted) continue;
        orders.push({
          id: o.id,
          branchId: target.branchId,
          branchLabel: target.label,
          readOnly: target.readOnly,
          date: o.date || '',
          customerName: o.customerName || '',
          customerMobile: o.customerMobile || '',
          pickupLocation: o.pickupLocation || '',
          dropoffLocation: o.dropoffLocation || '',
          goodsType: o.goodsType || '',
          weight: o.weight || '',
          requiredVehicleSize: o.requiredVehicleSize || '',
          estimateFare: Number(o.estimateFare) || 0,
          status: normalizeOrderStatus(o.status),
          assignedDriverName: o.assignedDriverName || '',
          assignedGariNumber: o.assignedGariNumber || '',
          assignedDriverPhone: o.assignedDriverPhone || '',
          linkedBiltyNo: o.linkedBiltyNo || '',
          notes: o.notes || ''
        });
      }
    } catch {
      // Ignore isolated branch read errors
    }
  }

  return { drivers, orders };
}

// ---------------------------------------------------------------------------
// Context Snapshot Builder (Head Office + Memory + Khata + Website Cache)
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

  const activeMemories = (input.memories ?? loadMunshiMemories())
    .filter((m) => !m._deleted && m.active)
    .slice(0, 30)
    .map((m) => ({ fact: m.fact, category: m.category }));

  const websiteExcerpts = (input.websiteSnapshots ?? loadMunshiWebsiteSnapshots())
    .filter((w) => !w._deleted)
    .map((w) => ({
      title: w.title,
      url: w.url,
      fetchedAt: w.fetchedAt,
      excerpt: w.text.slice(0, 1800)
    }));

  const khataSummary = input.khataSummary ?? buildKhataSnapshotFromLocalStores();
  const branchRegisters = input.branchRegisters ?? buildBranchRegistersSnapshot();
  const partyContacts = input.partyContacts ?? buildPartyContactsMunshiSnapshot();

  const recentBilties = [...input.bilties]
    .filter((b) => !b._deleted)
    .slice(0, 20)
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

  const recentTrips = [...input.trips].slice(0, 10).map((t) => ({
    name: t.name || '',
    date: t.date || '',
    origin: t.origin,
    dest: t.dest,
    dist: Number(t.dist) || 0,
    total: Number(t.total) || 0,
    expectedIncome: t.expectedIncome ?? t.totalIncome,
    vehicleNo: t.vehicleNo
  }));

  const routes = input.routes.slice(0, 12).map((r) => ({
    from: r.from,
    to: r.to,
    dist: r.dist,
    toll: r.toll
  }));

  // Broker/middleman adda does not own vehicles; keep array empty to avoid inflating online prompts.
  const vehicles: MunshiContextSnapshot['vehicles'] = [];

  const drivers = input.drivers.slice(0, 10).map((d) => ({
    name: d.name,
    phone: d.phone,
    lictype: d.lictype
  }));

  const pinnedNotes = input.notes
    .filter((n) => !n._deleted)
    .sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1))
    .slice(0, 8)
    .map((n) => ({
      title: n.title,
      content: n.content.slice(0, 220),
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
    memories: activeMemories,
    websiteExcerpts,
    khataSummary,
    branchRegisters,
    partyContacts,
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
