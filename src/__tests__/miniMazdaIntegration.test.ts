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
  createEmptyDatabase,
  mergeImportedDriverSheets,
  migrateStationerySettings,
} from '../miniMazda/storage';
import { buildSavedContactsDirectory } from '../miniMazda/contacts';
import { clearDriveAccessToken, getDriveAccessToken } from '../miniMazda/driveAuth';
import { DriveApiError, parseDriveSyncError } from '../miniMazda/driveSync';
import {
  formatGariWithDash,
  formatMobileWithDash,
  wrapMultilineParagraphs,
} from '../miniMazda/formatting';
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
    expect(workspaceSrc).not.toContain('data-testid="wmm-header-sync"');
    expect(workspaceSrc).not.toContain('onClick={onToggleLang}');
    expect(workspaceSrc).toContain('!showBackHomeLabel');
    expect(workspaceSrc).toContain('handleUnifiedSync');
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
    for (const id of ['drivers', 'orders', 'bilty']) {
      expect(html).toContain(`data-testid="wmm-card-${id}"`);
      expect(html).toContain(`data-testid="wmm-open-${id}"`);
      expect(html).toContain(`data-testid="wmm-new-${id}"`);
    }
    expect(html).not.toContain('data-testid="wmm-card-rooznamcha"');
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

  it('auto-formats mobile numbers after 4 digits and vehicle numbers with dashes after English letters without trapping Backspace', () => {
    expect(formatMobileWithDash('0300', '030')).toBe('0300-');
    expect(formatMobileWithDash('0300', '0300-')).toBe('0300');
    expect(formatMobileWithDash('03001234567')).toBe('0300-1234567');
    expect(formatMobileWithDash('+92 300 1234567')).toBe('0300-1234567');
    expect(formatMobileWithDash('3216950320')).toBe('0321-6950320');

    expect(formatGariWithDash('gam718')).toBe('GAM-718');
    expect(formatGariWithDash('LES 8086')).toBe('LES-8086');
    expect(formatGariWithDash('LE19 6543')).toBe('LE-19-6543');
    expect(formatGariWithDash('3275')).toBe('3275');
    expect(formatGariWithDash('GAM', 'GAM-')).toBe('GAM');
  });

  it('preserves Enter line breaks while wrapping long lines inside goodsDescription', () => {
    const measure = (text: string) => text.length * 10;
    const wrapped = wrapMultilineParagraphs(
      measure,
      '10 Cartons Tea\n20 Bags Sugar\nVery long line that needs wrapping cleanly onto next line',
      220,
      20
    );
    expect(wrapped[0]).toBe('10 Cartons Tea');
    expect(wrapped[1]).toBe('20 Bags Sugar');
    expect(wrapped.length).toBeGreaterThanOrEqual(4);
    expect(wrapped.join(' ')).toContain('onto next line');
  });

  it('enforces centered Bilty entries on top table row, LTR isolated party phones, plain Col 6 breakdown with enlarged total, Edit/Delete actions, and 450 DPI PDF output', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { OfficialBiltySheet } = await import('../miniMazda/components/OfficialBiltySheet');
    const { BiltyMaker } = await import('../miniMazda/components/BiltyMaker');

    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/OfficialBiltySheet.tsx'),
      'utf8'
    );
    const pdfGenSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/pdfGenerator.ts'),
      'utf8'
    );
    const wizardSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/StepEntryWizard.tsx'),
      'utf8'
    );
    const driverRegSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/DriverRegister.tsx'),
      'utf8'
    );
    const orderRegSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/OrderRegister.tsx'),
      'utf8'
    );
    const ownerBranchesSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/OwnerBranchesPanel.tsx'),
      'utf8'
    );
    const biltyMakerSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/BiltyMaker.tsx'),
      'utf8'
    );

    // Formatting wired across all Mini Mazda forms & Setting counter profile editor
    expect(wizardSrc).toContain('formatInput');
    expect(wizardSrc).toContain('startInReview');
    expect(driverRegSrc).toContain('formatGariWithDash');
    expect(driverRegSrc).toContain('formatMobileWithDash');
    expect(orderRegSrc).toContain('formatMobileWithDash');
    expect(ownerBranchesSrc).toContain('formatMobileWithDash');

    // Remarks have NO yellow strip and NO border lines in sheet or PDF
    expect(sheetSrc).not.toContain('remarksText && (\n                          <div className="mb-2 border-y');
    expect(sheetSrc).toContain('text-[14.5px] font-bold leading-snug text-slate-900 whitespace-pre-wrap');
    expect(pdfGenSrc).not.toContain("ctx.fillStyle = '#fef9c3';\n    ctx.fillRect(colLeft");

    // Terms box has right-side شرائط label + vertical divider + taller spacing
    expect(sheetSrc).toContain('border-e-[1.5px] border-[#d97706]');
    expect(sheetSrc).toContain('leading-[1.82]');
    expect(pdfGenSrc).toContain('const dividerX = termsX + termsW - labelColW;');
    expect(pdfGenSrc).toContain('ctx.moveTo(dividerX, footerY);');

    // Crisp 300 DPI (2x scale) JPEG+FAST PDF rendering + preserved Enter multiline goods (prevents Android WebView OOM)
    expect(pdfGenSrc).toContain("createPageCanvas('ur', W, H, 2)");
    expect(pdfGenSrc).toContain("toDataURL('image/jpeg'");
    expect(pdfGenSrc).toContain("canvasesToPdfBlob([canvas], 'portrait', 'FAST')");
    expect(pdfGenSrc).toContain('wrapMultilineParagraphs');

    // Centered Bilty number and horizontally centered, top-row aligned تفصیل مال in both sheet and PDF
    expect(sheetSrc).toContain('data-testid="wmm-bilty-number-value"');
    expect(sheetSrc).toContain('data-testid="wmm-goods-description-cell"');
    expect(sheetSrc).toContain('flex flex-1 items-start justify-center pt-0 pb-2 text-center');
    expect(pdfGenSrc).toContain('rightEdge - rightMetaW / 2');
    expect(pdfGenSrc).toContain('const startY = y + headerH + 68;');

    // Sender & Receiver LTR phone isolation + segmented PDF draw
    expect(sheetSrc).toContain('data-testid="wmm-sender-display"');
    expect(sheetSrc).toContain('data-testid="wmm-receiver-display"');
    expect(pdfGenSrc).toContain("ctx.direction = 'ltr';\n      ctx.textAlign = 'left';\n      ctx.fillText(cleanPhone");

    // Col 6 plain Bilty & Mazdoori rows + NO 3-col bottom bar + enlarged bottom total inside Col 6
    const biltyPdfSection = pdfGenSrc.slice(
      pdfGenSrc.indexOf('export async function generateBiltyPdfBlob'),
      pdfGenSrc.indexOf('export async function generateRooznamchaPdfBlob')
    );
    expect(sheetSrc).toContain('data-testid="wmm-col6-breakdown"');
    expect(sheetSrc).toContain('data-testid="wmm-col6-total-strip"');
    expect(sheetSrc).not.toContain('w-[50%] items-center justify-between');
    expect(sheetSrc).not.toContain('rounded-xs border border-slate-800 bg-slate-50/90');
    expect(biltyPdfSection).not.toContain('const freightSpanW = 156 + 144 + 304;');
    expect(biltyPdfSection).not.toContain("ctx.fillStyle = '#f8fafc';");
    expect(biltyPdfSection).toContain('getMonoFont(700, 33)');

    const baseSettings = createEmptyDatabase(
      WARRAICH_MINI_MAZDA_BRANCH_ID,
      DEFAULT_WARRAICH_MINI_MAZDA_BRANCH
    ).settings;

    // Render check: OfficialBiltySheet renders LTR phones & Col 6 plain fees with enlarged total
    const renderedSheet = renderToStaticMarkup(
      React.createElement(OfficialBiltySheet, {
        bilty: {
          id: 'b_test',
          biltyNumber: '355',
          date: '2026-12-13',
          gariNumber: 'GAM-718',
          driverName: 'Tariq',
          driverPhone: '0300-1112223',
          senderName: 'Haji Akram',
          senderPhone: '03017188167',
          receiverName: 'Bilal Traders',
          receiverPhone: '03214445566',
          fromCity: 'Samundri',
          toCity: 'Lahore',
          packagesCount: '20 Bags',
          goodsDescription: 'Super Kernel Rice',
          weight: '1000 KG',
          freightAmount: 26000,
          advancePaid: 6000,
          biltyFee: 500,
          mazdooriFee: 1000,
          balanceDue: 21500,
          paymentType: 'To-Pay',
          notes: '',
          updatedAt: Date.now(),
        },
        settings: baseSettings,
      })
    );
    expect(renderedSheet).toContain('dir="ltr"');
    expect(renderedSheet).toContain('0301-7188167');
    expect(renderedSheet).toContain('0321-4445566');
    expect(renderedSheet).toContain('data-testid="wmm-bilty-fee-row"');
    expect(renderedSheet).toContain('data-testid="wmm-mazdoori-fee-row"');
    expect(renderedSheet).toContain('data-testid="wmm-col6-total-strip"');
    expect(renderedSheet).toContain('21,500');

    // Render check: BiltyMaker exposes Edit & Delete buttons when canEditDeleteBilty is true
    expect(biltyMakerSrc).toContain('startInReview={Boolean(editingBilty)}');
    const makerHtml = renderToStaticMarkup(
      React.createElement(BiltyMaker, {
        bilties: [
          {
            id: 'b_edit',
            biltyNumber: '301',
            date: '2026-12-13',
            gariNumber: 'GAM-718',
            driverName: 'Tariq',
            driverPhone: '0300-1112223',
            senderName: 'Sender',
            senderPhone: '0301-1234567',
            receiverName: 'Receiver',
            receiverPhone: '0321-7654321',
            fromCity: 'Samundri',
            toCity: 'Lahore',
            packagesCount: '10',
            goodsDescription: 'Cargo',
            weight: '500',
            freightAmount: 20000,
            advancePaid: 0,
            biltyFee: 300,
            mazdooriFee: 700,
            balanceDue: 21000,
            paymentType: 'To-Pay',
            notes: '',
            updatedAt: Date.now(),
          },
        ],
        drivers: [],
        contacts: [],
        settings: baseSettings,
        lang: 'en',
        canCreateBilty: true,
        canEditDeleteBilty: true,
        onSaveBilty: (r) => ({ ...r, id: 'x', updatedAt: Date.now() }),
        onUpdateBilty: () => {},
        onDeleteBilty: () => {},
        onSavePdfToDrive: async () => {},
        onNotify: () => {},
      })
    );
    expect(makerHtml).toContain('title="Edit"');
    expect(makerHtml).toContain('title="Delete"');
    expect(makerHtml).toContain('Labor Charges: Rs. 700');
  });

  it('uses pure EN/UR labels in Mini Mazda & Adda Panel while preserving BiltyView language selector and Urdu Mini Mazda stationery', async () => {
    const { TRANSLATIONS } = await import('../miniMazda/i18n');
    const enValues = Object.values(TRANSLATIONS.en)
      .join('\n')
      .replace(/\{[^}]+\}/g, '');
    expect(enValues).not.toMatch(/Rooznamcha|Kiraya|Gari|Mazdoori|Peshgi|Wazan|Tafseel/i);
    expect(TRANSLATIONS.en.navRooznamcha).toBe('3. Daily Cashbook');
    expect(TRANSLATIONS.en.mazdooriFeeLabel).toBe('Labor Charges');
    expect(TRANSLATIONS.ur.wizardSkip).not.toContain('Skip');

    const biltyViewSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/views/BiltyView.tsx'),
      'utf8'
    );
    expect(biltyViewSrc).toContain('selectedLanguage');
    expect(biltyViewSrc).toContain('handleLanguageChange');
    expect(biltyViewSrc).toContain('ah-bilty-lang');

    const sheetSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/OfficialBiltySheet.tsx'),
      'utf8'
    );
    expect(sheetSrc).toContain('dir="rtl"');
    expect(sheetSrc).toContain('بلٹی نمبر');
    expect(sheetSrc).not.toContain('flex h-[190px] flex-col justify-between overflow-hidden');
  });

  it('wires native Android printing, lightweight PDF download, WhatsApp PDF sharing, and pb-safe mobile layout', () => {
    const biltyMakerSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/BiltyMaker.tsx'),
      'utf8'
    );
    const nativeExportSrc = fs.readFileSync(
      path.resolve(__dirname, '../utils/nativeExport.ts'),
      'utf8'
    );
    const indexCssSrc = fs.readFileSync(
      path.resolve(__dirname, '../index.css'),
      'utf8'
    );

    // Print uses AndroidPrinter/AndroidBridge via triggerNativePrint and never raw window.print()
    expect(biltyMakerSrc).toContain('triggerNativePrint');
    expect(biltyMakerSrc).not.toContain('window.print()');

    // WhatsApp share generates PDF and attaches file cleanly without text override on native
    expect(biltyMakerSrc).toContain('omitTextOnFileShare: true');
    expect(biltyMakerSrc).toContain('generateBiltyPdfBlob(record, settings)');

    // Capacitor native failure must throw cleanly instead of falling through to <a download> WebView fallback
    expect(nativeExportSrc).toContain('throw capErr instanceof Error ? capErr');
    expect(nativeExportSrc).toContain('AndroidPrinter?.print');

    // Safe bottom inset & non-clipping Nastaliq/landscape CSS
    expect(indexCssSrc).toContain('.pb-safe');
    expect(indexCssSrc).not.toContain('line-height: 1.75 !important;');
  });

  it('streamlines Mini Mazda Dashboard, removes headers/footer on inner pages, eliminates duplicate +, moves Counter Profile & Templates to Setting, and restricts Head Office/Add Branch to creator', async () => {
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { Dashboard } = await import('../miniMazda/components/Dashboard');
    const { DriveSettings } = await import('../miniMazda/components/DriveSettings');
    const { BiltyMaker } = await import('../miniMazda/components/BiltyMaker');
    const { OwnerBranchesPanel } = await import('../components/OwnerBranchesPanel');
    const { TRANSLATIONS } = await import('../miniMazda/i18n');

    const workspaceSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/MiniMazdaWorkspace.tsx'),
      'utf8'
    );
    const addaPanelSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/views/AddaPanelView.tsx'),
      'utf8'
    );
    const ownerBranchesSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/OwnerBranchesPanel.tsx'),
      'utf8'
    );
    const driveSettingsSrc = fs.readFileSync(
      path.resolve(__dirname, '../miniMazda/components/DriveSettings.tsx'),
      'utf8'
    );

    // 1 & 2. Dashboard omits 'Counter Dashboard' and Drive button; Google Drive lives in sidebar
    const dashHtml = renderToStaticMarkup(
      React.createElement(Dashboard, {
        lang: 'en',
        drivers: [],
        orders: [],
        rooznamcha: [],
        bilties: [],
        onNavigate: () => {},
      })
    );
    expect(dashHtml).not.toContain('Counter Dashboard');
    expect(dashHtml).not.toContain("onNavigate('drive')");
    expect(dashHtml).not.toContain('Drive & Settings');
    expect(workspaceSrc).toContain("id: 'drive'");
    expect(workspaceSrc).toContain("label: t.navDrive");

    // 4 & 6. Top header ONLY on dashboard; mobile bottom footer bar removed; AddaPanelView hides top header on Mini Mazda inner pages
    expect(workspaceSrc).toContain("{activeTab === 'dashboard' && (");
    expect(workspaceSrc).not.toContain('aria-label="Mobile Navigation"');
    expect(addaPanelSrc).toContain("!(isMiniMazdaBranch(activeBranch) && subModule !== 'hub')");

    // 5. No duplicated + signs in EN or UR labels or BiltyMaker "+ New" button
    for (const key of ['newBiltyShort', 'newDriverBtn', 'newOrderBtn', 'newBiltyBtn', 'newRoozBtn'] as const) {
      expect(TRANSLATIONS.en[key]).not.toMatch(/^\+/);
      expect(TRANSLATIONS.ur[key]).not.toMatch(/^\+/);
    }
    const emptyMakerHtml = renderToStaticMarkup(
      React.createElement(BiltyMaker, {
        bilties: [],
        drivers: [],
        contacts: [],
        settings: createEmptyDatabase(WARRAICH_MINI_MAZDA_BRANCH_ID, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH).settings,
        lang: 'en',
        canCreateBilty: true,
        canEditDeleteBilty: true,
        onSaveBilty: (r) => ({ ...r, id: 'x', updatedAt: Date.now() }),
        onUpdateBilty: () => {},
        onDeleteBilty: () => {},
        onSavePdfToDrive: async () => {},
        onNotify: () => {},
      })
    );
    expect(emptyMakerHtml).not.toContain('+ New');

    // 8. DriveSettings has NO Counter Profile, Official Stationery, or WhatsApp Templates
    const driveHtml = renderToStaticMarkup(
      React.createElement(DriveSettings, {
        lang: 'en',
        isOnline: true,
        user: null,
        hasToken: false,
        isSyncing: false,
        authError: null,
        driveActivationUrl: null,
        syncMeta: {
          pendingChanges: 0,
          lastLocalEditAt: 0,
          lastSyncedAt: null,
          lastDriveModifiedTime: null,
        },
        pendingPdfs: [],
        driveFiles: [],
        driveFolderName: 'WarraichMiniMazdaAdda',
        onGoogleLogin: async () => {},
        onGoogleLogout: async () => {},
        onSyncNow: async () => {},
        onRestoreFromDrive: async () => {},
        onRefreshDriveFiles: async () => {},
        onFlushPendingPdfs: async () => {},
        onDeleteDriveFile: async () => {},
      })
    );
    expect(driveHtml).not.toContain('Counter Profile');
    expect(driveHtml).not.toContain('Official Urdu Bilty Stationery');
    expect(driveHtml).not.toContain('WhatsApp Marketing Templates');
    expect(driveSettingsSrc).not.toContain('whatsappTemplatesTitle');

    // Sidebar & Adda hub use "Setting" / "سیٹنگز" for Creator & Branch Owners
    expect(workspaceSrc).toContain("(isCreator || isBranchOwnerUser) && onOpenBranches");
    expect(workspaceSrc).toContain("lang === 'ur' ? 'سیٹنگز' : 'Setting'");
    expect(addaPanelSrc).toContain("isUr ? '7. سیٹنگز' : '7. Setting'");
    expect(addaPanelSrc).not.toContain('Manage Branches');

    // 3, 7, 8. Setting panel: non-creator sees Mini Mazda Counter Profile/Stationery/Templates card WITHOUT Head Office or Add New Branch; zero overflow-clipping classes
    expect(ownerBranchesSrc).toContain('overflow-x-hidden');
    expect(ownerBranchesSrc).toContain('setting-counter-profile-editor');
    const branchOwnerSettingHtml = renderToStaticMarkup(
      React.createElement(OwnerBranchesPanel, {
        lang: 'en',
        isCreator: false,
        activeBranchId: WARRAICH_MINI_MAZDA_BRANCH_ID,
      })
    );
    expect(branchOwnerSettingHtml).toContain('Setting — Branch, Counter Profile');
    expect(branchOwnerSettingHtml).toContain('Warraich Mini Mazda Goods');
    expect(branchOwnerSettingHtml).toContain('Official Bilty Stationery &amp; Templates');
    expect(branchOwnerSettingHtml).toContain('Edit Counter &amp; Stationery');
    expect(branchOwnerSettingHtml).not.toContain('Samundri (Head Office)');
    expect(branchOwnerSettingHtml).not.toContain('Add New Branch');

    // Creator view DOES include Head Office and Add New Branch
    const creatorSettingHtml = renderToStaticMarkup(
      React.createElement(OwnerBranchesPanel, {
        lang: 'en',
        isCreator: true,
        activeBranchId: DEFAULT_HEAD_OFFICE_BRANCH.id,
      })
    );
    expect(creatorSettingHtml).toContain('Samundri (Head Office)');
    expect(creatorSettingHtml).toContain('Add New Branch');
  });
});
