import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import type { BranchConfig, BranchPermissions } from '../types';
import {
  isMiniMazdaBranch,
  isOwnerEmail,
  isVerifiedCallerUser,
  resolveEffectivePermissions,
  verifyEmailVerifiedOwner,
  WARRAICH_MINI_MAZDA_BRANCH_ID,
} from '../utils/authUtils';
import {
  clearLocalBranchAndAddaCaches,
  getActiveBranchId,
  getCachedBranchById,
} from '../utils/branchContext';
import {
  getCachedUserBranchAccess,
  verifyBranchAccessOnServer,
} from '../utils/branchService';
import { auth, db } from '../utils/firebase';
import { safeStorage } from '../utils/storageCore';
import { clearDriveAccessToken } from './driveAuth';
import { IMPORTED_DRIVER_SHEET_ENTRIES } from './importedDriverSheets';
import { DEFAULT_BILTY_STATIONERY, DEFAULT_SETTINGS } from './i18n';
import {
  AddaSettings,
  BiltyRecord,
  BiltyStationerySettings,
  DriverEntry,
  LedgerDatabase,
  OrderEntry,
  PendingPdfJob,
  RooznamchaEntry,
} from './types';

const CURRENT_SCHEMA_VERSION = 2;
const QUICK_SNAPSHOT_PREFIX = 'wg_v3_mini_mazda_branch_';
const TOMBSTONE_PREFIX = 'wg_v3_mini_mazda_tombstones_';

export type MiniMazdaCollectionName =
  | 'miniMazdaDrivers'
  | 'miniMazdaOrders'
  | 'miniMazdaBilties'
  | 'miniMazdaRooznamcha';

export type MiniMazdaTombstoneKind = 'drivers' | 'orders' | 'bilties' | 'rooznamcha';

export interface MiniMazdaTombstones {
  drivers: string[];
  orders: string[];
  bilties: string[];
  rooznamcha: string[];
  deletedAt?: Partial<Record<MiniMazdaTombstoneKind, Record<string, number>>>;
}

export interface MiniMazdaSyncPermissions {
  canViewDriversOrders: boolean;
  canEditDriversOrders: boolean;
  canDeleteDriversOrders: boolean;
  canAccessCashbook: boolean;
  canEditCashbook: boolean;
  canDeleteCashbook: boolean;
  canViewBilty: boolean;
  canCreateBilty: boolean;
  canEditDeleteBilty: boolean;
  canManageSettings: boolean;
}

export interface MiniMazdaKirayaSummary {
  totalFreight: number;
  advancePaid: number;
  basePayable: number;
  biltyFee: number;
  mazdooriFee: number;
  finalPayable: number;
  hasExtraCharges: boolean;
}

export function computeMiniMazdaKiraya(input: {
  freightAmount?: number | string;
  advancePaid?: number | string;
  biltyFee?: number | string;
  mazdooriFee?: number | string;
}): MiniMazdaKirayaSummary {
  const totalFreight = Math.max(0, Number(input.freightAmount) || 0);
  const advancePaid = Math.max(0, Number(input.advancePaid) || 0);
  const basePayable = Math.max(0, totalFreight - advancePaid);
  const biltyFee = Math.max(0, Number(input.biltyFee) || 0);
  const mazdooriFee = Math.max(0, Number(input.mazdooriFee) || 0);
  const hasExtraCharges = biltyFee > 0 || mazdooriFee > 0;
  const finalPayable = Math.max(0, basePayable + biltyFee + mazdooriFee);
  return {
    totalFreight,
    advancePaid,
    basePayable,
    biltyFee,
    mazdooriFee,
    finalPayable,
    hasExtraCharges,
  };
}

function getDbName(branchId: string): string {
  return `wmm_adda_branch_${branchId}_v1`;
}

function getQuickCacheKey(branchId: string): string {
  return `${QUICK_SNAPSHOT_PREFIX}${branchId}`;
}

function getTombstoneKey(branchId: string): string {
  return `${TOMBSTONE_PREFIX}${branchId}`;
}

function normalizeTombstoneTimeMap(
  raw: unknown
): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(v);
    if (k && Number.isFinite(num) && num > 0) {
      out[k] = num;
    }
  }
  return out;
}

export function readMiniMazdaTombstones(branchId: string): MiniMazdaTombstones {
  try {
    const raw = safeStorage.getItem(getTombstoneKey(branchId));
    if (!raw) return { drivers: [], orders: [], bilties: [], rooznamcha: [], deletedAt: {} };
    const parsed = JSON.parse(raw) as Partial<MiniMazdaTombstones>;
    return {
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      bilties: Array.isArray(parsed.bilties) ? parsed.bilties : [],
      rooznamcha: Array.isArray(parsed.rooznamcha) ? parsed.rooznamcha : [],
      deletedAt: {
        drivers: normalizeTombstoneTimeMap(parsed.deletedAt?.drivers),
        orders: normalizeTombstoneTimeMap(parsed.deletedAt?.orders),
        bilties: normalizeTombstoneTimeMap(parsed.deletedAt?.bilties),
        rooznamcha: normalizeTombstoneTimeMap(parsed.deletedAt?.rooznamcha),
      },
    };
  } catch {
    return { drivers: [], orders: [], bilties: [], rooznamcha: [], deletedAt: {} };
  }
}

export function addMiniMazdaTombstone(
  branchId: string,
  kind: MiniMazdaTombstoneKind,
  id: string,
  deletedAtTimestamp: number = Date.now()
): void {
  if (!id) return;
  const current = readMiniMazdaTombstones(branchId);
  const tsMap = { ...(current.deletedAt?.[kind] || {}) };
  const prevTs = tsMap[id] || 0;
  const nextTs = Math.max(prevTs, Number(deletedAtTimestamp) || Date.now());
  const alreadyPresent = current[kind].includes(id);

  if (!alreadyPresent || nextTs > prevTs) {
    if (!alreadyPresent) {
      current[kind] = [...current[kind], id];
    }
    tsMap[id] = nextTs;
    current.deletedAt = {
      ...(current.deletedAt || {}),
      [kind]: tsMap,
    };
    safeStorage.setItem(getTombstoneKey(branchId), JSON.stringify(current));
  }
}

export function removeMiniMazdaTombstone(
  branchId: string,
  kind: MiniMazdaTombstoneKind,
  id: string
): void {
  if (!id) return;
  const current = readMiniMazdaTombstones(branchId);
  const filtered = current[kind].filter((entryId) => entryId !== id);
  const tsMap = { ...(current.deletedAt?.[kind] || {}) };
  const hadKey = id in tsMap;
  if (hadKey) {
    delete tsMap[id];
  }
  if (filtered.length !== current[kind].length || hadKey) {
    current[kind] = filtered;
    current.deletedAt = {
      ...(current.deletedAt || {}),
      [kind]: tsMap,
    };
    safeStorage.setItem(getTombstoneKey(branchId), JSON.stringify(current));
  }
}

export function migrateStationerySettings(
  existing?: Partial<BiltyStationerySettings>
): BiltyStationerySettings {
  const merged = {
    ...DEFAULT_BILTY_STATIONERY,
    ...(existing || {}),
  };

  if (
    existing?.brandSubtitleUrdu === 'گڈز ٹرانسپورٹ کمپنی رجسٹرڈ 466 اڈا اوکاڑہ بائی پاس سمندری' ||
    existing?.brandSubtitleUrdu === 'گڈز ٹرانسپورٹ کمپنی اوکاڑہ بائی پاس 466 روڈ سمندری'
  ) {
    merged.brandSubtitleUrdu = DEFAULT_BILTY_STATIONERY.brandSubtitleUrdu;
  }

  if (existing?.mottoUrdu === 'وقت کی پابندی ہمارا نصب العین ہے') {
    merged.mottoUrdu = DEFAULT_BILTY_STATIONERY.mottoUrdu;
  }

  const oldDefaultPhones = [
    '0300-7285443',
    '0300-7249443',
    '0324-7220443',
    '0342-1979443',
  ];
  const savedPhones = Array.isArray(existing?.primaryContactPhones)
    ? existing.primaryContactPhones.map((p) => String(p).trim()).filter(Boolean)
    : [];
  const isOldDefaultPhones =
    savedPhones.length === 0 ||
    (savedPhones.length === oldDefaultPhones.length &&
      savedPhones.every((p, idx) => p === oldDefaultPhones[idx]));

  const rawContactTitle = existing?.primaryContactTitle?.trim() || '';
  if (
    !rawContactTitle ||
    rawContactTitle === 'عمران حیدر وڑائچ سمندری والے' ||
    rawContactTitle === 'عمران حیدر وڑائچ · سمندری والے' ||
    rawContactTitle === 'عمران حیدر وڑائچ سمندری' ||
    rawContactTitle === 'عمران حیدر وڑائچ'
  ) {
    merged.primaryContactTitle = DEFAULT_BILTY_STATIONERY.primaryContactTitle;
  }

  merged.primaryContactPhones = isOldDefaultPhones
    ? [...DEFAULT_BILTY_STATIONERY.primaryContactPhones]
    : savedPhones;

  return merged;
}

export function buildDefaultSettingsForBranch(branch?: BranchConfig | null): AddaSettings {
  if (!branch || branch.id === WARRAICH_MINI_MAZDA_BRANCH_ID) {
    return {
      ...DEFAULT_SETTINGS,
      addaName: branch?.nameEn || DEFAULT_SETTINGS.addaName,
      addaNameUrdu: branch?.nameUr || DEFAULT_SETTINGS.addaNameUrdu,
      phone: branch?.phoneNumbers?.split(',')[0]?.trim() || DEFAULT_SETTINGS.phone,
      address: branch?.addressEn || DEFAULT_SETTINGS.address,
      addressUrdu: branch?.addressUr || DEFAULT_SETTINGS.addressUrdu,
      nextBiltyNumber: Math.max(1, Number(branch?.startingBiltySeq) || DEFAULT_SETTINGS.nextBiltyNumber),
      biltyStationery: { ...DEFAULT_BILTY_STATIONERY },
    };
  }

  const parsedPhones = (branch.phoneNumbers || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    ...DEFAULT_SETTINGS,
    addaName: branch.nameEn || DEFAULT_SETTINGS.addaName,
    addaNameUrdu: branch.nameUr || DEFAULT_SETTINGS.addaNameUrdu,
    phone: parsedPhones[0] || DEFAULT_SETTINGS.phone,
    address: branch.addressEn || DEFAULT_SETTINGS.address,
    addressUrdu: branch.addressUr || DEFAULT_SETTINGS.addressUrdu,
    driveFolderName: branch.nameEn || DEFAULT_SETTINGS.driveFolderName,
    nextBiltyNumber: Math.max(1, Number(branch.startingBiltySeq) || 300),
    biltyStationery: {
      ...DEFAULT_BILTY_STATIONERY,
      brandTitleUrdu: branch.nameUr || DEFAULT_BILTY_STATIONERY.brandTitleUrdu,
      brandSubtitleUrdu: branch.addressUr || DEFAULT_BILTY_STATIONERY.brandSubtitleUrdu,
      ...(parsedPhones.length > 0 ? { primaryContactPhones: parsedPhones.slice(0, 4) } : {}),
    },
  };
}

export function mergeImportedDriverSheets(
  existing: DriverEntry[],
  deletedIds: string[] = []
): {
  merged: DriverEntry[];
  addedCount: number;
} {
  const deletedSet = new Set(deletedIds);
  const existingIds = new Set(existing.map((d) => d.id));
  const additions = IMPORTED_DRIVER_SHEET_ENTRIES.filter(
    (entry) => !existingIds.has(entry.id) && !deletedSet.has(entry.id)
  );
  if (additions.length === 0) {
    return { merged: existing, addedCount: 0 };
  }
  return {
    merged: [...existing, ...additions],
    addedCount: additions.length,
  };
}

export function createEmptyDatabase(
  branchId: string = WARRAICH_MINI_MAZDA_BRANCH_ID,
  branch?: BranchConfig | null
): LedgerDatabase {
  const tombstones = readMiniMazdaTombstones(branchId);
  const deletedSet = new Set(tombstones.drivers);
  const shouldSeedImported = !branch || branch.id === WARRAICH_MINI_MAZDA_BRANCH_ID || branch.addaFlavor === 'mini_mazda';
  const initialDrivers = shouldSeedImported
    ? IMPORTED_DRIVER_SHEET_ENTRIES.filter((d) => !deletedSet.has(d.id))
    : [];

  return {
    version: CURRENT_SCHEMA_VERSION,
    drivers: initialDrivers,
    orders: [],
    bilties: [],
    rooznamcha: [],
    settings: buildDefaultSettingsForBranch(branch),
    syncMeta: {
      pendingChanges: 0,
      lastLocalEditAt: 0,
      lastSyncedAt: null,
      lastDriveModifiedTime: null,
    },
  };
}

export function hydrateNormalizedDatabase(
  raw: Partial<LedgerDatabase>,
  branchId: string,
  branch?: BranchConfig | null
): LedgerDatabase {
  const base = buildDefaultSettingsForBranch(branch);
  const tombstones = readMiniMazdaTombstones(branchId);
  const deletedDriverSet = new Set(tombstones.drivers);
  const deletedOrderSet = new Set(tombstones.orders);
  const deletedBiltySet = new Set(tombstones.bilties);
  const deletedRoozSet = new Set(tombstones.rooznamcha);

  const rawDrivers = Array.isArray(raw.drivers)
    ? raw.drivers.filter((d) => d && !d._deleted && !deletedDriverSet.has(d.id))
    : [];

  const shouldSeedImported =
    !branch ||
    branch.id === WARRAICH_MINI_MAZDA_BRANCH_ID ||
    branch.addaFlavor === 'mini_mazda';

  const mergedDrivers =
    shouldSeedImported &&
    rawDrivers.length === 0 &&
    (!raw.version || raw.version < CURRENT_SCHEMA_VERSION)
      ? mergeImportedDriverSheets(rawDrivers, tombstones.drivers).merged
      : rawDrivers;

  const normalizedBilties: BiltyRecord[] = Array.isArray(raw.bilties)
    ? raw.bilties
        .filter((b) => b && !b._deleted && !deletedBiltySet.has(b.id))
        .map((b) => ({
          ...b,
          biltyFee: Number(b.biltyFee) || 0,
          mazdooriFee: Number(b.mazdooriFee) || 0,
        }))
    : [];

  return {
    version: CURRENT_SCHEMA_VERSION,
    drivers: mergedDrivers,
    orders: Array.isArray(raw.orders)
      ? raw.orders
          .filter((o) => o && !o._deleted && !deletedOrderSet.has(o.id))
          .map((o) => ({
            ...o,
            status: o.status || 'new',
          }))
      : [],
    bilties: normalizedBilties,
    rooznamcha: Array.isArray(raw.rooznamcha)
      ? raw.rooznamcha.filter((r) => r && !r._deleted && !deletedRoozSet.has(r.id))
      : [],
    settings: {
      ...base,
      ...(raw.settings || {}),
      biltyStationery: migrateStationerySettings(
        raw.settings?.biltyStationery || base.biltyStationery
      ),
    },
    syncMeta: {
      pendingChanges: raw.syncMeta?.pendingChanges ?? 0,
      lastLocalEditAt: raw.syncMeta?.lastLocalEditAt ?? 0,
      lastSyncedAt: raw.syncMeta?.lastSyncedAt ?? null,
      lastDriveModifiedTime: raw.syncMeta?.lastDriveModifiedTime ?? null,
    },
  };
}

function openDatabase(branchId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(getDbName(branchId), 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains('kv')) {
        database.createObjectStore('kv');
      }
      if (!database.objectStoreNames.contains('pending_pdfs')) {
        database.createObjectStore('pending_pdfs', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function readQuickLedgerSnapshot(
  branchId: string,
  branch?: BranchConfig | null
): LedgerDatabase | null {
  try {
    const raw = safeStorage.getItem(getQuickCacheKey(branchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LedgerDatabase>;
    return hydrateNormalizedDatabase(parsed, branchId, branch);
  } catch {
    return null;
  }
}

export function writeQuickLedgerSnapshot(branchId: string, data: LedgerDatabase): void {
  try {
    safeStorage.setItem(getQuickCacheKey(branchId), JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export async function loadLedgerFromIndexedDb(
  branchId: string,
  branch?: BranchConfig | null
): Promise<LedgerDatabase> {
  try {
    const database = await openDatabase(branchId);
    const idbData = await new Promise<LedgerDatabase | undefined>((resolve, reject) => {
      const tx = database.transaction('kv', 'readonly');
      const store = tx.objectStore('kv');
      const req = store.get('ledger');
      req.onsuccess = () => resolve(req.result as LedgerDatabase | undefined);
      req.onerror = () => reject(req.error);
    });
    if (idbData) {
      const hydrated = hydrateNormalizedDatabase(idbData, branchId, branch);
      writeQuickLedgerSnapshot(branchId, hydrated);
      return hydrated;
    }
  } catch {
    // fall back to quick snapshot
  }

  const quick = readQuickLedgerSnapshot(branchId, branch);
  if (quick) return quick;
  return createEmptyDatabase(branchId, branch);
}

export async function saveLedgerToIndexedDb(
  branchId: string,
  data: LedgerDatabase
): Promise<void> {
  writeQuickLedgerSnapshot(branchId, data);
  try {
    const database = await openDatabase(branchId);
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const req = store.put(data, 'ledger');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // quick snapshot already saved
  }
}

export async function enqueuePendingPdf(
  branchId: string,
  job: PendingPdfJob
): Promise<void> {
  try {
    const database = await openDatabase(branchId);
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('pending_pdfs', 'readwrite');
      const store = tx.objectStore('pending_pdfs');
      const req = store.put(job);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore if IDB unavailable
  }
}

export async function getPendingPdfs(branchId: string): Promise<PendingPdfJob[]> {
  try {
    const database = await openDatabase(branchId);
    return await new Promise<PendingPdfJob[]>((resolve, reject) => {
      const tx = database.transaction('pending_pdfs', 'readonly');
      const store = tx.objectStore('pending_pdfs');
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PendingPdfJob[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removePendingPdf(branchId: string, id: string): Promise<void> {
  try {
    const database = await openDatabase(branchId);
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('pending_pdfs', 'readwrite');
      const store = tx.objectStore('pending_pdfs');
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteChars = atob(base64);
  const byteNumbers = new Array<number>(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  return new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
}

// ---------------------------------------------------------------------------
// Branch-Isolated Firestore Cloud Sync (`branches/{branchId}/miniMazda*`)
// ---------------------------------------------------------------------------

export function resolveMiniMazdaSyncPermissions(
  branch?: BranchConfig | null,
  explicit?: Partial<MiniMazdaSyncPermissions> | null
): MiniMazdaSyncPermissions {
  if (explicit) {
    return {
      canViewDriversOrders: explicit.canViewDriversOrders ?? true,
      canEditDriversOrders: explicit.canEditDriversOrders ?? true,
      canDeleteDriversOrders: explicit.canDeleteDriversOrders ?? true,
      canAccessCashbook: explicit.canAccessCashbook ?? true,
      canEditCashbook: explicit.canEditCashbook ?? true,
      canDeleteCashbook: explicit.canDeleteCashbook ?? true,
      canViewBilty: explicit.canViewBilty ?? true,
      canCreateBilty: explicit.canCreateBilty ?? true,
      canEditDeleteBilty: explicit.canEditDeleteBilty ?? true,
      canManageSettings: explicit.canManageSettings ?? true,
    };
  }

  // Verified Firebase Auth only: a cached email grants no Mini Mazda access.
  const email = isVerifiedCallerUser(auth.currentUser) ? auth.currentUser?.email : null;
  if (verifyEmailVerifiedOwner(auth.currentUser)) {
    return {
      canViewDriversOrders: true,
      canEditDriversOrders: true,
      canDeleteDriversOrders: true,
      canAccessCashbook: true,
      canEditCashbook: true,
      canDeleteCashbook: true,
      canViewBilty: true,
      canCreateBilty: true,
      canEditDeleteBilty: true,
      canManageSettings: true,
    };
  }

  const cachedAccess = email ? getCachedUserBranchAccess(email) : null;
  if (!cachedAccess) {
    // Fail closed for guests/unverified/no-access callers.
    return {
      canViewDriversOrders: false,
      canEditDriversOrders: false,
      canDeleteDriversOrders: false,
      canAccessCashbook: false,
      canEditCashbook: false,
      canDeleteCashbook: false,
      canViewBilty: false,
      canCreateBilty: false,
      canEditDeleteBilty: false,
      canManageSettings: false,
    };
  }

  const resolvedBranch = branch ?? getCachedBranchById(cachedAccess.branchId);
  const perms: BranchPermissions = resolveEffectivePermissions(email, cachedAccess, resolvedBranch, true);
  const isBranchAdmin =
    cachedAccess.status === 'active' &&
    (cachedAccess.presetRole === 'branch_owner' || Boolean(perms.manageBranchStaff));

  return {
    canViewDriversOrders:
      isBranchAdmin ||
      Boolean(
        perms.fleetAccess ||
          perms.createBilty ||
          perms.editDeleteBilty ||
          perms.viewAllBilties ||
          perms.viewBranchReports
      ),
    canEditDriversOrders:
      isBranchAdmin || Boolean(perms.fleetAccess || perms.createBilty || perms.editDeleteBilty),
    canDeleteDriversOrders: isBranchAdmin || Boolean(perms.editDeleteBilty),
    canAccessCashbook: isBranchAdmin || Boolean(perms.khataAccess),
    canEditCashbook: isBranchAdmin || Boolean(perms.khataAccess),
    canDeleteCashbook: isBranchAdmin || Boolean(perms.editDeleteBilty),
    canViewBilty:
      isBranchAdmin ||
      Boolean(perms.viewAllBilties || perms.createBilty || perms.editDeleteBilty),
    canCreateBilty: isBranchAdmin || Boolean(perms.createBilty || perms.editDeleteBilty),
    canEditDeleteBilty: isBranchAdmin || Boolean(perms.editDeleteBilty),
    canManageSettings: isBranchAdmin,
  };
}

enum FirestoreOpType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: FirestoreOpType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: FirestoreOpType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
    },
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

let silentRevocationInFlight = false;

async function handleMiniMazdaPermissionDenied(
  err: unknown,
  branchId: string,
  operationType: FirestoreOpType,
  path: string
): Promise<boolean> {
  if (!isPermissionDeniedError(err)) return false;
  const errInfo = buildFirestoreErrorInfo(err, operationType, path);
  console.warn('[MiniMazdaSync] Permission denied:', JSON.stringify(errInfo));

  const userEmail = auth.currentUser?.email;
  if (!userEmail || verifyEmailVerifiedOwner(auth.currentUser)) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (silentRevocationInFlight) return true;
  silentRevocationInFlight = true;
  try {
    const check = await verifyBranchAccessOnServer(userEmail, branchId);
    if (check.state === 'revoked') {
      clearDriveAccessToken();
      await clearLocalBranchAndAddaCaches({ preserveBranchesMetadata: true });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('driverdost:branch_access_revoked', { detail: { branchId } })
        );
      }
      return true;
    }
  } catch {
    // ignore transient verification errors
  } finally {
    silentRevocationInFlight = false;
  }
  return false;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function mergeRecordsLww<T extends { id: string; updatedAt?: number; _deleted?: boolean }>(
  localList: T[],
  remoteList: T[],
  deletedIds: string[],
  onTombstoneDiscovered: (id: string, deletedAt?: number) => void,
  deletedAtMap?: Record<string, number>,
  onTombstoneSuperseded?: (id: string) => void
): T[] {
  const deletedSet = new Set(deletedIds);
  const map = new Map<string, T>();

  for (const item of localList) {
    if (!item?.id) continue;
    if (item._deleted || deletedSet.has(item.id)) continue;
    map.set(item.id, item);
  }

  for (const remote of remoteList) {
    if (!remote?.id) continue;
    if (remote._deleted) {
      const remoteDeletedAt = Number(remote.updatedAt) || 0;
      const localItem = map.get(remote.id);
      if (localItem && (localItem.updatedAt || 0) > remoteDeletedAt) {
        // Local offline edit occurred strictly after the remote deletion
        continue;
      }
      deletedSet.add(remote.id);
      onTombstoneDiscovered(remote.id, remoteDeletedAt || Date.now());
      map.delete(remote.id);
      continue;
    }

    if (deletedSet.has(remote.id)) {
      const localDeletedAt = deletedAtMap?.[remote.id] || 0;
      if (localDeletedAt > 0 && (remote.updatedAt || 0) > localDeletedAt) {
        // Remote edit happened strictly after local delete -> LWW wins
        deletedSet.delete(remote.id);
        onTombstoneSuperseded?.(remote.id);
        map.set(remote.id, remote);
      }
      continue;
    }

    const localItem = map.get(remote.id);
    if (!localItem || (remote.updatedAt || 0) > (localItem.updatedAt || 0)) {
      map.set(remote.id, remote);
    }
  }

  return Array.from(map.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

const IMPORTED_SEED_UPDATED_AT = new Map<string, number>(
  IMPORTED_DRIVER_SHEET_ENTRIES.map((d) => [d.id, d.updatedAt])
);

export async function syncMiniMazdaRecordToFirestore<
  T extends { id: string; updatedAt: number; _deleted?: boolean }
>(branchId: string, collectionName: MiniMazdaCollectionName, item: T): Promise<boolean> {
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const path = `branches/${branchId}/${collectionName}/${item.id}`;
  try {
    const ref = doc(db, 'branches', branchId, collectionName, item.id);
    await setDoc(
      ref,
      stripUndefinedDeep({
        ...item,
        branchId,
        _deleted: item._deleted === true,
      }),
      { merge: true }
    );
    return true;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await handleMiniMazdaPermissionDenied(err, branchId, FirestoreOpType.WRITE, path);
    } else {
      console.warn(`[MiniMazdaSync] write warning (${collectionName}/${item.id}):`, err);
    }
    return false;
  }
}

export async function softDeleteMiniMazdaRecordInFirestore(
  branchId: string,
  collectionName: MiniMazdaCollectionName,
  tombstoneKind: MiniMazdaTombstoneKind,
  id: string,
  deletedAtMs?: number
): Promise<boolean> {
  const existingTombstones = readMiniMazdaTombstones(branchId);
  const existingDeletedAt = existingTombstones.deletedAt?.[tombstoneKind]?.[id];
  const now = deletedAtMs || existingDeletedAt || Date.now();
  addMiniMazdaTombstone(branchId, tombstoneKind, id, now);
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const path = `branches/${branchId}/${collectionName}/${id}`;
  try {
    const ref = doc(db, 'branches', branchId, collectionName, id);
    await setDoc(
      ref,
      {
        id,
        branchId,
        _deleted: true,
        _deletedAt: new Date(now).toISOString(),
        updatedAt: now,
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await handleMiniMazdaPermissionDenied(err, branchId, FirestoreOpType.DELETE, path);
    } else {
      console.warn(`[MiniMazdaSync] delete warning (${collectionName}/${id}):`, err);
    }
    return false;
  }
}

export async function syncMiniMazdaSettingsToFirestore(
  branchId: string,
  settings: AddaSettings
): Promise<boolean> {
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const path = `branches/${branchId}/miniMazdaSettings/default`;
  try {
    const ref = doc(db, 'branches', branchId, 'miniMazdaSettings', 'default');
    await setDoc(
      ref,
      stripUndefinedDeep({
        ...settings,
        branchId,
        updatedAt: settings.updatedAt || Date.now(),
      }),
      { merge: true }
    );
    return true;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await handleMiniMazdaPermissionDenied(err, branchId, FirestoreOpType.WRITE, path);
    } else {
      console.warn('[MiniMazdaSync] settings write warning:', err);
    }
    return false;
  }
}

export async function syncMiniMazdaNextBiltyNumberToFirestore(
  branchId: string,
  nextBiltyNumber: number,
  updatedAt: number = Date.now()
): Promise<boolean> {
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const path = `branches/${branchId}/miniMazdaSettings/default`;
  try {
    const ref = doc(db, 'branches', branchId, 'miniMazdaSettings', 'default');
    await setDoc(
      ref,
      {
        branchId,
        nextBiltyNumber: Math.max(1, Math.trunc(Number(nextBiltyNumber) || 300)),
        updatedAt,
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      await handleMiniMazdaPermissionDenied(err, branchId, FirestoreOpType.UPDATE, path);
    } else {
      console.warn('[MiniMazdaSync] nextBiltyNumber write warning:', err);
    }
    return false;
  }
}

export async function fetchMiniMazdaBranchFromFirestore(
  branchId: string,
  currentLedger: LedgerDatabase,
  branch?: BranchConfig | null,
  options?: { throwOnError?: boolean; permissions?: Partial<MiniMazdaSyncPermissions> }
): Promise<LedgerDatabase> {
  if (!db || !auth.currentUser || !branchId) {
    if (options?.throwOnError) {
      throw new Error('Cloud sync requires an active signed-in session.');
    }
    return currentLedger;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (options?.throwOnError) {
      throw new Error('Offline');
    }
    return currentLedger;
  }

  const perms = resolveMiniMazdaSyncPermissions(branch, options?.permissions);

  try {
    const [driversSnap, ordersSnap, biltiesSnap, roozSnap, settingsSnap] = await Promise.all([
      perms.canViewDriversOrders
        ? getDocs(collection(db, 'branches', branchId, 'miniMazdaDrivers'))
        : Promise.resolve(null),
      perms.canViewDriversOrders
        ? getDocs(collection(db, 'branches', branchId, 'miniMazdaOrders'))
        : Promise.resolve(null),
      perms.canViewBilty
        ? getDocs(collection(db, 'branches', branchId, 'miniMazdaBilties'))
        : Promise.resolve(null),
      perms.canAccessCashbook
        ? getDocs(collection(db, 'branches', branchId, 'miniMazdaRooznamcha'))
        : Promise.resolve(null),
      getDoc(doc(db, 'branches', branchId, 'miniMazdaSettings', 'default')),
    ]);

    const tombstones = readMiniMazdaTombstones(branchId);

    const remoteDrivers: DriverEntry[] = [];
    driversSnap?.forEach((d) => remoteDrivers.push({ ...(d.data() as DriverEntry), id: d.id }));

    const remoteOrders: OrderEntry[] = [];
    ordersSnap?.forEach((d) => remoteOrders.push({ ...(d.data() as OrderEntry), id: d.id }));

    const remoteBilties: BiltyRecord[] = [];
    biltiesSnap?.forEach((d) => remoteBilties.push({ ...(d.data() as BiltyRecord), id: d.id }));

    const remoteRooz: RooznamchaEntry[] = [];
    roozSnap?.forEach((d) => remoteRooz.push({ ...(d.data() as RooznamchaEntry), id: d.id }));

    const remoteSettings = settingsSnap.exists()
      ? (settingsSnap.data() as Partial<AddaSettings>)
      : null;

    // Push any offline/local edits & tombstones newer than remote (using LWW timestamp comparison, independent of pendingChanges)
    const pushOps: Array<Promise<boolean>> = [];

    const queueUnsyncedCollection = <
      T extends { id: string; updatedAt?: number; _deleted?: boolean }
    >(
      collectionName: MiniMazdaCollectionName,
      tombstoneKind: MiniMazdaTombstoneKind,
      localItems: T[],
      remoteItems: T[],
      deletedIds: string[],
      deletedAtMap: Record<string, number> | undefined,
      allowWrite: boolean,
      allowDelete: boolean
    ) => {
      const deletedSet = new Set(deletedIds);
      const remoteById = new Map(remoteItems.map((r) => [r.id, r]));

      if (allowWrite) {
        for (const item of localItems) {
          if (!item?.id || item._deleted || deletedSet.has(item.id)) continue;
          const isUneditedSeed =
            collectionName === 'miniMazdaDrivers' &&
            IMPORTED_SEED_UPDATED_AT.get(item.id) === (item.updatedAt || 0);
          if (isUneditedSeed) continue;

          const remoteItem = remoteById.get(item.id);
          const localUpdatedAt = item.updatedAt || 0;
          if (!remoteItem || localUpdatedAt > (remoteItem.updatedAt || 0)) {
            pushOps.push(
              syncMiniMazdaRecordToFirestore(branchId, collectionName, {
                ...item,
                updatedAt: localUpdatedAt || Date.now(),
              })
            );
          }
        }
      }

      if (allowDelete) {
        for (const deletedId of deletedIds) {
          const remoteItem = remoteById.get(deletedId);
          if (!remoteItem || remoteItem._deleted) continue;
          const tombTs = deletedAtMap?.[deletedId] || 0;
          if (tombTs === 0 || tombTs >= (remoteItem.updatedAt || 0)) {
            pushOps.push(
              softDeleteMiniMazdaRecordInFirestore(
                branchId,
                collectionName,
                tombstoneKind,
                deletedId,
                tombTs || Date.now()
              )
            );
          }
        }
      }
    };

    if (perms.canViewDriversOrders) {
      queueUnsyncedCollection(
        'miniMazdaDrivers',
        'drivers',
        currentLedger.drivers,
        remoteDrivers,
        tombstones.drivers,
        tombstones.deletedAt?.drivers,
        perms.canEditDriversOrders,
        perms.canDeleteDriversOrders
      );
      queueUnsyncedCollection(
        'miniMazdaOrders',
        'orders',
        currentLedger.orders,
        remoteOrders,
        tombstones.orders,
        tombstones.deletedAt?.orders,
        perms.canEditDriversOrders,
        perms.canDeleteDriversOrders
      );
    }

    if (perms.canViewBilty) {
      queueUnsyncedCollection(
        'miniMazdaBilties',
        'bilties',
        currentLedger.bilties,
        remoteBilties,
        tombstones.bilties,
        tombstones.deletedAt?.bilties,
        perms.canCreateBilty || perms.canEditDeleteBilty,
        perms.canEditDeleteBilty
      );
    }

    if (perms.canAccessCashbook) {
      queueUnsyncedCollection(
        'miniMazdaRooznamcha',
        'rooznamcha',
        currentLedger.rooznamcha,
        remoteRooz,
        tombstones.rooznamcha,
        tombstones.deletedAt?.rooznamcha,
        perms.canEditCashbook,
        perms.canDeleteCashbook
      );
    }

    const remoteSettingsTs = remoteSettings?.updatedAt || 0;
    const localSettingsTs = currentLedger.settings.updatedAt || 0;
    if (localSettingsTs > remoteSettingsTs) {
      if (perms.canManageSettings) {
        pushOps.push(syncMiniMazdaSettingsToFirestore(branchId, currentLedger.settings));
      } else if (
        perms.canCreateBilty &&
        remoteSettings &&
        (currentLedger.settings.nextBiltyNumber || 0) > (remoteSettings.nextBiltyNumber || 0)
      ) {
        pushOps.push(
          syncMiniMazdaNextBiltyNumberToFirestore(
            branchId,
            currentLedger.settings.nextBiltyNumber,
            localSettingsTs
          )
        );
      }
    }

    if (pushOps.length > 0) {
      const pushResults = await Promise.all(pushOps);
      if (pushResults.some((ok) => !ok)) {
        throw new Error('Partial Firestore sync failure');
      }
    }

    const mergedDrivers = perms.canViewDriversOrders
      ? mergeRecordsLww(
          currentLedger.drivers,
          remoteDrivers,
          tombstones.drivers,
          (id, deletedAt) => addMiniMazdaTombstone(branchId, 'drivers', id, deletedAt),
          tombstones.deletedAt?.drivers,
          (id) => removeMiniMazdaTombstone(branchId, 'drivers', id)
        )
      : currentLedger.drivers;

    const mergedOrders = perms.canViewDriversOrders
      ? mergeRecordsLww(
          currentLedger.orders,
          remoteOrders,
          tombstones.orders,
          (id, deletedAt) => addMiniMazdaTombstone(branchId, 'orders', id, deletedAt),
          tombstones.deletedAt?.orders,
          (id) => removeMiniMazdaTombstone(branchId, 'orders', id)
        )
      : currentLedger.orders;

    const mergedBilties = perms.canViewBilty
      ? mergeRecordsLww(
          currentLedger.bilties,
          remoteBilties,
          tombstones.bilties,
          (id, deletedAt) => addMiniMazdaTombstone(branchId, 'bilties', id, deletedAt),
          tombstones.deletedAt?.bilties,
          (id) => removeMiniMazdaTombstone(branchId, 'bilties', id)
        )
      : currentLedger.bilties;

    const mergedRooz = perms.canAccessCashbook
      ? mergeRecordsLww(
          currentLedger.rooznamcha,
          remoteRooz,
          tombstones.rooznamcha,
          (id, deletedAt) => addMiniMazdaTombstone(branchId, 'rooznamcha', id, deletedAt),
          tombstones.deletedAt?.rooznamcha,
          (id) => removeMiniMazdaTombstone(branchId, 'rooznamcha', id)
        )
      : [];

    const defaultSettings = buildDefaultSettingsForBranch(branch);
    let nextSettings = currentLedger.settings;
    if (remoteSettings) {
      const maxBiltyNum = Math.max(
        Number(currentLedger.settings.nextBiltyNumber) || 300,
        Number(remoteSettings.nextBiltyNumber) || 300
      );
      if ((remoteSettings.updatedAt || 0) >= (currentLedger.settings.updatedAt || 0)) {
        nextSettings = {
          ...defaultSettings,
          ...currentLedger.settings,
          ...remoteSettings,
          nextBiltyNumber: maxBiltyNum,
          biltyStationery: migrateStationerySettings(
            remoteSettings.biltyStationery || currentLedger.settings.biltyStationery
          ),
        };
      } else if (maxBiltyNum !== currentLedger.settings.nextBiltyNumber) {
        nextSettings = {
          ...currentLedger.settings,
          nextBiltyNumber: maxBiltyNum,
        };
      }
    }

    const reconciled = hydrateNormalizedDatabase(
      {
        ...currentLedger,
        drivers: mergedDrivers,
        orders: mergedOrders,
        bilties: mergedBilties,
        rooznamcha: mergedRooz,
        settings: nextSettings,
        syncMeta: {
          ...currentLedger.syncMeta,
          pendingChanges: 0,
          lastSyncedAt: Date.now(),
        },
      },
      branchId,
      branch
    );

    await saveLedgerToIndexedDb(branchId, reconciled);
    return reconciled;
  } catch (err) {
    const path = `branches/${branchId}/miniMazda`;
    if (isPermissionDeniedError(err)) {
      await handleMiniMazdaPermissionDenied(err, branchId, FirestoreOpType.LIST, path);
      if (options?.throwOnError) {
        throw new Error(JSON.stringify(buildFirestoreErrorInfo(err, FirestoreOpType.LIST, path)));
      }
    } else {
      console.warn('[MiniMazdaSync] fetch warning:', err);
      if (options?.throwOnError) {
        throw err;
      }
    }
    return currentLedger;
  }
}

export function subscribeMiniMazdaBranchRealtime(
  branchId: string,
  onRemotePatch: (patch: {
    drivers?: DriverEntry[];
    orders?: OrderEntry[];
    bilties?: BiltyRecord[];
    rooznamcha?: RooznamchaEntry[];
    settings?: Partial<AddaSettings>;
  }) => void,
  options?: { permissions?: Partial<MiniMazdaSyncPermissions>; branch?: BranchConfig | null }
): Unsubscribe {
  if (!db || !auth.currentUser || !branchId) return () => {};

  const perms = resolveMiniMazdaSyncPermissions(options?.branch, options?.permissions);
  const unsubs: Unsubscribe[] = [];

  try {
    if (perms.canViewDriversOrders) {
      unsubs.push(
        onSnapshot(
          collection(db, 'branches', branchId, 'miniMazdaDrivers'),
          (snap) => {
            const list: DriverEntry[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as DriverEntry), id: d.id }));
            onRemotePatch({ drivers: list });
          },
          (err) => {
            void handleMiniMazdaPermissionDenied(
              err,
              branchId,
              FirestoreOpType.LIST,
              `branches/${branchId}/miniMazdaDrivers`
            );
          }
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'branches', branchId, 'miniMazdaOrders'),
          (snap) => {
            const list: OrderEntry[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as OrderEntry), id: d.id }));
            onRemotePatch({ orders: list });
          },
          (err) => {
            void handleMiniMazdaPermissionDenied(
              err,
              branchId,
              FirestoreOpType.LIST,
              `branches/${branchId}/miniMazdaOrders`
            );
          }
        )
      );
    }

    if (perms.canViewBilty) {
      unsubs.push(
        onSnapshot(
          collection(db, 'branches', branchId, 'miniMazdaBilties'),
          (snap) => {
            const list: BiltyRecord[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as BiltyRecord), id: d.id }));
            onRemotePatch({ bilties: list });
          },
          (err) => {
            void handleMiniMazdaPermissionDenied(
              err,
              branchId,
              FirestoreOpType.LIST,
              `branches/${branchId}/miniMazdaBilties`
            );
          }
        )
      );
    }

    if (perms.canAccessCashbook) {
      unsubs.push(
        onSnapshot(
          collection(db, 'branches', branchId, 'miniMazdaRooznamcha'),
          (snap) => {
            const list: RooznamchaEntry[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as RooznamchaEntry), id: d.id }));
            onRemotePatch({ rooznamcha: list });
          },
          (err) => {
            void handleMiniMazdaPermissionDenied(
              err,
              branchId,
              FirestoreOpType.LIST,
              `branches/${branchId}/miniMazdaRooznamcha`
            );
          }
        )
      );
    }

    unsubs.push(
      onSnapshot(
        doc(db, 'branches', branchId, 'miniMazdaSettings', 'default'),
        (snap) => {
          if (snap.exists()) {
            onRemotePatch({ settings: snap.data() as Partial<AddaSettings> });
          }
        },
        (err) => {
          void handleMiniMazdaPermissionDenied(
            err,
            branchId,
            FirestoreOpType.GET,
            `branches/${branchId}/miniMazdaSettings/default`
          );
        }
      )
    );
  } catch {
    // ignore realtime subscribe errors
  }

  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
  };
}

export function applyRemotePatchToLedger(
  branchId: string,
  currentLedger: LedgerDatabase,
  patch: {
    drivers?: DriverEntry[];
    orders?: OrderEntry[];
    bilties?: BiltyRecord[];
    rooznamcha?: RooznamchaEntry[];
    settings?: Partial<AddaSettings>;
  },
  branch?: BranchConfig | null
): LedgerDatabase {
  const tombstones = readMiniMazdaTombstones(branchId);
  let nextDrivers = currentLedger.drivers;
  let nextOrders = currentLedger.orders;
  let nextBilties = currentLedger.bilties;
  let nextRooz = currentLedger.rooznamcha;
  let nextSettings = currentLedger.settings;

  if (patch.drivers) {
    nextDrivers = mergeRecordsLww(
      currentLedger.drivers,
      patch.drivers,
      tombstones.drivers,
      (id, deletedAt) => addMiniMazdaTombstone(branchId, 'drivers', id, deletedAt),
      tombstones.deletedAt?.drivers,
      (id) => removeMiniMazdaTombstone(branchId, 'drivers', id)
    );
  }
  if (patch.orders) {
    nextOrders = mergeRecordsLww(
      currentLedger.orders,
      patch.orders,
      tombstones.orders,
      (id, deletedAt) => addMiniMazdaTombstone(branchId, 'orders', id, deletedAt),
      tombstones.deletedAt?.orders,
      (id) => removeMiniMazdaTombstone(branchId, 'orders', id)
    );
  }
  if (patch.bilties) {
    nextBilties = mergeRecordsLww(
      currentLedger.bilties,
      patch.bilties,
      tombstones.bilties,
      (id, deletedAt) => addMiniMazdaTombstone(branchId, 'bilties', id, deletedAt),
      tombstones.deletedAt?.bilties,
      (id) => removeMiniMazdaTombstone(branchId, 'bilties', id)
    );
  }
  if (patch.rooznamcha) {
    nextRooz = mergeRecordsLww(
      currentLedger.rooznamcha,
      patch.rooznamcha,
      tombstones.rooznamcha,
      (id, deletedAt) => addMiniMazdaTombstone(branchId, 'rooznamcha', id, deletedAt),
      tombstones.deletedAt?.rooznamcha,
      (id) => removeMiniMazdaTombstone(branchId, 'rooznamcha', id)
    );
  }
  if (patch.settings) {
    const remoteTs = patch.settings.updatedAt || 0;
    const localTs = currentLedger.settings.updatedAt || 0;
    const maxBiltyNum = Math.max(
      Number(currentLedger.settings.nextBiltyNumber) || 300,
      Number(patch.settings.nextBiltyNumber) || 300
    );
    if (remoteTs >= localTs) {
      const defaults = buildDefaultSettingsForBranch(branch);
      nextSettings = {
        ...defaults,
        ...currentLedger.settings,
        ...patch.settings,
        nextBiltyNumber: maxBiltyNum,
        biltyStationery: migrateStationerySettings(
          patch.settings.biltyStationery || currentLedger.settings.biltyStationery
        ),
      };
    } else if (maxBiltyNum !== currentLedger.settings.nextBiltyNumber) {
      nextSettings = {
        ...currentLedger.settings,
        nextBiltyNumber: maxBiltyNum,
      };
    }
  }

  return hydrateNormalizedDatabase(
    {
      ...currentLedger,
      drivers: nextDrivers,
      orders: nextOrders,
      bilties: nextBilties,
      rooznamcha: nextRooz,
      settings: nextSettings,
    },
    branchId,
    branch
  );
}

const inFlightReconcileMap = new Map<string, Promise<boolean>>();

/**
 * Reconciles offline Mini Mazda ledger changes with Firestore whenever connectivity returns
 * or auth/branch state settles. Deduplicates concurrent runs per branchId.
 */
export async function reconcileActiveMiniMazdaBranch(): Promise<boolean> {
  if (!db || !auth.currentUser) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const userEmail = auth.currentUser.email;
  const activeId = getActiveBranchId();
  const activeBranch = activeId ? getCachedBranchById(activeId) : null;

  const targetBranchIds = new Set<string>();
  if (activeBranch && isMiniMazdaBranch(activeBranch)) {
    targetBranchIds.add(activeBranch.id);
  }
  if (verifyEmailVerifiedOwner(auth.currentUser)) {
    const miniSnapshot = readQuickLedgerSnapshot(WARRAICH_MINI_MAZDA_BRANCH_ID);
    if (miniSnapshot && miniSnapshot.syncMeta.pendingChanges > 0) {
      targetBranchIds.add(WARRAICH_MINI_MAZDA_BRANCH_ID);
    }
  }

  if (targetBranchIds.size === 0) return false;

  const results = await Promise.all(
    Array.from(targetBranchIds).map((targetId) => {
      const existing = inFlightReconcileMap.get(targetId);
      if (existing) return existing;

      const job = (async () => {
        try {
          const targetBranch = getCachedBranchById(targetId);
          const localDb = await loadLedgerFromIndexedDb(targetId, targetBranch);
          const reconciled = await fetchMiniMazdaBranchFromFirestore(
            targetId,
            localDb,
            targetBranch
          );
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('driverdost:mini_mazda_synced', {
                detail: { branchId: targetId, ledger: reconciled },
              })
            );
          }
          return true;
        } catch {
          return false;
        } finally {
          inFlightReconcileMap.delete(targetId);
        }
      })();

      inFlightReconcileMap.set(targetId, job);
      return job;
    })
  );

  return results.some(Boolean);
}

/**
 * Broadcasts an updated branch-scoped register ledger so open Adda workspaces
 * and Munshi views refresh immediately without cross-branch leakage.
 */
export function dispatchMiniMazdaLedgerChanged(
  branchId: string,
  ledger: LedgerDatabase
): void {
  if (typeof window === 'undefined' || !branchId) return;
  window.dispatchEvent(
    new CustomEvent('driverdost:mini_mazda_synced', {
      detail: { branchId, ledger },
    })
  );
}

