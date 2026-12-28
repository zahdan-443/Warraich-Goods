/**
 * Driver Dost - Multi-Branch & Role-Based Staff Access Service
 *
 * Manages:
 * - Branch definitions (immutable branchCode, address, phones, starting Bilty seq, owner Gmail)
 * - Staff membership (`branches/{branchId}/members/{emailKey}`), salutation & permissions
 * - Creator-locked legal identity vs Branch Owner editable profile details
 * - Real-time self-access resolution via collectionGroup('members') without any public user directory
 */

import * as firestoreSdk from 'firebase/firestore';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  where,
  writeBatch
} from 'firebase/firestore';
import type {
  BranchConfig,
  BranchPermissions,
  BranchPresetRole,
  BranchSalutation,
  BranchStaffMember,
  UserBranchAccess
} from '../types';
import { auth, db } from './firebase';
import {
  DEFAULT_HEAD_OFFICE_BRANCH_ID,
  LEGACY_HEAD_OFFICE_BRANCH_ID,
  WARRAICH_MINI_MAZDA_BRANCH_ID,
  filterStaffRosterExcludingCreator,
  getPresetPermissions,
  isHeadOfficeBranchId,
  isMiniMazdaBranch,
  isOwnerEmail,
  normalizeBranchPermissions,
  normalizeEmail,
  normalizeSalutation,
  verifyEmailVerifiedOwner
} from './authUtils';
import {
  DEFAULT_HEAD_OFFICE_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
  getCachedBranchById,
  getCachedBranches,
  setCachedBranches
} from './branchContext';
import { safeStorage } from './storageCore';

export enum BranchFirestoreOp {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface BranchFirestoreErrorInfo {
  error: string;
  operationType: BranchFirestoreOp;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  };
}

function buildFirestoreErrorInfo(
  error: unknown,
  operationType: BranchFirestoreOp,
  path: string | null
): BranchFirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified
    }
  };
}

function logBranchFirestoreWarning(
  error: unknown,
  operationType: BranchFirestoreOp,
  path: string | null
): void {
  const info = buildFirestoreErrorInfo(error, operationType, path);
  console.warn('[BranchService] Firestore notice:', JSON.stringify(info));
}

function throwBranchFirestoreError(
  error: unknown,
  operationType: BranchFirestoreOp,
  path: string | null
): never {
  const info = buildFirestoreErrorInfo(error, operationType, path);
  console.error('[BranchService] Firestore Error:', JSON.stringify(info));
  throw new Error(JSON.stringify(info));
}

const USER_ACCESS_CACHE_PREFIX = 'wg_user_branch_access_v1_';
const BRANCH_STAFF_CACHE_PREFIX = 'wg_branch_staff_v1_';
const LEGACY_SIGNED_IN_DIR_CACHE_KEY = 'wg_signed_in_directory_v1';

// Clean up any legacy cached directory blob
try {
  safeStorage.removeItem(LEGACY_SIGNED_IN_DIR_CACHE_KEY);
} catch {
  // ignore
}

export function slugifyBranchId(nameEn: string): string {
  const clean = String(nameEn || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 6);
  return clean ? `${clean}_${suffix}` : `branch_${Date.now()}`;
}

export function normalizeBranchCode(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
}

export function suggestBranchCode(nameEn: string, existingCodes: string[]): string {
  const letters = normalizeBranchCode(
    String(nameEn || '')
      .replace(/[^A-Za-z]/g, '')
  );
  const words = String(nameEn || '')
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  let base = '';
  if (words.length >= 2) {
    base = words.map(w => w[0]).join('').replace(/[^A-Z]/g, '').slice(0, 3);
  }
  if (base.length < 2) {
    base = letters.slice(0, 3);
  }
  if (base.length < 2) {
    base = 'BR';
  }
  const taken = new Set(existingCodes.map(c => normalizeBranchCode(c)).filter(Boolean));
  if (!taken.has(base)) return base;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const prefix2 = base.slice(0, 2);
  for (const ch of alphabet) {
    const candidate = `${prefix2}${ch}`;
    if (!taken.has(candidate)) return candidate;
  }
  return base;
}

export function getCachedUserBranchAccess(email?: string | null): UserBranchAccess | null {
  const clean = normalizeEmail(email);
  if (!clean || isOwnerEmail(clean)) return null;
  try {
    const raw = safeStorage.getItem(`${USER_ACCESS_CACHE_PREFIX}${clean}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserBranchAccess;
    if (!parsed || !parsed.branchId) return null;
    return {
      ...parsed,
      branchId:
        parsed.branchId === LEGACY_HEAD_OFFICE_BRANCH_ID
          ? DEFAULT_HEAD_OFFICE_BRANCH_ID
          : parsed.branchId,
      salutation: normalizeSalutation(parsed.salutation)
    };
  } catch {
    return null;
  }
}

export function setCachedUserBranchAccess(email: string, access: UserBranchAccess | null): void {
  const clean = normalizeEmail(email);
  if (!clean || isOwnerEmail(clean)) return;
  try {
    if (access) {
      safeStorage.setItem(`${USER_ACCESS_CACHE_PREFIX}${clean}`, JSON.stringify(access));
    } else {
      safeStorage.removeItem(`${USER_ACCESS_CACHE_PREFIX}${clean}`);
    }
  } catch {
    // ignore
  }
}

export function getCachedBranchStaff(branchId: string): BranchStaffMember[] {
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  try {
    const raw =
      safeStorage.getItem(`${BRANCH_STAFF_CACHE_PREFIX}${canonical}`) ||
      (canonical === DEFAULT_HEAD_OFFICE_BRANCH_ID
        ? safeStorage.getItem(`${BRANCH_STAFF_CACHE_PREFIX}${LEGACY_HEAD_OFFICE_BRANCH_ID}`)
        : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? filterStaffRosterExcludingCreator(parsed).map(m => ({
          ...m,
          salutation: normalizeSalutation(m.salutation)
        }))
      : [];
  } catch {
    return [];
  }
}

function setCachedBranchStaff(branchId: string, staff: BranchStaffMember[]): void {
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  const filtered = filterStaffRosterExcludingCreator(staff).map(m => ({
    ...m,
    branchId: canonical,
    salutation: normalizeSalutation(m.salutation)
  }));
  try {
    safeStorage.setItem(`${BRANCH_STAFF_CACHE_PREFIX}${canonical}`, JSON.stringify(filtered));
  } catch {
    // ignore
  }
}

/**
 * Ensures the canonical Head Office branch (`branches/head`) exists in Firestore for the App Creator.
 */
export async function ensureHeadOfficeBranchInFirestore(): Promise<void> {
  if (!db || !auth.currentUser || !verifyEmailVerifiedOwner(auth.currentUser)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const headRef = doc(db, 'branches', DEFAULT_HEAD_OFFICE_BRANCH_ID);
  try {
    const snap = await getDoc(headRef);
    if (!snap.exists()) {
      // Carry over custom Head Office profile fields if legacy branches/samundri exists
      let seedProfile: BranchConfig = DEFAULT_HEAD_OFFICE_BRANCH;
      try {
        const legacySnap = await getDoc(doc(db, 'branches', LEGACY_HEAD_OFFICE_BRANCH_ID));
        if (legacySnap.exists()) {
          const legacyData = legacySnap.data() as BranchConfig;
          seedProfile = {
            ...DEFAULT_HEAD_OFFICE_BRANCH,
            ...legacyData,
            id: DEFAULT_HEAD_OFFICE_BRANCH_ID,
            isHeadOffice: true
          };
        }
      } catch {
        // non-fatal legacy lookup
      }

      const nowIso = new Date().toISOString();
      await setDoc(
        headRef,
        {
          ...seedProfile,
          id: DEFAULT_HEAD_OFFICE_BRANCH_ID,
          isHeadOffice: true,
          createdBy: normalizeEmail(auth.currentUser.email),
          createdAt: seedProfile.createdAt || nowIso,
          updatedAt: nowIso
        },
        { merge: true }
      );
    }
  } catch (err) {
    logBranchFirestoreWarning(err, BranchFirestoreOp.WRITE, `branches/${DEFAULT_HEAD_OFFICE_BRANCH_ID}`);
  }
}

/** Backwards-compatible alias */
export const ensureSamundriBranchInFirestore = ensureHeadOfficeBranchInFirestore;

function normalizeFetchedBranch(raw: BranchConfig, fallbackId?: string): BranchConfig {
  const canonicalId = (raw.id || fallbackId) === LEGACY_HEAD_OFFICE_BRANCH_ID
    ? DEFAULT_HEAD_OFFICE_BRANCH_ID
    : (raw.id || fallbackId || DEFAULT_HEAD_OFFICE_BRANCH_ID);
  const isMini = isMiniMazdaBranch({ id: canonicalId, addaFlavor: raw.addaFlavor });
  const minSeq = isMini ? 1 : 1001;
  const defaultSeq = isMini ? 300 : 1001;
  return {
    ...raw,
    id: canonicalId,
    ...(isMini ? { addaFlavor: 'mini_mazda' as const } : raw.addaFlavor ? { addaFlavor: raw.addaFlavor } : {}),
    startingBiltySeq: Math.max(minSeq, Number(raw.startingBiltySeq) || defaultSeq)
  };
}

/**
 * Ensures the canonical Warraich Mini Mazda branch (`branches/warraich_mini_mazda`) exists in Firestore for the App Creator.
 */
export async function ensureWarraichMiniMazdaBranchInFirestore(): Promise<void> {
  if (!db || !auth.currentUser || !verifyEmailVerifiedOwner(auth.currentUser)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const miniRef = doc(db, 'branches', WARRAICH_MINI_MAZDA_BRANCH_ID);
  try {
    const snap = await getDoc(miniRef);
    const nowIso = new Date().toISOString();
    if (!snap.exists()) {
      await setDoc(
        miniRef,
        {
          ...DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
          createdBy: normalizeEmail(auth.currentUser.email),
          createdAt: nowIso,
          updatedAt: nowIso
        },
        { merge: true }
      );
      const existing = getCachedBranches().filter(b => b.id !== WARRAICH_MINI_MAZDA_BRANCH_ID);
      setCachedBranches([...existing, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH]);
    } else {
      const normalized = normalizeFetchedBranch(snap.data() as BranchConfig, snap.id);
      const existing = getCachedBranches().filter(b => b.id !== WARRAICH_MINI_MAZDA_BRANCH_ID);
      setCachedBranches([...existing, normalized]);
    }

    const biltyCounterRef = doc(db, 'branches', WARRAICH_MINI_MAZDA_BRANCH_ID, 'counters', 'bilty');
    const biltyCounterSnap = await getDoc(biltyCounterRef).catch(() => null);
    if (biltyCounterSnap && !biltyCounterSnap.exists()) {
      const seedVal = Math.max(0, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.startingBiltySeq - 1);
      await setDoc(biltyCounterRef, {
        branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
        nextSeq: seedVal + 1,
        currentValue: seedVal,
        value: seedVal,
        updatedAt: nowIso
      }).catch(() => {});
    }
  } catch (err) {
    logBranchFirestoreWarning(err, BranchFirestoreOp.WRITE, `branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}`);
  }
}

export async function fetchAllBranches(): Promise<BranchConfig[]> {
  if (!db || !auth.currentUser || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return getCachedBranches();
  }

  try {
    if (verifyEmailVerifiedOwner(auth.currentUser)) {
      const snap = await getDocs(collection(db, 'branches'));
      const list: BranchConfig[] = [];
      snap.forEach(d => {
        const data = d.data() as BranchConfig;
        const docId = d.id;
        // Skip legacy samundri shadow if head exists
        if (docId === LEGACY_HEAD_OFFICE_BRANCH_ID) return;
        if (data && (data.id || docId)) {
          list.push(normalizeFetchedBranch(data, docId));
        }
      });
      setCachedBranches(list);
      return getCachedBranches();
    }

    const email = normalizeEmail(auth.currentUser.email);
    const access = getCachedUserBranchAccess(email);
    if (access?.branchId) {
      const bSnap = await getDoc(doc(db, 'branches', access.branchId));
      if (bSnap.exists()) {
        const data = bSnap.data() as BranchConfig;
        const normalized = normalizeFetchedBranch(data, bSnap.id);
        const existing = getCachedBranches().filter(b => b.id !== normalized.id);
        setCachedBranches([...existing, normalized]);
      }
    }
  } catch (err) {
    logBranchFirestoreWarning(err, BranchFirestoreOp.LIST, 'branches');
  }
  return getCachedBranches();
}

function isOfflineOrTransientFirestoreError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message || '').toLowerCase() : '';
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'failed-precondition' ||
    msg.includes('offline') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('failed to get document because the client is offline')
  );
}

function isBranchPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = 'message' in err ? String((err as { message?: unknown }).message || '').toLowerCase() : '';
  return code === 'permission-denied' || code.includes('permission-denied') || msg.includes('permission-denied');
}

async function fetchDocFromServerWithTimeout(
  ref: ReturnType<typeof doc>,
  timeoutMs = 6000
): Promise<Awaited<ReturnType<typeof getDoc>>> {
  const sdk = firestoreSdk as { getDocFromServer?: typeof getDoc };
  const getter = typeof sdk.getDocFromServer === 'function' ? sdk.getDocFromServer : getDoc;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getter(ref),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('firestore/network-timeout')), timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function fetchBranchByIdWithStatus(
  branchId: string
): Promise<{ branch: BranchConfig | null; confirmedAbsent: boolean }> {
  if (!branchId) return { branch: null, confirmedAbsent: true };
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const snap = await fetchDocFromServerWithTimeout(doc(db, 'branches', canonical));
      if (snap.exists()) {
        const data = snap.data() as BranchConfig;
        const normalized = normalizeFetchedBranch(data, snap.id);
        const existing = getCachedBranches().filter(b => b.id !== normalized.id);
        setCachedBranches([...existing, normalized]);
        return { branch: normalized, confirmedAbsent: false };
      }
      // Built-in branches may exist logically before their config doc is seeded
      if (canonical === DEFAULT_HEAD_OFFICE_BRANCH_ID || canonical === WARRAICH_MINI_MAZDA_BRANCH_ID) {
        return { branch: getCachedBranchById(canonical), confirmedAbsent: false };
      }
      // Confirmed absent on server while online
      return { branch: null, confirmedAbsent: true };
    } catch (err) {
      logBranchFirestoreWarning(err, BranchFirestoreOp.GET, `branches/${canonical}`);
      if (isBranchPermissionDeniedError(err)) {
        return { branch: null, confirmedAbsent: true };
      }
      // Timeout / offline / transient network failure must NEVER wipe cached access
      return { branch: getCachedBranchById(canonical), confirmedAbsent: false };
    }
  }
  return { branch: getCachedBranchById(canonical), confirmedAbsent: false };
}

export async function fetchBranchById(branchId: string): Promise<BranchConfig | null> {
  const res = await fetchBranchByIdWithStatus(branchId);
  return res.branch;
}

export function subscribeToBranchesForOwner(
  onUpdate: (branches: BranchConfig[]) => void
): Unsubscribe {
  if (!db || !auth.currentUser || !verifyEmailVerifiedOwner(auth.currentUser)) {
    return () => {};
  }
  return onSnapshot(
    collection(db, 'branches'),
    snap => {
      const list: BranchConfig[] = [];
      snap.forEach(d => {
        if (d.id === LEGACY_HEAD_OFFICE_BRANCH_ID) return;
        const data = d.data() as BranchConfig;
        if (data && (data.id || d.id)) {
          list.push(normalizeFetchedBranch(data, d.id));
        }
      });
      setCachedBranches(list);
      onUpdate(getCachedBranches());
    },
    err => {
      logBranchFirestoreWarning(err, BranchFirestoreOp.LIST, 'branches');
    }
  );
}

export async function saveBranchConfig(
  input: Omit<BranchConfig, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<BranchConfig> {
  const callerEmail = normalizeEmail(auth.currentUser?.email);
  if (!isOwnerEmail(callerEmail)) {
    throw new Error('Only the App Creator can create or modify branches.');
  }

  const nowIso = new Date().toISOString();
  const rawId = (input.id && input.id.trim()) || slugifyBranchId(input.nameEn || input.nameUr);
  const branchId = isHeadOfficeBranchId(rawId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : rawId;
  const isHead = branchId === DEFAULT_HEAD_OFFICE_BRANCH_ID;
  const existing = getCachedBranchById(branchId);
  const ownerEmailClean = normalizeEmail(input.ownerEmail);
  const effectiveOwnerEmail =
    ownerEmailClean && !isOwnerEmail(ownerEmailClean) ? ownerEmailClean : undefined;

  // Immutable 2-3 uppercase letter branch code for non-Head branches
  let resolvedBranchCode: string | undefined = existing?.branchCode;
  if (!isHead && !resolvedBranchCode) {
    const requested = normalizeBranchCode(input.branchCode);
    const otherCodes = getCachedBranches()
      .filter(b => b.id !== branchId)
      .map(b => normalizeBranchCode(b.branchCode))
      .filter(Boolean);
    if (requested.length >= 2 && requested.length <= 3) {
      if (otherCodes.includes(requested)) {
        throw new Error(`Branch code "${requested}" is already used by another branch.`);
      }
      resolvedBranchCode = requested;
    } else if (input.branchCode && input.branchCode.trim()) {
      throw new Error('Branch code must be 2 to 3 uppercase letters (e.g. LHR, MLT).');
    } else {
      resolvedBranchCode = suggestBranchCode(input.nameEn || input.nameUr, otherCodes);
    }
  }

  const resolvedFlavor = isMiniMazdaBranch({
    id: branchId,
    addaFlavor: input.addaFlavor ?? existing?.addaFlavor
  })
    ? 'mini_mazda'
    : input.addaFlavor ?? existing?.addaFlavor;
  const isMini = resolvedFlavor === 'mini_mazda';
  const minSeq = isMini ? 1 : 1001;
  const defaultSeq = isMini ? 300 : 1001;
  const startingSeq = Math.max(minSeq, Math.min(999999, Math.floor(Number(input.startingBiltySeq) || defaultSeq)));
  const cleanOwnerDisplayName = (input.ownerDisplayName ?? existing?.ownerDisplayName ?? '').trim();

  const branchDoc: BranchConfig = {
    id: branchId,
    ...(resolvedFlavor ? { addaFlavor: resolvedFlavor } : {}),
    ...(!isHead && resolvedBranchCode ? { branchCode: resolvedBranchCode } : {}),
    nameUr: (input.nameUr || '').trim() || input.nameEn.trim(),
    nameEn: (input.nameEn || '').trim() || input.nameUr.trim(),
    addressUr: (input.addressUr || '').trim(),
    addressEn: (input.addressEn || '').trim(),
    phoneNumbers: (input.phoneNumbers || '').trim(),
    ntn: (input.ntn ?? existing?.ntn ?? DEFAULT_HEAD_OFFICE_BRANCH.ntn ?? '7779394-1').trim(),
    ...(input.companyHeaderUr !== undefined
      ? { companyHeaderUr: input.companyHeaderUr.trim() }
      : existing?.companyHeaderUr
      ? { companyHeaderUr: existing.companyHeaderUr }
      : {}),
    ...(input.companyHeaderEn !== undefined
      ? { companyHeaderEn: input.companyHeaderEn.trim() }
      : existing?.companyHeaderEn
      ? { companyHeaderEn: existing.companyHeaderEn }
      : {}),
    ...(input.proprietorNameUr !== undefined
      ? { proprietorNameUr: input.proprietorNameUr.trim() }
      : existing?.proprietorNameUr
      ? { proprietorNameUr: existing.proprietorNameUr }
      : {}),
    ...(input.proprietorNameEn !== undefined
      ? { proprietorNameEn: input.proprietorNameEn.trim() }
      : existing?.proprietorNameEn
      ? { proprietorNameEn: existing.proprietorNameEn }
      : {}),
    ...(input.taglineUr !== undefined
      ? { taglineUr: input.taglineUr.trim() }
      : existing?.taglineUr
      ? { taglineUr: existing.taglineUr }
      : {}),
    startingBiltySeq: startingSeq,
    isHeadOffice: isHead || Boolean(input.isHeadOffice),
    active: input.active !== false,
    ...(effectiveOwnerEmail ? { ownerEmail: effectiveOwnerEmail } : {}),
    ...(cleanOwnerDisplayName ? { ownerDisplayName: cleanOwnerDisplayName } : {}),
    createdBy: existing?.createdBy || callerEmail,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso
  };

  const merged = [...getCachedBranches().filter(b => b.id !== branchId), branchDoc];
  setCachedBranches(merged);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('driverdost:company_updated', { detail: branchDoc }));
  }

  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    const path = `branches/${branchId}`;
    try {
      await setDoc(doc(db, 'branches', branchId), branchDoc, { merge: false });

      // Seed branch-scoped counters if not initialized yet
      const biltyCounterRef = doc(db, 'branches', branchId, 'counters', 'bilty');
      const biltyCounterSnap = await getDoc(biltyCounterRef).catch(() => null);
      if (biltyCounterSnap && !biltyCounterSnap.exists()) {
        const seedVal = Math.max(isMini ? 0 : 1000, startingSeq - 1);
        await setDoc(biltyCounterRef, {
          branchId,
          nextSeq: seedVal + 1,
          currentValue: seedVal,
          value: seedVal,
          updatedAt: nowIso
        });
      }

      const billCounterRef = doc(db, 'branches', branchId, 'counters', 'bill');
      const billCounterSnap = await getDoc(billCounterRef).catch(() => null);
      if (billCounterSnap && !billCounterSnap.exists()) {
        await setDoc(billCounterRef, {
          branchId,
          nextSeq: 101,
          currentValue: 100,
          value: 100,
          updatedAt: nowIso
        });
      }

      // If Branch Owner changed or was assigned, sync their membership record cleanly
      if (effectiveOwnerEmail) {
        await upsertBranchStaffMember({
          branch: branchDoc,
          email: effectiveOwnerEmail,
          displayName: cleanOwnerDisplayName || undefined,
          salutation: 'Mr',
          presetRole: 'branch_owner',
          permissions: getPresetPermissions('branch_owner'),
          status: 'active'
        });
      }
    } catch (err) {
      throwBranchFirestoreError(err, BranchFirestoreOp.WRITE, path);
    }
  }

  return branchDoc;
}

export interface BranchCompanyDetailsPatch {
  nameUr?: string;
  nameEn?: string;
  addressUr?: string;
  addressEn?: string;
  phoneNumbers?: string;
  ntn?: string;
  companyHeaderUr?: string;
  companyHeaderEn?: string;
  proprietorNameUr?: string;
  proprietorNameEn?: string;
  taglineUr?: string;
}

/**
 * Updates branch-level contact & display details.
 * Legal fields (`ntn`, legal company headers, proprietor name, tagline) are strictly editable ONLY by App Creator;
 * non-creator Branch Owners may update ONLY branch display name, address, and phone numbers.
 */
export async function saveBranchCompanyDetails(
  branchId: string,
  details: BranchCompanyDetailsPatch
): Promise<BranchConfig> {
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  const callerEmail = normalizeEmail(auth.currentUser?.email);
  const existing = getCachedBranchById(canonical) || DEFAULT_HEAD_OFFICE_BRANCH;
  const isCreatorCaller = isOwnerEmail(callerEmail);
  const cachedAccess = getCachedUserBranchAccess(callerEmail);
  const isBranchOwnerCaller =
    Boolean(callerEmail) &&
    (normalizeEmail(existing.ownerEmail) === callerEmail ||
      (cachedAccess?.branchId === canonical &&
        cachedAccess?.status === 'active' &&
        cachedAccess?.presetRole === 'branch_owner'));

  if (!isCreatorCaller && !isBranchOwnerCaller) {
    throw new Error('Only the Branch Owner or App Creator can edit branch details.');
  }

  const nowIso = new Date().toISOString();
  const branchEditablePatch: Partial<BranchConfig> & { updatedAt: string } = {
    nameUr: (details.nameUr ?? existing.nameUr).trim() || existing.nameUr,
    nameEn: (details.nameEn ?? existing.nameEn).trim() || existing.nameEn,
    addressUr: (details.addressUr ?? existing.addressUr).trim(),
    addressEn: (details.addressEn ?? existing.addressEn).trim(),
    phoneNumbers: (details.phoneNumbers ?? existing.phoneNumbers).trim(),
    updatedAt: nowIso
  };

  // Legal fields strictly preserved for non-creators; only App Creator may write them
  const firestorePatch: Partial<BranchConfig> & { updatedAt: string } = isCreatorCaller
    ? {
        ...branchEditablePatch,
        ntn: (details.ntn ?? existing.ntn ?? '7779394-1').trim(),
        companyHeaderUr: (details.companyHeaderUr ?? existing.companyHeaderUr ?? '').trim(),
        companyHeaderEn: (details.companyHeaderEn ?? existing.companyHeaderEn ?? '').trim(),
        proprietorNameUr: (details.proprietorNameUr ?? existing.proprietorNameUr ?? '').trim(),
        proprietorNameEn: (details.proprietorNameEn ?? existing.proprietorNameEn ?? '').trim(),
        taglineUr: (details.taglineUr ?? existing.taglineUr ?? '').trim()
      }
    : branchEditablePatch;

  const updatedBranch: BranchConfig = {
    ...existing,
    ...firestorePatch
  };

  const merged = [...getCachedBranches().filter(b => b.id !== canonical), updatedBranch];
  setCachedBranches(merged);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('driverdost:company_updated', { detail: updatedBranch }));
  }

  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    const path = `branches/${canonical}`;
    try {
      await setDoc(doc(db, 'branches', canonical), firestorePatch, { merge: true });
    } catch (err) {
      throwBranchFirestoreError(err, BranchFirestoreOp.UPDATE, path);
    }
  }

  return updatedBranch;
}

export async function toggleBranchActive(branchId: string, active: boolean): Promise<void> {
  const existing = getCachedBranchById(branchId);
  if (!existing) return;
  const saved = await saveBranchConfig({
    ...existing,
    active
  });

  // Keep branchActive mirror on members docs in sync so single-get() rules react immediately
  if (db && auth.currentUser && verifyEmailVerifiedOwner(auth.currentUser)) {
    try {
      const memSnap = await getDocs(collection(db, 'branches', saved.id, 'members'));
      if (!memSnap.empty) {
        const batch = writeBatch(db);
        const nowIso = new Date().toISOString();
        memSnap.forEach(d => {
          batch.set(d.ref, { branchActive: active, updatedAt: nowIso }, { merge: true });
        });
        await batch.commit();
      }
    } catch (err) {
      logBranchFirestoreWarning(err, BranchFirestoreOp.UPDATE, `branches/${saved.id}/members`);
    }
  }
}

// ---------------------------------------------------------------------------
// Branch Staff Membership Registry (`branches/{branchId}/members/{emailKey}`)
// ---------------------------------------------------------------------------

export async function fetchBranchStaff(branchId: string): Promise<BranchStaffMember[]> {
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  if (!canonical) return [];
  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const snap = await getDocs(collection(db, 'branches', canonical, 'members'));
      const list: BranchStaffMember[] = [];
      snap.forEach(d => {
        const data = d.data() as BranchStaffMember;
        if (data && data.email && !isOwnerEmail(data.email)) {
          list.push({
            ...data,
            email: normalizeEmail(data.email),
            salutation: normalizeSalutation(data.salutation),
            permissions: normalizeBranchPermissions(data.permissions, data.presetRole)
          });
        }
      });
      setCachedBranchStaff(canonical, list);
      return list;
    } catch (err) {
      logBranchFirestoreWarning(err, BranchFirestoreOp.LIST, `branches/${canonical}/members`);
    }
  }
  return getCachedBranchStaff(canonical);
}

export function subscribeToBranchStaff(
  branchId: string,
  onUpdate: (staff: BranchStaffMember[]) => void
): Unsubscribe {
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  if (!db || !auth.currentUser || !canonical) return () => {};
  return onSnapshot(
    collection(db, 'branches', canonical, 'members'),
    snap => {
      const list: BranchStaffMember[] = [];
      snap.forEach(d => {
        const data = d.data() as BranchStaffMember;
        if (data && data.email && !isOwnerEmail(data.email)) {
          list.push({
            ...data,
            email: normalizeEmail(data.email),
            salutation: normalizeSalutation(data.salutation),
            permissions: normalizeBranchPermissions(data.permissions, data.presetRole)
          });
        }
      });
      setCachedBranchStaff(canonical, list);
      onUpdate(list);
    },
    err => {
      logBranchFirestoreWarning(err, BranchFirestoreOp.LIST, `branches/${canonical}/members`);
    }
  );
}

export interface UpsertStaffInput {
  branch: BranchConfig;
  email: string;
  displayName?: string;
  salutation?: BranchSalutation;
  uid?: string;
  presetRole: BranchPresetRole;
  permissions: BranchPermissions;
  status?: 'active' | 'revoked';
}

export async function upsertBranchStaffMember(input: UpsertStaffInput): Promise<BranchStaffMember> {
  const emailLower = normalizeEmail(input.email);
  if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new Error('Please enter a valid Gmail / email address.');
  }
  if (isOwnerEmail(emailLower)) {
    throw new Error('App Creator cannot be added to branch staff rosters.');
  }

  const callerEmail = normalizeEmail(auth.currentUser?.email);
  const callerIsCreator = isOwnerEmail(callerEmail);
  const canonicalBranchId = isHeadOfficeBranchId(input.branch.id)
    ? DEFAULT_HEAD_OFFICE_BRANCH_ID
    : input.branch.id;

  if (!callerIsCreator && input.presetRole === 'branch_owner') {
    throw new Error('Only the App Creator can assign the Branch Owner role.');
  }
  if (!callerIsCreator && emailLower === callerEmail) {
    throw new Error('You cannot modify your own branch membership permissions.');
  }

  const sanitizedPermissions = normalizeBranchPermissions(input.permissions, input.presetRole);
  if (!callerIsCreator) {
    sanitizedPermissions.manageBranchStaff = false;
  }

  const nowIso = new Date().toISOString();
  const existingList = getCachedBranchStaff(canonicalBranchId);
  const prev = existingList.find(s => normalizeEmail(s.email) === emailLower);

  const member: BranchStaffMember = {
    email: emailLower,
    ...(input.uid || prev?.uid ? { uid: input.uid || prev?.uid } : {}),
    displayName: (input.displayName ?? prev?.displayName ?? emailLower.split('@')[0]).trim(),
    salutation: normalizeSalutation(input.salutation ?? prev?.salutation),
    branchId: canonicalBranchId,
    ...(input.branch.branchCode ? { branchCode: input.branch.branchCode } : {}),
    branchNameUr: input.branch.nameUr,
    branchNameEn: input.branch.nameEn,
    ...(input.branch.ownerEmail ? { branchOwnerEmail: normalizeEmail(input.branch.ownerEmail) } : {}),
    branchActive: input.branch.active !== false,
    presetRole: input.presetRole,
    permissions: sanitizedPermissions,
    status: input.status || 'active',
    addedBy: callerEmail || prev?.addedBy || 'owner',
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso
  };

  const nextList = [member, ...existingList.filter(s => normalizeEmail(s.email) !== emailLower)];
  setCachedBranchStaff(canonicalBranchId, nextList);

  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    const memberPath = `branches/${canonicalBranchId}/members/${emailLower}`;
    try {
      await setDoc(doc(db, 'branches', canonicalBranchId, 'members', emailLower), member, { merge: false });
    } catch (err) {
      throwBranchFirestoreError(err, BranchFirestoreOp.WRITE, memberPath);
    }
  }

  return member;
}

export async function setBranchStaffStatus(
  branch: BranchConfig,
  email: string,
  status: 'active' | 'revoked'
): Promise<BranchStaffMember | null> {
  const emailLower = normalizeEmail(email);
  if (!emailLower || isOwnerEmail(emailLower)) return null;
  const list = getCachedBranchStaff(branch.id);
  const target = list.find(s => normalizeEmail(s.email) === emailLower);
  if (!target) return null;

  return upsertBranchStaffMember({
    branch,
    email: target.email,
    displayName: target.displayName,
    salutation: target.salutation,
    uid: target.uid,
    presetRole: target.presetRole,
    permissions: target.permissions,
    status
  });
}

export async function removeBranchStaffMember(branchId: string, email: string): Promise<void> {
  const emailLower = normalizeEmail(email);
  if (!emailLower || isOwnerEmail(emailLower)) return;
  const canonical = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;

  const existing = getCachedBranchStaff(canonical);
  setCachedBranchStaff(
    canonical,
    existing.filter(s => normalizeEmail(s.email) !== emailLower)
  );

  if (db && auth.currentUser && (typeof navigator === 'undefined' || navigator.onLine)) {
    const memberPath = `branches/${canonical}/members/${emailLower}`;
    try {
      await deleteDoc(doc(db, 'branches', canonical, 'members', emailLower));
    } catch (err) {
      throwBranchFirestoreError(err, BranchFirestoreOp.DELETE, memberPath);
    }
  }
}

function normalizeUserBranchAccessDoc(
  raw: UserBranchAccess,
  fallbackEmailLower: string
): UserBranchAccess {
  return {
    ...raw,
    email: normalizeEmail(raw.email || fallbackEmailLower),
    salutation: normalizeSalutation(raw.salutation),
    branchId:
      raw.branchId === LEGACY_HEAD_OFFICE_BRANCH_ID
        ? DEFAULT_HEAD_OFFICE_BRANCH_ID
        : raw.branchId,
    permissions: normalizeBranchPermissions(raw.permissions, raw.presetRole)
  };
}

function buildFallbackBranchConfigFromAccess(access: UserBranchAccess): BranchConfig {
  const isHead = isHeadOfficeBranchId(access.branchId);
  const canonicalId = isHead ? DEFAULT_HEAD_OFFICE_BRANCH_ID : access.branchId;
  const isMini = canonicalId === WARRAICH_MINI_MAZDA_BRANCH_ID;
  return {
    ...(isHead ? DEFAULT_HEAD_OFFICE_BRANCH : {}),
    ...(isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH : {}),
    id: canonicalId,
    ...(isMini ? { addaFlavor: 'mini_mazda' as const } : {}),
    ...(access.branchCode ? { branchCode: access.branchCode } : {}),
    nameUr: access.branchNameUr || (isHead ? DEFAULT_HEAD_OFFICE_BRANCH.nameUr : isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.nameUr : canonicalId),
    nameEn: access.branchNameEn || (isHead ? DEFAULT_HEAD_OFFICE_BRANCH.nameEn : isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.nameEn : canonicalId),
    addressUr: isHead ? DEFAULT_HEAD_OFFICE_BRANCH.addressUr : isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.addressUr : '',
    addressEn: isHead ? DEFAULT_HEAD_OFFICE_BRANCH.addressEn : isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.addressEn : '',
    phoneNumbers: isHead ? DEFAULT_HEAD_OFFICE_BRANCH.phoneNumbers : isMini ? DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.phoneNumbers : '',
    ntn: DEFAULT_HEAD_OFFICE_BRANCH.ntn,
    startingBiltySeq: isMini ? 300 : 1001,
    ...(access.branchOwnerEmail ? { ownerEmail: access.branchOwnerEmail } : {}),
    isHeadOffice: isHead,
    active: access.branchActive !== false
  };
}

/**
 * Authoritative online-only verification of staff branch membership via getDocFromServer.
 * Returns:
 * - 'offline' when offline or encountering transient network failures (cached access stays intact)
 * - 'revoked' when server confirms missing membership, inactive status, paused branch, or permission-denied
 * - 'active' with resolved access + branch when verified active on server
 */
export async function verifyBranchAccessOnServer(
  email: string,
  branchId: string
): Promise<
  | { state: 'offline' }
  | { state: 'revoked' }
  | { state: 'active'; access: UserBranchAccess; branch: BranchConfig }
> {
  const emailLower = normalizeEmail(email);
  const canonicalBranchId = isHeadOfficeBranchId(branchId) ? DEFAULT_HEAD_OFFICE_BRANCH_ID : branchId;
  if (!emailLower || isOwnerEmail(emailLower) || !canonicalBranchId) {
    return { state: 'revoked' };
  }
  if (!db || !auth.currentUser || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { state: 'offline' };
  }

  try {
    const memberRef = doc(db, 'branches', canonicalBranchId, 'members', emailLower);
    const memberSnap = await fetchDocFromServerWithTimeout(memberRef);
    if (!memberSnap.exists()) {
      return { state: 'revoked' };
    }
    const access = normalizeUserBranchAccessDoc(memberSnap.data() as UserBranchAccess, emailLower);
    if (access.status !== 'active' || access.branchActive === false) {
      return { state: 'revoked' };
    }
    const branchRef = doc(db, 'branches', access.branchId);
    const branchSnap = await fetchDocFromServerWithTimeout(branchRef);
    let branch: BranchConfig | null = null;
    if (branchSnap.exists()) {
      branch = normalizeFetchedBranch(branchSnap.data() as BranchConfig, branchSnap.id);
      const existing = getCachedBranches().filter(b => b.id !== branch!.id);
      setCachedBranches([...existing, branch]);
    } else if (
      access.branchId === DEFAULT_HEAD_OFFICE_BRANCH_ID ||
      access.branchId === WARRAICH_MINI_MAZDA_BRANCH_ID
    ) {
      branch = getCachedBranchById(access.branchId) || buildFallbackBranchConfigFromAccess(access);
    }
    if (!branch || branch.active === false) {
      return { state: 'revoked' };
    }
    return { state: 'active', access, branch };
  } catch (err) {
    if (isBranchPermissionDeniedError(err)) {
      return { state: 'revoked' };
    }
    if (isOfflineOrTransientFirestoreError(err)) {
      return { state: 'offline' };
    }
    return { state: 'offline' };
  }
}

export function subscribeToUserBranchAccess(
  email: string,
  onUpdate: (access: UserBranchAccess | null, branch: BranchConfig | null) => void
): Unsubscribe {
  const emailLower = normalizeEmail(email);
  if (!emailLower || isOwnerEmail(emailLower) || !db || !auth.currentUser) {
    return () => {};
  }

  let disposed = false;
  let emitSeq = 0;

  const cachedAccess = getCachedUserBranchAccess(emailLower);
  const cachedNonHeadBranchId =
    cachedAccess?.branchId && !isHeadOfficeBranchId(cachedAccess.branchId)
      ? cachedAccess.branchId
      : null;

  // Immediately hydrate active cached access so offline / slow mobile startups
  // show the Adda Panel right away without waiting for Firestore listeners to settle.
  if (cachedAccess && cachedAccess.status === 'active' && cachedAccess.branchActive !== false) {
    const immediateBranch =
      getCachedBranchById(cachedAccess.branchId) ||
      buildFallbackBranchConfigFromAccess(cachedAccess);
    queueMicrotask(() => {
      if (!disposed && emitSeq === 0) {
        onUpdate(cachedAccess, immediateBranch);
      }
    });
  }

  let headDoc: UserBranchAccess | null = null;
  let headSettled = false;
  let headErrored = false;
  let headServerConfirmed = false;
  let headPermissionDenied = false;

  const listenMiniMazdaDirect = cachedNonHeadBranchId !== WARRAICH_MINI_MAZDA_BRANCH_ID;
  let miniMazdaDoc: UserBranchAccess | null = null;
  let miniMazdaSettled = !listenMiniMazdaDirect;
  let miniMazdaErrored = false;
  let miniMazdaServerConfirmed = !listenMiniMazdaDirect;
  let miniMazdaPermissionDenied = false;

  let cachedDoc: UserBranchAccess | null = null;
  let cachedSettled = !cachedNonHeadBranchId;
  let cachedErrored = false;
  let cachedServerConfirmed = !cachedNonHeadBranchId;
  let cachedPermissionDenied = false;

  let groupDocs: UserBranchAccess[] = [];
  let groupSettled = false;
  let groupErrored = false;
  let groupServerConfirmed = false;
  let groupPermissionDenied = false;

  const isCurrentlyOffline = (): boolean =>
    typeof navigator !== 'undefined' && navigator.onLine === false;

  const resolveCurrentAccess = async () => {
    if (disposed) return;
    const seq = ++emitSeq;

    const mergedByBranch = new Map<string, UserBranchAccess>();
    for (const candidate of [headDoc, miniMazdaDoc, cachedDoc, ...groupDocs]) {
      if (!candidate || !candidate.branchId) continue;
      const norm = normalizeUserBranchAccessDoc(candidate, emailLower);
      const prev = mergedByBranch.get(norm.branchId);
      if (!prev || (norm.updatedAt || '') >= (prev.updatedAt || '')) {
        mergedByBranch.set(norm.branchId, norm);
      }
    }

    const candidates = Array.from(mergedByBranch.values());
    if (candidates.length === 0) {
      const latestCached = getCachedUserBranchAccess(emailLower);
      const hasActiveCachedAccess = Boolean(
        latestCached &&
        latestCached.status === 'active' &&
        latestCached.branchActive !== false
      );

      const allDone =
        (headSettled || headErrored) &&
        (miniMazdaSettled || miniMazdaErrored) &&
        (cachedSettled || cachedErrored) &&
        (groupSettled || groupErrored);
      if (!allDone) return;

      const anyPermissionDenied =
        headPermissionDenied ||
        miniMazdaPermissionDenied ||
        cachedPermissionDenied ||
        groupPermissionDenied;

      // Never wipe or revoke cached branch access while offline or when only empty fromCache/network errors fired
      if (isCurrentlyOffline()) {
        if (hasActiveCachedAccess && latestCached) {
          const cachedBranch =
            getCachedBranchById(latestCached.branchId) ||
            buildFallbackBranchConfigFromAccess(latestCached);
          if (!disposed && seq === emitSeq) {
            onUpdate(latestCached, cachedBranch);
          }
        }
        return;
      }

      const allServerConfirmed =
        headServerConfirmed &&
        miniMazdaServerConfirmed &&
        cachedServerConfirmed &&
        groupServerConfirmed;

      if (hasActiveCachedAccess && latestCached && !anyPermissionDenied && !allServerConfirmed) {
        // Empty local memory cache or transient network error on startup: perform authoritative server check
        const serverCheck = await verifyBranchAccessOnServer(emailLower, latestCached.branchId);
        if (disposed || seq !== emitSeq) return;
        if (serverCheck.state === 'offline') {
          const cachedBranch =
            getCachedBranchById(latestCached.branchId) ||
            buildFallbackBranchConfigFromAccess(latestCached);
          onUpdate(latestCached, cachedBranch);
          return;
        }
        if (serverCheck.state === 'active') {
          setCachedUserBranchAccess(emailLower, serverCheck.access);
          onUpdate(serverCheck.access, serverCheck.branch);
          return;
        }
        // serverCheck.state === 'revoked' -> fall through to silent revocation cleanup
      }

      if (groupErrored && cachedNonHeadBranchId && cachedErrored && !anyPermissionDenied) {
        return;
      }

      setCachedUserBranchAccess(emailLower, null);
      onUpdate(null, null);
      return;
    }

    // Prefer an active membership if multiple exist, otherwise surface revoked doc
    const chosen =
      candidates.find(d => d.status === 'active' && d.branchActive !== false) ||
      candidates[0];

    let branch: BranchConfig | null = null;
    if (chosen.status === 'active' && chosen.branchActive !== false) {
      const branchRes = await fetchBranchByIdWithStatus(chosen.branchId);
      branch = branchRes.branch;
      if (!branch && !branchRes.confirmedAbsent) {
        branch =
          getCachedBranchById(chosen.branchId) ||
          buildFallbackBranchConfigFromAccess(chosen);
      } else if (!branch && branchRes.confirmedAbsent) {
        // Authoritatively confirmed absent/denied on server while online
        setCachedUserBranchAccess(emailLower, null);
        if (!disposed && seq === emitSeq) {
          onUpdate(null, null);
        }
        return;
      }
    }

    if (disposed || seq !== emitSeq) return;
    if (chosen.status === 'active' && chosen.branchActive !== false && branch && branch.active !== false) {
      setCachedUserBranchAccess(emailLower, chosen);
      onUpdate(chosen, branch);
    } else {
      setCachedUserBranchAccess(emailLower, null);
      onUpdate(null, null);
    }
  };

  // 1. Direct zero-index listener for Samundri Head Office (`branches/head/members/{emailLower}`)
  const headMemberRef = doc(db, 'branches', DEFAULT_HEAD_OFFICE_BRANCH_ID, 'members', emailLower);
  const unsubHead = onSnapshot(
    headMemberRef,
    snap => {
      headSettled = true;
      headErrored = false;
      headPermissionDenied = false;
      headServerConfirmed = !snap.metadata?.fromCache && !isCurrentlyOffline();
      headDoc = snap.exists()
        ? normalizeUserBranchAccessDoc(snap.data() as UserBranchAccess, emailLower)
        : null;
      void resolveCurrentAccess();
    },
    err => {
      headErrored = true;
      headSettled = true;
      headPermissionDenied = isBranchPermissionDeniedError(err);
      logBranchFirestoreWarning(
        err,
        BranchFirestoreOp.GET,
        `branches/${DEFAULT_HEAD_OFFICE_BRANCH_ID}/members/${emailLower}`
      );
      void resolveCurrentAccess();
    }
  );

  // 1b. Direct zero-index listener for Warraich Mini Mazda (`branches/warraich_mini_mazda/members/{emailLower}`)
  let unsubMiniMazda: Unsubscribe | null = null;
  if (listenMiniMazdaDirect) {
    const miniMemberRef = doc(db, 'branches', WARRAICH_MINI_MAZDA_BRANCH_ID, 'members', emailLower);
    unsubMiniMazda = onSnapshot(
      miniMemberRef,
      snap => {
        miniMazdaSettled = true;
        miniMazdaErrored = false;
        miniMazdaPermissionDenied = false;
        miniMazdaServerConfirmed = !snap.metadata?.fromCache && !isCurrentlyOffline();
        miniMazdaDoc = snap.exists()
          ? normalizeUserBranchAccessDoc(snap.data() as UserBranchAccess, emailLower)
          : null;
        void resolveCurrentAccess();
      },
      err => {
        miniMazdaErrored = true;
        miniMazdaSettled = true;
        miniMazdaPermissionDenied = isBranchPermissionDeniedError(err);
        logBranchFirestoreWarning(
          err,
          BranchFirestoreOp.GET,
          `branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}/members/${emailLower}`
        );
        void resolveCurrentAccess();
      }
    );
  }

  // 2. Direct zero-index listener for previously cached non-head branch
  let unsubCached: Unsubscribe | null = null;
  if (cachedNonHeadBranchId) {
    const cachedMemberRef = doc(db, 'branches', cachedNonHeadBranchId, 'members', emailLower);
    unsubCached = onSnapshot(
      cachedMemberRef,
      snap => {
        cachedSettled = true;
        cachedErrored = false;
        cachedPermissionDenied = false;
        cachedServerConfirmed = !snap.metadata?.fromCache && !isCurrentlyOffline();
        cachedDoc = snap.exists()
          ? normalizeUserBranchAccessDoc(snap.data() as UserBranchAccess, emailLower)
          : null;
        void resolveCurrentAccess();
      },
      err => {
        cachedErrored = true;
        cachedSettled = true;
        cachedPermissionDenied = isBranchPermissionDeniedError(err);
        logBranchFirestoreWarning(
          err,
          BranchFirestoreOp.GET,
          `branches/${cachedNonHeadBranchId}/members/${emailLower}`
        );
        void resolveCurrentAccess();
      }
    );
  }

  // 3. Real-time collectionGroup listener across all branches (discovers custom branches)
  const membersQuery = query(
    collectionGroup(db, 'members'),
    where('email', '==', emailLower)
  );
  const unsubGroup = onSnapshot(
    membersQuery,
    snap => {
      groupSettled = true;
      groupErrored = false;
      groupPermissionDenied = false;
      groupServerConfirmed = !snap.metadata?.fromCache && !isCurrentlyOffline();
      groupDocs = snap.empty
        ? []
        : snap.docs.map(d => normalizeUserBranchAccessDoc(d.data() as UserBranchAccess, emailLower));
      void resolveCurrentAccess();
    },
    err => {
      groupErrored = true;
      groupSettled = true;
      groupPermissionDenied = isBranchPermissionDeniedError(err);
      logBranchFirestoreWarning(err, BranchFirestoreOp.GET, `members/${emailLower}`);
      void resolveCurrentAccess();
    }
  );

  // Re-verify cached membership immediately whenever connectivity returns while open
  const handleOnlineVerify = () => {
    const latestCached = getCachedUserBranchAccess(emailLower);
    if (!latestCached?.branchId || disposed) return;
    void verifyBranchAccessOnServer(emailLower, latestCached.branchId).then((res) => {
      if (disposed) return;
      if (res.state === 'revoked') {
        setCachedUserBranchAccess(emailLower, null);
        onUpdate(null, null);
      } else if (res.state === 'active') {
        setCachedUserBranchAccess(emailLower, res.access);
        onUpdate(res.access, res.branch);
      }
    });
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnlineVerify);
  }

  return () => {
    disposed = true;
    emitSeq++;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnlineVerify);
    }
    if (typeof unsubHead === 'function') unsubHead();
    if (typeof unsubMiniMazda === 'function') unsubMiniMazda();
    if (typeof unsubCached === 'function') unsubCached();
    if (typeof unsubGroup === 'function') unsubGroup();
  };
}

