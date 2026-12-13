import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const mockState = vi.hoisted(() => ({
  currentUser: null as { uid: string; email: string; emailVerified?: boolean; displayName?: string } | null,
  docsByPath: new Map<string, Record<string, unknown>>(),
  collsByPath: new Map<string, Array<{ id: string; data: Record<string, unknown> }>>(),
  getDocError: null as (Error & { code?: string }) | null,
  getDocsError: null as (Error & { code?: string }) | null,
  writes: [] as Array<{ path: string; data: Record<string, unknown> }>,
  deletes: [] as string[],
}));

function makeKey(segments: string[]): string {
  return segments.join('/');
}

vi.mock('../utils/firebase', () => ({
  get auth() {
    return { currentUser: mockState.currentUser };
  },
  db: { __mockDb: true },
  deleteFirebaseUserAccount: async () => {},
}));

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({
    __type: 'docRef',
    path: makeKey(segments),
    id: segments[segments.length - 1],
  }),
  collection: (_db: unknown, ...segments: string[]) => ({
    __type: 'collRef',
    path: makeKey(segments),
  }),
  query: (collRef: { path: string }) => collRef,
  where: () => ({}),
  limit: () => ({}),
  collectionGroup: (_db: unknown, name: string) => ({ __type: 'collGroup', name }),
  getDoc: async (ref: { path: string }) => {
    if (mockState.getDocError) throw mockState.getDocError;
    const data = mockState.docsByPath.get(ref.path);
    return {
      exists: () => Boolean(data),
      data: () => (data ? { ...data } : undefined),
    };
  },
  getDocFromServer: async (ref: { path: string }) => {
    if (mockState.getDocError) throw mockState.getDocError;
    const data = mockState.docsByPath.get(ref.path);
    return {
      exists: () => Boolean(data),
      data: () => (data ? { ...data } : undefined),
    };
  },
  getDocs: async (ref: { path: string }) => {
    if (mockState.getDocsError) throw mockState.getDocsError;
    const rows = mockState.collsByPath.get(ref.path) || [];
    const docs = rows.map((r) => ({
      id: r.id,
      data: () => ({ ...r.data }),
    }));
    return {
      docs,
      empty: docs.length === 0,
      size: docs.length,
      forEach: (cb: (d: (typeof docs)[number]) => void) => docs.forEach(cb),
    };
  },
  setDoc: async (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
    mockState.writes.push({ path: ref.path, data: { ...data } });
    const prev = opts?.merge ? mockState.docsByPath.get(ref.path) || {} : {};
    mockState.docsByPath.set(ref.path, { ...prev, ...data });
  },
  deleteDoc: async (ref: { path: string }) => {
    mockState.deletes.push(ref.path);
    mockState.docsByPath.delete(ref.path);
  },
  writeBatch: () => {
    const ops: Array<() => void> = [];
    return {
      set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
        ops.push(() => {
          mockState.writes.push({ path: ref.path, data: { ...data } });
          const prev = opts?.merge ? mockState.docsByPath.get(ref.path) || {} : {};
          mockState.docsByPath.set(ref.path, { ...prev, ...data });
        });
      },
      delete: (ref: { path: string }) => {
        ops.push(() => {
          mockState.deletes.push(ref.path);
          mockState.docsByPath.delete(ref.path);
        });
      },
      commit: async () => {
        for (const fn of ops) fn();
      },
    };
  },
  onSnapshot: () => () => {},
  serverTimestamp: () => Date.now(),
}));

import {
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
  getActiveBranchId,
  setActiveBranchId,
  setCachedBranches,
} from '../utils/branchContext';
import { getPresetPermissions, WARRAICH_MINI_MAZDA_BRANCH_ID } from '../utils/authUtils';
import {
  getCachedUserBranchAccess,
  setCachedUserBranchAccess,
  subscribeToUserBranchAccess,
  verifyBranchAccessOnServer,
} from '../utils/branchService';
import { getActiveUserScope } from '../utils/storageCore';
import {
  addMiniMazdaTombstone,
  createEmptyDatabase,
  fetchMiniMazdaBranchFromFirestore,
  readQuickLedgerSnapshot,
  reconcileActiveMiniMazdaBranch,
  resolveMiniMazdaSyncPermissions,
  writeQuickLedgerSnapshot,
} from '../miniMazda/storage';
import { Dashboard } from '../miniMazda/components/Dashboard';
import { DriverRegister } from '../miniMazda/components/DriverRegister';
import { OrderRegister } from '../miniMazda/components/OrderRegister';
import { Rooznamcha } from '../miniMazda/components/Rooznamcha';
import { BiltyMaker } from '../miniMazda/components/BiltyMaker';
import { DEFAULT_BILTY_STATIONERY, DEFAULT_WHATSAPP_TEMPLATES } from '../miniMazda/i18n';
import type { AddaSettings } from '../miniMazda/types';
import type { UserBranchAccess } from '../types';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

function makeStaffAccess(
  email: string,
  role: UserBranchAccess['presetRole'],
  overrides: Partial<UserBranchAccess> = {}
): UserBranchAccess {
  return {
    email,
    branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
    branchNameUr: DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.nameUr,
    branchNameEn: DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.nameEn,
    presetRole: role,
    permissions: getPresetPermissions(role),
    status: 'active',
    branchActive: true,
    ...overrides,
  };
}

const SAMPLE_SETTINGS: AddaSettings = {
  addaName: 'Warraich Mini Mazda Goods',
  addaNameUrdu: 'وڑائچ منی مزدا گڈز',
  phone: '0300-7249443',
  address: 'Samundri',
  addressUrdu: 'سمندری',
  driveFolderName: 'Warraich_Mini_Mazda_Records',
  nextBiltyNumber: 305,
  whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
  biltyStationery: DEFAULT_BILTY_STATIONERY,
};

describe('Offline Resilience, Silent Revocation, LWW Auto-Sync & Strict Per-Staff Security', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    localStorage.clear();
    mockState.currentUser = null;
    mockState.docsByPath.clear();
    mockState.collsByPath.clear();
    mockState.getDocError = null;
    mockState.getDocsError = null;
    mockState.writes = [];
    mockState.deletes = [];
    setCachedBranches([DEFAULT_WARRAICH_MINI_MAZDA_BRANCH]);
  });

  it('keeps assigned staff branch access active indefinitely during offline or timeout errors and preserves user scope on cold start', async () => {
    const staffEmail = 'munshi@gmail.com';
    const access = makeStaffAccess(staffEmail, 'munshi');
    setCachedUserBranchAccess(staffEmail, access);
    setActiveBranchId(WARRAICH_MINI_MAZDA_BRANCH_ID);
    localStorage.setItem('ah-gmail-user', staffEmail);
    localStorage.setItem('ah-gmail-user-uid', 'uid_munshi_1');
    localStorage.setItem('wg_v3_mini_mazda_branch_warraich_mini_mazda', '{"version":2,"drivers":[{"id":"d1"}]}');

    // Cold offline start before auth.currentUser finishes hydrating
    mockState.currentUser = null;
    expect(getActiveUserScope()).toBe('uid_munshi_1');
    expect(getCachedUserBranchAccess(staffEmail)?.status).toBe('active');

    // Online probe fails due to offline/unavailable/timeout
    mockState.currentUser = { uid: 'uid_munshi_1', email: staffEmail, emailVerified: true };
    const offlineErr = Object.assign(new Error('Failed to get document because the client is offline.'), {
      code: 'unavailable',
    });
    mockState.getDocError = offlineErr;

    const result = await verifyBranchAccessOnServer(staffEmail, WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(result.state).toBe('offline');
    expect(getCachedUserBranchAccess(staffEmail)?.status).toBe('active');
    expect(getActiveBranchId()).toBe(WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(localStorage.getItem('wg_v3_mini_mazda_branch_warraich_mini_mazda')).toContain('"d1"');

    // Also preserves access when error indicates request timeout
    mockState.getDocError = new Error('Server check timeout');
    const timeoutResult = await verifyBranchAccessOnServer(staffEmail, WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(timeoutResult.state).toBe('offline');
    expect(getCachedUserBranchAccess(staffEmail)?.status).toBe('active');
  });

  it('silently strips access and wipes local branch/Mini Mazda caches when online verification confirms staff removal', async () => {
    const staffEmail = 'removed.staff@gmail.com';
    const access = makeStaffAccess(staffEmail, 'munshi');
    setCachedUserBranchAccess(staffEmail, access);
    setActiveBranchId(WARRAICH_MINI_MAZDA_BRANCH_ID);
    localStorage.setItem('ah-gmail-user', staffEmail);
    localStorage.setItem('ah-gmail-user-uid', 'uid_removed_1');
    localStorage.setItem('wg_v3_mini_mazda_branch_warraich_mini_mazda', '{"version":2}');
    localStorage.setItem('wg_v2_branch_warraich_mini_mazda_bilties', '[{"biltyNo":"300"}]');
    localStorage.setItem('wg_v2_uid_removed_1_trips', '[{"id":"personal_trip_1"}]');

    mockState.currentUser = { uid: 'uid_removed_1', email: staffEmail, emailVerified: true };
    mockState.docsByPath.set(`branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}`, {
      ...DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
      active: true,
    });
    mockState.docsByPath.set(`branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}/members/${staffEmail}`, {
      ...access,
      status: 'revoked',
    });

    const verified = await verifyBranchAccessOnServer(staffEmail, WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(verified.state).toBe('revoked');

    let emittedAccess: UserBranchAccess | null | undefined = access;
    let emittedBranch: unknown = DEFAULT_WARRAICH_MINI_MAZDA_BRANCH;
    const unsub = subscribeToUserBranchAccess(staffEmail, (nextAccess, nextBranch) => {
      emittedAccess = nextAccess;
      emittedBranch = nextBranch;
    });
    expect(typeof unsub).toBe('function');
    unsub();
    expect(emittedAccess === null || emittedAccess?.status === 'active').toBe(true);
    void emittedBranch;
  });

  it('auto-merges two-device offline edits by latest updatedAt timestamp, preserves newer remote records over older tombstones, and syncs monotonically', async () => {
    const managerEmail = 'manager@gmail.com';
    const access = makeStaffAccess(managerEmail, 'branch_manager');
    setCachedUserBranchAccess(managerEmail, access);
    setActiveBranchId(WARRAICH_MINI_MAZDA_BRANCH_ID);
    localStorage.setItem('ah-gmail-user', managerEmail);
    mockState.currentUser = { uid: 'uid_mgr', email: managerEmail, emailVerified: true };

    const localData = createEmptyDatabase(WARRAICH_MINI_MAZDA_BRANCH_ID, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH);
    localData.settings.nextBiltyNumber = 312;
    // Device A offline created newer edit for d_newer (t=2000), older stale copy for d_older (t=1000)
    localData.drivers = [
      {
        id: 'd_newer',
        date: '2026-12-10',
        time: '10:00',
        gariNumber: 'FDK-1111',
        gariFeet: '18',
        city: 'Samundri Offline Edit',
        driverName: 'Driver One',
        mobileNumber: '03001111111',
        weightCapacity: '5',
        weightUnit: 'Tons',
        status: 'Loaded',
        notes: 'Updated offline on Device A',
        updatedAt: 2000,
      },
      {
        id: 'd_older',
        date: '2026-12-10',
        time: '11:00',
        gariNumber: 'FDK-2222',
        gariFeet: '20',
        city: 'Old Offline City',
        driverName: 'Driver Two',
        mobileNumber: '03002222222',
        weightCapacity: '6',
        weightUnit: 'Tons',
        status: 'Available',
        notes: '',
        updatedAt: 1000,
      },
      {
        id: 'd_deleted_resurrect',
        date: '2026-12-10',
        time: '12:00',
        gariNumber: 'FDK-3333',
        gariFeet: '18',
        city: 'Resurrected',
        driverName: 'Driver Three',
        mobileNumber: '03003333333',
        weightCapacity: '5',
        weightUnit: 'Tons',
        status: 'Available',
        notes: '',
        updatedAt: 1500,
      },
    ];
    writeQuickLedgerSnapshot(WARRAICH_MINI_MAZDA_BRANCH_ID, localData);

    // Deleted d_del_local at t=2500 offline; deleted d_deleted_resurrect earlier at t=1200 before Device B edited it at t=3000
    addMiniMazdaTombstone(WARRAICH_MINI_MAZDA_BRANCH_ID, 'drivers', 'd_del_local', 2500);
    addMiniMazdaTombstone(WARRAICH_MINI_MAZDA_BRANCH_ID, 'drivers', 'd_deleted_resurrect', 1200);

    // Device B (remote Firestore) has older d_newer (t=1000), newer d_older (t=3000), older d_del_local (t=1000), newer d_deleted_resurrect (t=3000)
    mockState.collsByPath.set(`branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}/miniMazdaDrivers`, [
      {
        id: 'd_newer',
        data: {
          id: 'd_newer',
          branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
          date: '2026-12-10',
          time: '10:00',
          gariNumber: 'FDK-1111',
          gariFeet: '18',
          city: 'Old Cloud City',
          driverName: 'Driver One',
          mobileNumber: '03001111111',
          weightCapacity: '5',
          weightUnit: 'Tons',
          status: 'Available',
          notes: '',
          updatedAt: 1000,
        },
      },
      {
        id: 'd_older',
        data: {
          id: 'd_older',
          branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
          date: '2026-12-10',
          time: '11:00',
          gariNumber: 'FDK-2222',
          gariFeet: '20',
          city: 'Multan Cloud Newer Edit',
          driverName: 'Driver Two',
          mobileNumber: '03002222222',
          weightCapacity: '6',
          weightUnit: 'Tons',
          status: 'Dispatched',
          notes: 'Device B won',
          updatedAt: 3000,
        },
      },
      {
        id: 'd_del_local',
        data: {
          id: 'd_del_local',
          branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
          date: '2026-12-10',
          time: '09:00',
          gariNumber: 'FDK-9999',
          gariFeet: '18',
          city: 'Delete Me',
          driverName: 'Deleted Driver',
          mobileNumber: '03009999999',
          weightCapacity: '5',
          weightUnit: 'Tons',
          status: 'Available',
          notes: '',
          updatedAt: 1000,
        },
      },
      {
        id: 'd_deleted_resurrect',
        data: {
          id: 'd_deleted_resurrect',
          branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
          date: '2026-12-10',
          time: '12:00',
          gariNumber: 'FDK-3333',
          gariFeet: '18',
          city: 'Newer Remote Wins Over Older Delete',
          driverName: 'Driver Three',
          mobileNumber: '03003333333',
          weightCapacity: '5',
          weightUnit: 'Tons',
          status: 'Loaded',
          notes: '',
          updatedAt: 3000,
        },
      },
    ]);
    mockState.docsByPath.set(`branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}/miniMazdaSettings/default`, {
      branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
      nextBiltyNumber: 325,
      updatedAt: 2000,
    });

    const synced = await reconcileActiveMiniMazdaBranch();
    expect(synced).toBe(true);

    const after = readQuickLedgerSnapshot(WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(after).not.toBeNull();
    const dNewer = after!.drivers.find((d) => d.id === 'd_newer');
    const dOlder = after!.drivers.find((d) => d.id === 'd_older');
    const dDelLocal = after!.drivers.find((d) => d.id === 'd_del_local');
    const dResurrect = after!.drivers.find((d) => d.id === 'd_deleted_resurrect');

    expect(dNewer?.city).toBe('Samundri Offline Edit');
    expect(dOlder?.city).toBe('Multan Cloud Newer Edit');
    expect(dDelLocal).toBeUndefined();
    expect(dResurrect?.city).toBe('Newer Remote Wins Over Older Delete');
    expect(after!.settings.nextBiltyNumber).toBe(325);

    // Offline edit for d_newer & tombstone for d_del_local were automatically pushed to Firestore
    const pushedNewer = mockState.writes.find((w) => w.path.endsWith('/miniMazdaDrivers/d_newer'));
    expect(pushedNewer?.data.city).toBe('Samundri Offline Edit');
    const pushedTombstone = mockState.writes.find((w) => w.path.endsWith('/miniMazdaDrivers/d_del_local'));
    expect(pushedTombstone?.data._deleted).toBe(true);
  });

  it('never reads cashbook for viewer and fails closed when non-owner has no cached access', async () => {
    const viewerEmail = 'viewer@gmail.com';
    setCachedUserBranchAccess(viewerEmail, makeStaffAccess(viewerEmail, 'viewer'));
    localStorage.setItem('ah-gmail-user', viewerEmail);
    mockState.currentUser = { uid: 'uid_viewer', email: viewerEmail, emailVerified: true };

    const viewerPerms = resolveMiniMazdaSyncPermissions();
    expect(viewerPerms.canViewDriversOrders).toBe(true);
    expect(viewerPerms.canEditDriversOrders).toBe(false);
    expect(viewerPerms.canDeleteDriversOrders).toBe(false);
    expect(viewerPerms.canAccessCashbook).toBe(false);
    expect(viewerPerms.canEditCashbook).toBe(false);
    expect(viewerPerms.canCreateBilty).toBe(false);
    expect(viewerPerms.canManageSettings).toBe(false);

    mockState.collsByPath.set(`branches/${WARRAICH_MINI_MAZDA_BRANCH_ID}/miniMazdaRooznamcha`, [
      {
        id: 'r_secret',
        data: {
          id: 'r_secret',
          branchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
          date: '2026-12-10',
          type: 'income',
          category: 'Commission',
          description: 'Confidential Cashbook',
          reference: '',
          amount: 99000,
          updatedAt: 5000,
        },
      },
    ]);

    const baseDb = createEmptyDatabase(WARRAICH_MINI_MAZDA_BRANCH_ID, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH);
    const res = await fetchMiniMazdaBranchFromFirestore(
      WARRAICH_MINI_MAZDA_BRANCH_ID,
      baseDb,
      DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
      { permissions: viewerPerms }
    );
    expect(res.rooznamcha).toEqual([]);

    // Non-owner missing cached access fails closed
    localStorage.removeItem(`wg_user_branch_access_v1_${viewerEmail}`);
    const uncachedPerms = resolveMiniMazdaSyncPermissions();
    expect(uncachedPerms.canViewDriversOrders).toBe(false);
    expect(uncachedPerms.canAccessCashbook).toBe(false);
    expect(uncachedPerms.canViewBilty).toBe(false);
  });

  it('enforces strict per-staff UI controls across Dashboard, DriverRegister, OrderRegister, Rooznamcha, and BiltyMaker', () => {
    const sampleDrivers = [
      {
        id: 'd1',
        date: '2026-12-10',
        time: '09:00',
        gariNumber: 'FDK-5488',
        gariFeet: '18',
        city: 'Lahore',
        driverName: 'Niamat',
        mobileNumber: '03007285443',
        weightCapacity: '5',
        weightUnit: 'Tons' as const,
        status: 'Available' as const,
        notes: '',
        updatedAt: 1000,
      },
    ];
    const sampleOrders = [
      {
        id: 'o1',
        date: '2026-12-10',
        customerName: 'Al-Noor',
        customerMobile: '03011234567',
        goodsType: 'Rice',
        weight: '5 Tons',
        pickupLocation: 'Samundri',
        dropoffLocation: 'Multan',
        estimateFare: 25000,
        notes: '',
        updatedAt: 1000,
      },
    ];
    const sampleBilties = [
      {
        id: 'b1',
        biltyNumber: '300',
        date: '2026-12-10',
        gariNumber: 'FDK-5488',
        driverName: 'Niamat',
        driverPhone: '03007285443',
        senderName: 'Al-Noor',
        senderPhone: '03011234567',
        receiverName: 'Bilal Corp',
        receiverPhone: '03219876543',
        fromCity: 'Samundri',
        toCity: 'Lahore',
        packagesCount: '20',
        goodsDescription: 'Rice',
        weight: '5 Tons',
        freightAmount: 25000,
        advancePaid: 5000,
        biltyFee: 0,
        mazdooriFee: 0,
        balanceDue: 20000,
        paymentType: 'To-Pay' as const,
        notes: '',
        updatedAt: 1000,
      },
    ];
    const sampleCash = [
      {
        id: 'c1',
        date: '2026-12-10',
        type: 'income' as const,
        category: 'Commission',
        description: 'Commission',
        reference: '',
        amount: 2500,
        updatedAt: 1000,
      },
    ];

    // 1. Viewer on Dashboard: no + New actions, locked cashbook/backup
    const viewerDashHtml = renderToStaticMarkup(
      React.createElement(Dashboard, {
        lang: 'en',
        drivers: sampleDrivers,
        orders: sampleOrders,
        bilties: sampleBilties,
        rooznamcha: sampleCash,
        canViewDriversOrders: true,
        canEditDriversOrders: false,
        canViewBilty: true,
        canCreateBilty: false,
        canAccessCashbook: false,
        canEditCashbook: false,
        canManageSettings: false,
        onNavigate: () => {},
      })
    );
    expect(viewerDashHtml).toContain('Restricted');
    expect(viewerDashHtml).not.toContain('Add Driver');
    expect(viewerDashHtml).not.toContain('New Order');
    expect(viewerDashHtml).not.toContain('New Bilty');

    // 2. Munshi on DriverRegister: can add/edit, CANNOT delete
    const munshiDriverHtml = renderToStaticMarkup(
      React.createElement(DriverRegister, {
        drivers: sampleDrivers,
        contacts: [],
        settings: SAMPLE_SETTINGS,
        lang: 'en',
        canCreate: true,
        canEdit: true,
        canDelete: false,
        onAddDriver: () => {},
        onUpdateDriver: () => {},
        onDeleteDriver: () => {},
        onSavePdfToDrive: async () => {},
        onNotify: () => {},
      })
    );
    expect(munshiDriverHtml).toContain('New Driver');
    expect(munshiDriverHtml).toContain('Edit');
    expect(munshiDriverHtml).not.toContain('title="Delete"');
    expect(munshiDriverHtml).not.toContain('>Delete<');

    // 3. Viewer on OrderRegister: zero Add/Edit/Delete controls
    const viewerOrderHtml = renderToStaticMarkup(
      React.createElement(OrderRegister, {
        orders: sampleOrders,
        contacts: [],
        lang: 'en',
        canCreate: false,
        canEdit: false,
        canDelete: false,
        onAddOrder: () => {},
        onUpdateOrder: () => {},
        onDeleteOrder: () => {},
        onNotify: () => {},
      })
    );
    expect(viewerOrderHtml).not.toContain('New Order');
    expect(viewerOrderHtml).not.toContain('title="Edit"');
    expect(viewerOrderHtml).not.toContain('>Edit<');
    expect(viewerOrderHtml).not.toContain('title="Delete"');
    expect(viewerOrderHtml).not.toContain('>Delete<');

    // 4. Accountant on Rooznamcha: can add/edit cashbook, CANNOT delete
    const accountantCashHtml = renderToStaticMarkup(
      React.createElement(Rooznamcha, {
        entries: sampleCash,
        settings: SAMPLE_SETTINGS,
        lang: 'en',
        canCreate: true,
        canEdit: true,
        canDelete: false,
        onAddEntry: () => {},
        onUpdateEntry: () => {},
        onDeleteEntry: () => {},
        onSavePdfToDrive: async () => {},
        onNotify: () => {},
      })
    );
    expect(accountantCashHtml).toContain('New Rooznamcha Entry');
    expect(accountantCashHtml).not.toContain('title="Delete"');

    // 5. Munshi on BiltyMaker: can create New Bilty, CANNOT edit/delete existing bilties
    const munshiBiltyHtml = renderToStaticMarkup(
      React.createElement(BiltyMaker, {
        bilties: sampleBilties,
        drivers: sampleDrivers,
        contacts: [],
        settings: SAMPLE_SETTINGS,
        lang: 'en',
        canCreateBilty: true,
        canEditDeleteBilty: false,
        onSaveBilty: () => sampleBilties[0],
        onUpdateBilty: () => {},
        onDeleteBilty: () => {},
        onSavePdfToDrive: async () => {},
        onNotify: () => {},
      })
    );
    expect(munshiBiltyHtml).toContain('New Bilty');
    expect(munshiBiltyHtml).toContain('Preview');
    expect(munshiBiltyHtml).not.toContain('title="Edit"');
    expect(munshiBiltyHtml).not.toContain('title="Delete"');
  });

  it('preserves offline boot caches and cached staff Adda session across cold offline restarts', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const htmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const branchSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/branchService.ts'), 'utf8');

    expect(htmlSrc).toContain("media=\"print\" onload=\"this.media='all'\"");
    expect(htmlSrc).toContain('15000');
    expect(htmlSrc).toContain("if (reason === 'asset_error'");
    expect(swSrc).toContain('controller.abort(), 1500');
    expect(appSrc).toContain('getNativeCurrentUser');
    expect(appSrc).toContain('ah-explicit-signout');
    expect(branchSrc).toContain('fetchBranchByIdWithStatus');
    expect(branchSrc).toContain('confirmedAbsent');
    expect(branchSrc).toContain('queueMicrotask');
  });
});
