import { describe, expect, it, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  WARRAICH_MINI_MAZDA_BRANCH_ID,
  isMiniMazdaBranch,
} from '../utils/authUtils';
import {
  DEFAULT_HEAD_OFFICE_BRANCH,
  DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
  clearLocalBranchAndAddaCachesSync,
  getCachedBranchById,
  getCachedBranches,
  setCachedBranches,
} from '../utils/branchContext';
import {
  DEFAULT_BILTY_STATIONERY,
  splitContactNameAndNickname,
} from '../miniMazda/i18n';
import {
  computeMiniMazdaKiraya,
  mergeImportedDriverSheets,
  migrateStationerySettings,
} from '../miniMazda/storage';
import { buildSavedContactsDirectory } from '../miniMazda/contacts';
import { clearDriveAccessToken, getDriveAccessToken } from '../miniMazda/driveAuth';
import { DriveApiError, parseDriveSyncError } from '../miniMazda/driveSync';
import type { BiltyRecord, DriverEntry, OrderEntry } from '../miniMazda/types';

function setupMemoryStorage() {
  const store: Record<string, string> = {};
  globalThis.localStorage = {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, val: string) => {
      store[key] = String(val);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    key: (i: number) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  } as unknown as Storage;
}

describe('Warraich Mini Mazda Adda Integration', () => {
  beforeEach(() => {
    setupMemoryStorage();
    localStorage.clear();
    clearDriveAccessToken();
  });

  it('seeds canonical Warraich Mini Mazda branch defaults with addaFlavor mini_mazda and startingBiltySeq 300', () => {
    expect(WARRAICH_MINI_MAZDA_BRANCH_ID).toBe('warraich_mini_mazda');
    expect(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.id).toBe(WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.addaFlavor).toBe('mini_mazda');
    expect(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.branchCode).toBe('WMM');
    expect(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.startingBiltySeq).toBe(300);
    expect(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH.phoneNumbers).toContain('0300-7285443');

    expect(isMiniMazdaBranch(DEFAULT_WARRAICH_MINI_MAZDA_BRANCH)).toBe(true);
    expect(isMiniMazdaBranch({ id: 'custom_mini', addaFlavor: 'mini_mazda' })).toBe(true);
    expect(isMiniMazdaBranch({ id: 'head', addaFlavor: 'standard' })).toBe(false);

    setCachedBranches([
      {
        ...DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
        addaFlavor: undefined,
        startingBiltySeq: 0,
      },
    ]);
    const hydrated = getCachedBranchById(WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(hydrated?.addaFlavor).toBe('mini_mazda');
    expect(hydrated?.startingBiltySeq).toBe(300);
  });

  it('always includes warraich_mini_mazda in getCachedBranches even when legacy cache only held head office', () => {
    expect(getCachedBranches().map((b) => b.id)).toEqual(
      expect.arrayContaining([DEFAULT_HEAD_OFFICE_BRANCH.id, WARRAICH_MINI_MAZDA_BRANCH_ID])
    );

    localStorage.setItem('wg_branches_cache_v1', JSON.stringify([DEFAULT_HEAD_OFFICE_BRANCH]));
    const restored = getCachedBranches();
    expect(restored.length).toBeGreaterThanOrEqual(2);
    expect(restored.some((b) => b.id === WARRAICH_MINI_MAZDA_BRANCH_ID)).toBe(true);

    // Preserves paused/edited state when explicitly cached or returned from Firestore
    setCachedBranches([
      DEFAULT_HEAD_OFFICE_BRANCH,
      { ...DEFAULT_WARRAICH_MINI_MAZDA_BRANCH, active: false, phoneNumbers: '0300-1111111' },
    ]);
    const updated = getCachedBranchById(WARRAICH_MINI_MAZDA_BRANCH_ID);
    expect(updated?.active).toBe(false);
    expect(updated?.phoneNumbers).toBe('0300-1111111');
  });

  it('splits contact name and bracketed nickname and migrates legacy stationery defaults (fd6ed2f)', () => {
    expect(splitContactNameAndNickname('عمران حیدر وڑائچ (چاچا وڑائچ)')).toEqual({
      mainName: 'عمران حیدر وڑائچ',
      nickname: '(چاچا وڑائچ)',
    });
    expect(splitContactNameAndNickname('اصغر مغل')).toEqual({
      mainName: 'اصغر مغل',
      nickname: '',
    });

    const migrated = migrateStationerySettings({
      primaryContactTitle: 'عمران حیدر وڑائچ سمندری والے',
      primaryContactPhones: ['0300-7285443', '0300-7249443', '0324-7220443', '0342-1979443'],
    });
    expect(migrated.primaryContactTitle).toBe(DEFAULT_BILTY_STATIONERY.primaryContactTitle);
    expect(migrated.primaryContactPhones).toEqual(DEFAULT_BILTY_STATIONERY.primaryContactPhones);
  });

  it('computes kiraya, base payable, optional bilty/mazdoori extras, and omits zero extra charges', () => {
    const basic = computeMiniMazdaKiraya({
      freightAmount: 25000,
      advancePaid: 10000,
      biltyFee: 0,
      mazdooriFee: 0,
    });
    expect(basic.totalFreight).toBe(25000);
    expect(basic.advancePaid).toBe(10000);
    expect(basic.basePayable).toBe(15000);
    expect(basic.hasExtraCharges).toBe(false);
    expect(basic.finalPayable).toBe(15000);

    const withExtras = computeMiniMazdaKiraya({
      freightAmount: 25000,
      advancePaid: 10000,
      biltyFee: 500,
      mazdooriFee: 1200,
    });
    expect(withExtras.hasExtraCharges).toBe(true);
    expect(withExtras.finalPayable).toBe(16700);
  });

  it('deduplicates saved contacts across drivers, orders, and bilties', () => {
    const drivers: DriverEntry[] = [
      {
        id: 'd1',
        date: '2026-12-01',
        time: '09:00',
        gariNumber: 'FDK-5488',
        gariFeet: '18',
        city: 'Lahore',
        driverName: 'Niamat',
        mobileNumber: '0300-7285443',
        weightCapacity: '5',
        weightUnit: 'Tons',
        status: 'Available',
        notes: '',
        updatedAt: 1000,
      },
    ];
    const orders: OrderEntry[] = [
      {
        id: 'o1',
        date: '2026-12-01',
        customerName: 'Usman Traders',
        customerMobile: '03011234567',
        goodsType: 'Fertilizer',
        weight: '4 Tons',
        pickupLocation: 'Samundri',
        dropoffLocation: 'Multan',
        estimateFare: 22000,
        notes: '',
        updatedAt: 1000,
      },
    ];
    const bilties: BiltyRecord[] = [
      {
        id: 'b1',
        biltyNumber: '300',
        date: '2026-12-01',
        gariNumber: 'FDK-5488',
        driverName: 'Niamat',
        driverPhone: '3007285443',
        senderName: 'Al-Noor',
        senderPhone: '03219876543',
        receiverName: 'Bilal Corp',
        receiverPhone: '03011234567',
        fromCity: 'Samundri',
        toCity: 'Lahore',
        packagesCount: '40',
        goodsDescription: 'Rice',
        weight: '5 Tons',
        freightAmount: 20000,
        advancePaid: 5000,
        biltyFee: 0,
        mazdooriFee: 0,
        balanceDue: 15000,
        paymentType: 'To-Pay',
        notes: '',
        updatedAt: 1000,
      },
    ];

    const directory = buildSavedContactsDirectory(drivers, orders, bilties);
    const digitsKeys = directory.map((c) => c.id);
    expect(digitsKeys).toContain('p_3007285443');
    expect(digitsKeys).toContain('p_3011234567');
    expect(digitsKeys).toContain('p_3219876543');
    expect(directory.length).toBe(3);
  });

  it('respects tombstone IDs when merging pre-imported driver sheet rows', () => {
    const initial = mergeImportedDriverSheets([], []);
    expect(initial.merged.length).toBeGreaterThan(10);
    const firstId = initial.merged[0].id;

    const afterDelete = mergeImportedDriverSheets([], [firstId]);
    expect(afterDelete.merged.some((d) => d.id === firstId)).toBe(false);
    expect(afterDelete.merged.length).toBe(initial.merged.length - 1);
  });

  it('clears wg_v3_mini_mazda_* caches on branch reset while preserving personal guest data', () => {
    localStorage.setItem('wg_v3_mini_mazda_branch_warraich_mini_mazda', '{"version":2}');
    localStorage.setItem('wg_v3_mini_mazda_tombstones_warraich_mini_mazda', '{"drivers":["d1"]}');
    localStorage.setItem('wg_v2_guest_trips', '[{"id":"guest1"}]');

    clearLocalBranchAndAddaCachesSync({ preserveBranchesMetadata: true });

    expect(localStorage.getItem('wg_v3_mini_mazda_branch_warraich_mini_mazda')).toBeNull();
    expect(localStorage.getItem('wg_v3_mini_mazda_tombstones_warraich_mini_mazda')).toBeNull();
    expect(localStorage.getItem('wg_v2_guest_trips')).toBe('[{"id":"guest1"}]');
  });

  it('keeps Google Drive access tokens strictly in memory and clears cleanly', () => {
    clearDriveAccessToken();
    expect(getDriveAccessToken()).toBeNull();
    const keys = Object.keys(localStorage);
    expect(keys.some((k) => k.toLowerCase().includes('access_token'))).toBe(false);
  });

  it('parses Google Drive SERVICE_DISABLED errors into friendly messages with activation URL instead of raw JSON', () => {
    const err = new DriveApiError(
      403,
      'Google Drive API has not been used in project 805249879186 before or it is disabled.',
      'SERVICE_DISABLED',
      'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=805249879186'
    );
    const parsedEn = parseDriveSyncError(err, 'en');
    expect(parsedEn.isServiceDisabled).toBe(true);
    expect(parsedEn.activationUrl).toBe(
      'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=805249879186'
    );
    expect(parsedEn.message).toContain('Cloud Firestore');
    expect(parsedEn.message).not.toContain('ErrorInfo');

    const rawErr = new Error(
      'Google Drive API error (403): {"error":{"code":403,"message":"Google Drive API has not been used in project 805249879186 before or it is disabled."}}'
    );
    const parsedUr = parseDriveSyncError(rawErr, 'ur');
    expect(parsedUr.isServiceDisabled).toBe(true);
    expect(parsedUr.message).toContain('کلاؤڈ فائرسٹور');
    expect(parsedUr.message).not.toContain('{');
  });

  it('never renders QR codes or touches publicBiltyVerifications in Mini Mazda slip components', () => {
    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/OfficialBiltySheet.tsx'),
      'utf8'
    );
    const pdfSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/pdfGenerator.ts'),
      'utf8'
    );
    const workspaceSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/MiniMazdaWorkspace.tsx'),
      'utf8'
    );
    const storageSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/storage.ts'),
      'utf8'
    );

    for (const src of [sheetSrc, pdfSrc, workspaceSrc, storageSrc]) {
      expect(src).not.toMatch(/publicBiltyVerifications/);
      expect(src).not.toMatch(/QRCode|qrcode/);
    }
    expect(workspaceSrc).toContain('data-testid="wmm-header-sync"');
    expect(workspaceSrc).not.toContain('t.signInShort');
    expect(workspaceSrc).toContain('markFirestoreChangeSynced');
    expect(workspaceSrc).toContain('throwOnError: true');
    expect(storageSrc).toContain('pendingChanges: 0');
  });

  it('keeps HomeView free of any branch switcher dropdown even when multiple branches exist', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { HomeView } = await import('../components/views/HomeView');

    const html = renderToStaticMarkup(
      React.createElement(HomeView, {
        lang: 'en',
        trips: [],
        vehicles: [],
        drivers: [],
        bilties: [],
        userRole: 'owner',
        userEmail: 'warraichgoods43@gmail.com',
        userDisplayName: 'Zahdan Nasar',
        userBranchAccess: null,
        authInitialized: true,
        isBiltyAuthorized: true,
        onNavigate: () => {},
        activeBranch: DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
        branches: [DEFAULT_HEAD_OFFICE_BRANCH, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH],
        canManageBranchStaff: true,
      })
    );

    expect(html).not.toContain('creator-branch-switcher');
    expect(html).not.toContain('Select Active Branch');
    expect(html).toContain('Create New Bilty');
    expect(html).toContain('home-owner-adda-panel');
  });

  it('renders 2x2 Mini Mazda Dashboard book tiles with separate Open tap area and single + New Entry button', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { Dashboard } = await import('../miniMazda/components/Dashboard');

    const html = renderToStaticMarkup(
      React.createElement(Dashboard, {
        lang: 'en',
        drivers: [],
        orders: [],
        rooznamcha: [],
        bilties: [],
        onNavigate: () => {},
      })
    );

    expect(html).toContain('wmm-dashboard-grid');
    expect(html).not.toContain('+ New Entry');
    for (const id of ['drivers', 'orders', 'rooznamcha', 'bilty']) {
      expect(html).toContain(`data-testid="wmm-card-${id}"`);
      expect(html).toContain(`data-testid="wmm-open-${id}"`);
      expect(html).toContain(`data-testid="wmm-new-${id}"`);
    }
    expect(html).not.toMatch(/rounded-full\s+px-2\s+py-0\.5/);
  });

  it('autofills toCity from selected driver, preloads fonts in pdfGenerator, and subscribes directly to warraich_mini_mazda member doc', () => {
    const biltyMakerSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/BiltyMaker.tsx'),
      'utf8'
    );
    const pdfGenSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/pdfGenerator.ts'),
      'utf8'
    );
    const branchServiceSrc = fs.readFileSync(
      path.resolve(__dirname, '../utils/branchService.ts'),
      'utf8'
    );

    expect(biltyMakerSrc).toContain("toCity: prev.toCity || found.city || ''");
    expect(biltyMakerSrc).not.toContain('drivers.slice(0, 60)');
    expect(pdfGenSrc).toContain('document.fonts.load');
    expect(pdfGenSrc).not.toContain('Noto Sans Arabic');
    expect(branchServiceSrc).toContain('WARRAICH_MINI_MAZDA_BRANCH_ID');
    expect(branchServiceSrc).toContain('unsubMiniMazda');
  });
});
