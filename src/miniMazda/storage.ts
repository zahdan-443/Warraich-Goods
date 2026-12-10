import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import type { BranchConfig } from '../types';
import { WARRAICH_MINI_MAZDA_BRANCH_ID } from '../utils/authUtils';
import { auth, db } from '../utils/firebase';
import { safeStorage } from '../utils/storageCore';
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

export interface MiniMazdaTombstones {
  drivers: string[];
  orders: string[];
  bilties: string[];
  rooznamcha: string[];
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

export function readMiniMazdaTombstones(branchId: string): MiniMazdaTombstones {
  try {
    const raw = safeStorage.getItem(getTombstoneKey(branchId));
    if (!raw) return { drivers: [], orders: [], bilties: [], rooznamcha: [] };
    const parsed = JSON.parse(raw) as Partial<MiniMazdaTombstones>;
    return {
      drivers: Array.isArray(parsed.drivers) ? parsed.drivers : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      bilties: Array.isArray(parsed.bilties) ? parsed.bilties : [],
      rooznamcha: Array.isArray(parsed.rooznamcha) ? parsed.rooznamcha : [],
    };
  } catch {
    return { drivers: [], orders: [], bilties: [], rooznamcha: [] };
  }
}

export function addMiniMazdaTombstone(
  branchId: string,
  kind: keyof MiniMazdaTombstones,
  id: string
): void {
  if (!id) return;
  const current = readMiniMazdaTombstones(branchId);
  if (!current[kind].includes(id)) {
    current[kind] = [...current[kind], id];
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

function hydrateNormalizedDatabase(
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

  const mergedDrivers =
    rawDrivers.length === 0 && (!raw.version || raw.version < CURRENT_SCHEMA_VERSION)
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
      ? raw.orders.filter((o) => o && !o._deleted && !deletedOrderSet.has(o.id))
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
  onTombstoneDiscovered: (id: string) => void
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
      deletedSet.add(remote.id);
      onTombstoneDiscovered(remote.id);
      const localItem = map.get(remote.id);
      if (!localItem || (remote.updatedAt || 0) >= (localItem.updatedAt || 0)) {
        map.delete(remote.id);
      }
      continue;
    }
    if (deletedSet.has(remote.id)) continue;
    const localItem = map.get(remote.id);
    if (!localItem || (remote.updatedAt || 0) >= (localItem.updatedAt || 0)) {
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
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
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
    console.warn(`[MiniMazdaSync] write warning (${collectionName}/${item.id}):`, err);
    return false;
  }
}

export async function softDeleteMiniMazdaRecordInFirestore(
  branchId: string,
  collectionName: MiniMazdaCollectionName,
  tombstoneKind: keyof MiniMazdaTombstones,
  id: string
): Promise<boolean> {
  addMiniMazdaTombstone(branchId, tombstoneKind, id);
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  try {
    const now = Date.now();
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
    console.warn(`[MiniMazdaSync] delete warning (${collectionName}/${id}):`, err);
    return false;
  }
}

export async function syncMiniMazdaSettingsToFirestore(
  branchId: string,
  settings: AddaSettings
): Promise<boolean> {
  if (!db || !auth.currentUser || !branchId) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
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
    console.warn('[MiniMazdaSync] settings write warning:', err);
    return false;
  }
}

export async function fetchMiniMazdaBranchFromFirestore(
  branchId: string,
  currentLedger: LedgerDatabase,
  branch?: BranchConfig | null,
  options?: { throwOnError?: boolean }
): Promise<LedgerDatabase> {
  if (!db || !auth.currentUser || !branchId) {
    if (options?.throwOnError) {
      throw new Error('Cloud sync requires an active signed-in session.');
    }
    return currentLedger;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    if (options?.throwOnError) {
      throw new Error('Offline');
    }
    return currentLedger;
  }

  try {
    const [driversSnap, ordersSnap, biltiesSnap, roozSnap, settingsSnap] = await Promise.all([
      getDocs(collection(db, 'branches', branchId, 'miniMazdaDrivers')),
      getDocs(collection(db, 'branches', branchId, 'miniMazdaOrders')),
      getDocs(collection(db, 'branches', branchId, 'miniMazdaBilties')),
      getDocs(collection(db, 'branches', branchId, 'miniMazdaRooznamcha')),
      getDoc(doc(db, 'branches', branchId, 'miniMazdaSettings', 'default')),
    ]);

    const tombstones = readMiniMazdaTombstones(branchId);

    const remoteDrivers: DriverEntry[] = [];
    driversSnap.forEach((d) => remoteDrivers.push({ ...(d.data() as DriverEntry), id: d.id }));

    const remoteOrders: OrderEntry[] = [];
    ordersSnap.forEach((d) => remoteOrders.push({ ...(d.data() as OrderEntry), id: d.id }));

    const remoteBilties: BiltyRecord[] = [];
    biltiesSnap.forEach((d) => remoteBilties.push({ ...(d.data() as BiltyRecord), id: d.id }));

    const remoteRooz: RooznamchaEntry[] = [];
    roozSnap.forEach((d) => remoteRooz.push({ ...(d.data() as RooznamchaEntry), id: d.id }));

    const remoteSettings = settingsSnap.exists()
      ? (settingsSnap.data() as Partial<AddaSettings>)
      : null;

    // If there are pending local edits (e.g., created offline), push unsynced local records & tombstones first
    if (currentLedger.syncMeta.pendingChanges > 0) {
      const lastSynced = currentLedger.syncMeta.lastSyncedAt || 0;
      const pushOps: Array<Promise<boolean>> = [];

      const queueUnsyncedCollection = <
        T extends { id: string; updatedAt?: number; _deleted?: boolean }
      >(
        collectionName: MiniMazdaCollectionName,
        tombstoneKind: keyof MiniMazdaTombstones,
        localItems: T[],
        remoteItems: T[],
        deletedIds: string[]
      ) => {
        const deletedSet = new Set(deletedIds);
        const remoteById = new Map(remoteItems.map((r) => [r.id, r]));

        for (const item of localItems) {
          if (!item?.id || item._deleted || deletedSet.has(item.id)) continue;
          const isUneditedSeed =
            collectionName === 'miniMazdaDrivers' &&
            IMPORTED_SEED_UPDATED_AT.get(item.id) === (item.updatedAt || 0);
          if (isUneditedSeed) continue;

          const remoteItem = remoteById.get(item.id);
          const localUpdatedAt = item.updatedAt || 0;
          if (remoteItem && (remoteItem.updatedAt || 0) >= localUpdatedAt) continue;
          if (!remoteItem || localUpdatedAt > lastSynced) {
            pushOps.push(
              syncMiniMazdaRecordToFirestore(branchId, collectionName, {
                ...item,
                updatedAt: localUpdatedAt || Date.now(),
              })
            );
          }
        }

        for (const deletedId of deletedIds) {
          const remoteItem = remoteById.get(deletedId);
          if (remoteItem && !remoteItem._deleted) {
            pushOps.push(
              softDeleteMiniMazdaRecordInFirestore(
                branchId,
                collectionName,
                tombstoneKind,
                deletedId
              )
            );
          }
        }
      };

      queueUnsyncedCollection(
        'miniMazdaDrivers',
        'drivers',
        currentLedger.drivers,
        remoteDrivers,
        tombstones.drivers
      );
      queueUnsyncedCollection(
        'miniMazdaOrders',
        'orders',
        currentLedger.orders,
        remoteOrders,
        tombstones.orders
      );
      queueUnsyncedCollection(
        'miniMazdaBilties',
        'bilties',
        currentLedger.bilties,
        remoteBilties,
        tombstones.bilties
      );
      queueUnsyncedCollection(
        'miniMazdaRooznamcha',
        'rooznamcha',
        currentLedger.rooznamcha,
        remoteRooz,
        tombstones.rooznamcha
      );

      if (
        (currentLedger.settings.updatedAt || 0) >
        Math.max(lastSynced, remoteSettings?.updatedAt || 0)
      ) {
        pushOps.push(syncMiniMazdaSettingsToFirestore(branchId, currentLedger.settings));
      }

      if (pushOps.length > 0) {
        const pushResults = await Promise.all(pushOps);
        if (pushResults.some((ok) => !ok)) {
          throw new Error('Partial Firestore sync failure');
        }
      }
    }

    const mergedDrivers = mergeRecordsLww(
      currentLedger.drivers,
      remoteDrivers,
      tombstones.drivers,
      (id) => addMiniMazdaTombstone(branchId, 'drivers', id)
    );
    const mergedOrders = mergeRecordsLww(
      currentLedger.orders,
      remoteOrders,
      tombstones.orders,
      (id) => addMiniMazdaTombstone(branchId, 'orders', id)
    );
    const mergedBilties = mergeRecordsLww(
      currentLedger.bilties,
      remoteBilties,
      tombstones.bilties,
      (id) => addMiniMazdaTombstone(branchId, 'bilties', id)
    );
    const mergedRooz = mergeRecordsLww(
      currentLedger.rooznamcha,
      remoteRooz,
      tombstones.rooznamcha,
      (id) => addMiniMazdaTombstone(branchId, 'rooznamcha', id)
    );

    const defaultSettings = buildDefaultSettingsForBranch(branch);
    let nextSettings = currentLedger.settings;
    if (
      remoteSettings &&
      (remoteSettings.updatedAt || 0) >= (currentLedger.settings.updatedAt || 0)
    ) {
      nextSettings = {
        ...defaultSettings,
        ...currentLedger.settings,
        ...remoteSettings,
        biltyStationery: migrateStationerySettings(
          remoteSettings.biltyStationery || currentLedger.settings.biltyStationery
        ),
      };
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
    console.warn('[MiniMazdaSync] fetch warning:', err);
    if (options?.throwOnError) {
      throw err;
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
  }) => void
): Unsubscribe {
  if (!db || !auth.currentUser || !branchId) return () => {};

  const unsubs: Unsubscribe[] = [];

  try {
    unsubs.push(
      onSnapshot(
        collection(db, 'branches', branchId, 'miniMazdaDrivers'),
        (snap) => {
          const list: DriverEntry[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as DriverEntry), id: d.id }));
          onRemotePatch({ drivers: list });
        },
        () => {}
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
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, 'branches', branchId, 'miniMazdaBilties'),
        (snap) => {
          const list: BiltyRecord[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as BiltyRecord), id: d.id }));
          onRemotePatch({ bilties: list });
        },
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, 'branches', branchId, 'miniMazdaRooznamcha'),
        (snap) => {
          const list: RooznamchaEntry[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as RooznamchaEntry), id: d.id }));
          onRemotePatch({ rooznamcha: list });
        },
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        doc(db, 'branches', branchId, 'miniMazdaSettings', 'default'),
        (snap) => {
          if (snap.exists()) {
            onRemotePatch({ settings: snap.data() as Partial<AddaSettings> });
          }
        },
        () => {}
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
    nextDrivers = mergeRecordsLww(currentLedger.drivers, patch.drivers, tombstones.drivers, (id) =>
      addMiniMazdaTombstone(branchId, 'drivers', id)
    );
  }
  if (patch.orders) {
    nextOrders = mergeRecordsLww(currentLedger.orders, patch.orders, tombstones.orders, (id) =>
      addMiniMazdaTombstone(branchId, 'orders', id)
    );
  }
  if (patch.bilties) {
    nextBilties = mergeRecordsLww(currentLedger.bilties, patch.bilties, tombstones.bilties, (id) =>
      addMiniMazdaTombstone(branchId, 'bilties', id)
    );
  }
  if (patch.rooznamcha) {
    nextRooz = mergeRecordsLww(
      currentLedger.rooznamcha,
      patch.rooznamcha,
      tombstones.rooznamcha,
      (id) => addMiniMazdaTombstone(branchId, 'rooznamcha', id)
    );
  }
  if (patch.settings) {
    const remoteTs = patch.settings.updatedAt || 0;
    const localTs = currentLedger.settings.updatedAt || 0;
    if (remoteTs >= localTs) {
      const defaults = buildDefaultSettingsForBranch(branch);
      nextSettings = {
        ...defaults,
        ...currentLedger.settings,
        ...patch.settings,
        biltyStationery: migrateStationerySettings(
          patch.settings.biltyStationery || currentLedger.settings.biltyStationery
        ),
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
