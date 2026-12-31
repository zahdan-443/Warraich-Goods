import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const mockState = vi.hoisted(() => ({
  currentUser: null as { uid: string; email: string; emailVerified?: boolean } | null,
  docsByPath: new Map<string, Record<string, unknown>>(),
  writes: [] as Array<{ path: string; data: Record<string, unknown> }>,
  deniedPaths: new Set<string>()
}));

function deniedError() {
  const err = new Error('Missing or insufficient permissions') as Error & { code?: string };
  err.code = 'permission-denied';
  return err;
}

vi.mock('../utils/firebase', () => ({
  get auth() {
    return { currentUser: mockState.currentUser };
  },
  db: { __mockDb: true },
  deleteFirebaseUserAccount: async () => {}
}));

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({
    __type: 'docRef',
    path: segments.join('/'),
    id: segments[segments.length - 1]
  }),
  collection: (_db: unknown, ...segments: string[]) => ({
    __type: 'collRef',
    path: segments.join('/')
  }),
  query: (collRef: { path: string }) => collRef,
  where: () => ({}),
  limit: () => ({}),
  collectionGroup: (_db: unknown, name: string) => ({ __type: 'collGroup', name }),
  getDoc: async (ref: { path: string }) => {
    const data = mockState.docsByPath.get(ref.path);
    return { exists: () => Boolean(data), data: () => (data ? { ...data } : undefined) };
  },
  getDocs: async () => ({ docs: [], empty: true, size: 0, forEach: () => {} }),
  setDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
    if (mockState.deniedPaths.has(ref.path)) throw deniedError();
    mockState.writes.push({ path: ref.path, data: { ...data } });
    mockState.docsByPath.set(ref.path, { ...data });
  },
  deleteDoc: async (ref: { path: string }) => {
    if (mockState.deniedPaths.has(ref.path)) throw deniedError();
  },
  writeBatch: () => {
    const ops: Array<{ path: string; run: () => void }> = [];
    return {
      set: (ref: { path: string }, data: Record<string, unknown>) => {
        ops.push({
          path: ref.path,
          run: () => {
            mockState.writes.push({ path: ref.path, data: { ...data } });
            mockState.docsByPath.set(ref.path, { ...data });
          }
        });
      },
      delete: (ref: { path: string }) => {
        ops.push({ path: ref.path, run: () => {} });
      },
      commit: async () => {
        // Like Firestore: one denied document denies the whole batch and
        // the error names no document.
        if (ops.some((op) => mockState.deniedPaths.has(op.path))) throw deniedError();
        for (const op of ops) op.run();
      }
    };
  },
  onSnapshot: () => () => {},
  serverTimestamp: () => Date.now()
}));

import {
  enqueueOfflineAction,
  getQuarantinedOfflineActions,
  getStoredOfflineQueue,
  getSyncStatus,
  processOfflineQueue,
  saveStoredOfflineQueue
} from '../utils/storageSync';
import { importGuestDataIntoScope, inspectGuestScopeData } from '../utils/storageCore';
import {
  classifyQueuedAction,
  guestActionMayMoveOnImport,
  isSeededDemoItem,
  stampOfflineAction,
  stripSeededDemoItems,
  SEEDED_DEMO_FUEL,
  SEEDED_DEMO_ROUTES
} from '../utils/syncQueueScope';
import {
  PAKISTAN_BOUNDS,
  pakistanRouteFitBounds,
  selectRouteLabelCityIds
} from '../utils/mapRoutes';
import { syncTruthLabel } from '../utils/syncTruth';
import type { OfflineAction } from '../types';

const read = (p: string) => readFileSync(p, 'utf8');
const UID = 'uid_owner_1';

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
    }
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
    writable: true
  });
}

function signIn(uid = UID) {
  mockState.currentUser = { uid, email: 'warraichgoods43@gmail.com', emailVerified: true };
  localStorage.setItem('ah-gmail-user', 'warraichgoods43@gmail.com');
  localStorage.setItem('ah-gmail-user-uid', uid);
}

describe('remaining fix 2026-12-30: sync scope, quarantine, seeded demo', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    localStorage.clear();
    mockState.currentUser = null;
    mockState.docsByPath.clear();
    mockState.writes = [];
    mockState.deniedPaths.clear();
  });

  it('classifies stamped, guest, foreign and legacy blocked collection actions', () => {
    expect(classifyQueuedAction({ type: 'routes', status: 'blocked', scopeUid: UID }, UID)).toBe('execute');
    expect(classifyQueuedAction({ type: 'routes', status: 'blocked', scopeUid: 'guest' }, UID)).toBe('quarantine');
    expect(classifyQueuedAction({ type: 'trips', status: 'pending', scopeUid: 'someone_else' }, UID)).toBe('quarantine');
    // The stuck poison pill: unstamped legacy blocked whole-collection action.
    expect(classifyQueuedAction({ type: 'routes', status: 'blocked' }, UID)).toBe('quarantine');
    expect(classifyQueuedAction({ type: 'trip', status: 'pending' }, UID)).toBe('execute');
    expect(guestActionMayMoveOnImport({ type: 'trip', status: 'pending' })).toBe(true);
    expect(guestActionMayMoveOnImport({ type: 'routes', status: 'pending' })).toBe(false);
    expect(guestActionMayMoveOnImport({ type: 'trip', status: 'blocked' })).toBe(false);
    const stamped = stampOfflineAction(
      { id: 1, type: 'trip', data: {}, timestamp: 't' } as OfflineAction,
      null
    );
    expect(stamped.scopeUid).toBe('guest');
  });

  it('seeded demo routes/fuel are exact-tuple only; edited copies are real data', () => {
    for (const preset of SEEDED_DEMO_ROUTES) expect(isSeededDemoItem('routes', preset)).toBe(true);
    for (const preset of SEEDED_DEMO_FUEL) expect(isSeededDemoItem('fuel', preset)).toBe(true);
    const edited = { ...SEEDED_DEMO_ROUTES[0], toll: 9999 };
    expect(isSeededDemoItem('routes', edited)).toBe(false);
    expect(stripSeededDemoItems('routes', [...SEEDED_DEMO_ROUTES, edited])).toEqual([edited]);
    expect(stripSeededDemoItems('trips', [{ id: 1 }])).toEqual([{ id: 1 }]);
  });

  it('enqueue stamps the uid and never queues seeded demo payloads', () => {
    signIn();
    enqueueOfflineAction('routes', SEEDED_DEMO_ROUTES);
    expect(getStoredOfflineQueue()).toEqual([]);
    enqueueOfflineAction('fuel', SEEDED_DEMO_FUEL);
    expect(getStoredOfflineQueue()).toEqual([]);
    enqueueOfflineAction('routes', [...SEEDED_DEMO_ROUTES, { id: 99, from: 'Samundri', to: 'Gojra', dist: 40, toll: 0 }]);
    const queue = getStoredOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].scopeUid).toBe(UID);
    expect(queue[0].data).toEqual([{ id: 99, from: 'Samundri', to: 'Gojra', dist: 40, toll: 0 }]);
  });

  it('guest enqueue stamps guest scope', () => {
    enqueueOfflineAction('trip', { id: 7 });
    const queue = getStoredOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].scopeUid).toBe('guest');
  });

  it('signed-in scope never adopts guest or legacy queues; guest adopts legacy stamped', () => {
    localStorage.setItem(
      'wg_v2_guest_offline-queue',
      JSON.stringify([{ id: 'g1', type: 'routes', data: SEEDED_DEMO_ROUTES, timestamp: 't', status: 'blocked' }])
    );
    localStorage.setItem(
      'ah-offline-queue',
      JSON.stringify([{ id: 'l1', type: 'routes', data: SEEDED_DEMO_ROUTES, timestamp: 't', status: 'blocked' }])
    );
    signIn();
    expect(getStoredOfflineQueue()).toEqual([]);
    // Guest queue is left in place for the explicit import prompt; the
    // unscoped legacy queue is quarantined, not adopted or deleted.
    expect(localStorage.getItem('wg_v2_guest_offline-queue')).not.toBeNull();
    expect(localStorage.getItem('ah-offline-queue')).toBeNull();
    expect(getQuarantinedOfflineActions(UID).map((a) => a.id)).toEqual(['l1']);

    mockState.currentUser = null;
    localStorage.removeItem('ah-gmail-user');
    localStorage.removeItem('ah-gmail-user-uid');
    localStorage.removeItem('wg_v2_guest_offline-queue');
    localStorage.setItem(
      'ah-offline-queue',
      JSON.stringify([{ id: 'l2', type: 'trip', data: { id: 2 }, timestamp: 't', status: 'pending' }])
    );
    const guestQueue = getStoredOfflineQueue();
    expect(guestQueue).toHaveLength(1);
    expect(guestQueue[0].scopeUid).toBe('guest');
  });

  it('process quarantines guest/foreign/legacy-blocked actions and clears the stuck error', async () => {
    signIn();
    localStorage.setItem('ah-last-sync-error', 'Permission denied syncing routes');
    saveStoredOfflineQueue([
      { id: 'guest-blocked', type: 'routes', data: SEEDED_DEMO_ROUTES, timestamp: 't', status: 'blocked', scopeUid: 'guest', lastError: 'Permission denied syncing routes' },
      { id: 'foreign', type: 'trips', data: [{ id: 1 }], timestamp: 't', status: 'pending', scopeUid: 'other_uid' },
      { id: 'legacy-blocked', type: 'routes', data: SEEDED_DEMO_ROUTES, timestamp: 't', status: 'blocked', lastError: 'Permission denied syncing routes' },
      { id: 'own', type: 'trip', data: { id: 501, name: 'Samundri -> Faisalabad' }, timestamp: 't', status: 'pending', scopeUid: UID }
    ] as OfflineAction[]);

    // Quarantinable items do not count as blocked even before processing.
    expect(getSyncStatus().blockedCount).toBe(0);

    const res = await processOfflineQueue();
    expect(res.blocked).toBe(0);
    expect(res.processed).toBe(1);
    expect(res.remaining).toBe(0);
    expect(getStoredOfflineQueue()).toEqual([]);
    expect(localStorage.getItem('ah-last-sync-error')).toBeNull();
    expect(getQuarantinedOfflineActions(UID).map((a) => a.id).sort()).toEqual([
      'foreign',
      'guest-blocked',
      'legacy-blocked'
    ]);
    // No seeded demo route was written to the cloud.
    expect(mockState.writes.some((w) => w.path.includes('routesDocs'))).toBe(false);
    expect(mockState.writes.some((w) => w.path === `users/${UID}/tripsDocs/501`)).toBe(true);
  });

  it('permission denial reports the exact failing Firestore path', async () => {
    signIn();
    const deniedPath = `users/${UID}/routesDocs/99`;
    mockState.deniedPaths.add(deniedPath);
    saveStoredOfflineQueue([
      {
        id: 'own-routes',
        type: 'routes',
        data: [{ id: 99, from: 'Samundri', to: 'Gojra', dist: 40, toll: 0 }],
        timestamp: 't',
        status: 'pending',
        scopeUid: UID
      }
    ] as OfflineAction[]);

    const res = await processOfflineQueue();
    expect(res.blocked).toBe(1);
    expect(res.errors[0]).toContain(deniedPath);
    const queue = getStoredOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].status).toBe('blocked');
    expect(queue[0].scopeUid).toBe(UID);
    expect(queue[0].lastError).toContain(`Permission denied syncing routes at ${deniedPath}`);
    expect(localStorage.getItem('ah-last-sync-error')).toContain(deniedPath);

    const label = syncTruthLabel(getSyncStatus(), 'warraichgoods43@gmail.com', 'en', true);
    expect(label).toContain('1 blocked');
    expect(label).toContain(deniedPath);
  });

  it('guest import merges records, excludes seeded demo, quarantines blocked/collection queue', () => {
    localStorage.setItem('wg_v2_guest_trips', JSON.stringify([{ id: 777, name: 'Guest Trip' }]));
    localStorage.setItem('wg_v2_guest_routes', JSON.stringify(SEEDED_DEMO_ROUTES));
    localStorage.setItem('wg_v2_guest_fuel', JSON.stringify(SEEDED_DEMO_FUEL));
    localStorage.setItem(
      'wg_v2_guest_offline-queue',
      JSON.stringify([
        { id: 'g-blocked', type: 'routes', data: SEEDED_DEMO_ROUTES, timestamp: 't', status: 'blocked', scopeUid: 'guest' },
        { id: 'g-collection', type: 'routes', data: [{ id: 5 }], timestamp: 't', status: 'pending', scopeUid: 'guest' },
        { id: 'g-trip', type: 'trip', data: { id: 777 }, timestamp: 't', status: 'pending', scopeUid: 'guest' }
      ])
    );

    const summary = inspectGuestScopeData();
    expect(summary.counts.routes).toBe(0);
    expect(summary.counts.fuel).toBe(0);
    expect(summary.counts.trips).toBe(1);

    const out = importGuestDataIntoScope(UID, 'merge');
    expect(out.mergedCount).toBe(1);
    expect(localStorage.getItem('wg_v2_guest_offline-queue')).toBeNull();
    const targetQueue = JSON.parse(localStorage.getItem(`wg_v2_${UID}_offline-queue`) || '[]');
    expect(targetQueue).toHaveLength(1);
    expect(targetQueue[0].id).toBe('g-trip');
    expect(targetQueue[0].scopeUid).toBe(UID);
    const quarantined = JSON.parse(
      localStorage.getItem(`wg_v3_quarantined_offline_actions_${UID}`) || '[]'
    );
    expect(quarantined.map((a: { id: string }) => a.id).sort()).toEqual(['g-blocked', 'g-collection']);
    // Seeded presets did not import into the account scope.
    expect(localStorage.getItem(`wg_v2_${UID}_routes`)).toBeNull();
  });

  it('seeded-only guest scope is not guest data', () => {
    localStorage.setItem('wg_v2_guest_routes', JSON.stringify(SEEDED_DEMO_ROUTES));
    localStorage.setItem('wg_v2_guest_fuel', JSON.stringify(SEEDED_DEMO_FUEL));
    expect(inspectGuestScopeData().hasGuestData).toBe(false);
  });
});

describe('remaining fix 2026-12-30: route map framing and labels', () => {
  const samundri = { id: 'samundri', lat: 31.07, lng: 72.95 };
  const faisalabad = { id: 'faisalabad', lat: 31.42, lng: 73.08 };
  const lahore = { id: 'lahore', lat: 31.55, lng: 74.34 };
  const karachi = { id: 'karachi', lat: 24.86, lng: 67.0 };

  it('fit bounds stay inside Pakistan and ignore stray GPS points', () => {
    const bounds = pakistanRouteFitBounds([samundri, karachi, { lat: 51.5, lng: -0.12 }]);
    expect(bounds[0][0]).toBeGreaterThanOrEqual(PAKISTAN_BOUNDS[0][0]);
    expect(bounds[0][1]).toBeGreaterThanOrEqual(PAKISTAN_BOUNDS[0][1]);
    expect(bounds[1][0]).toBeLessThanOrEqual(PAKISTAN_BOUNDS[1][0]);
    expect(bounds[1][1]).toBeLessThanOrEqual(PAKISTAN_BOUNDS[1][1]);
    expect(bounds[0][0]).toBeCloseTo(karachi.lat);
    expect(bounds[1][1]).toBeCloseTo(samundri.lng);
    expect(pakistanRouteFitBounds([{ lat: 0, lng: 0 }])).toEqual(PAKISTAN_BOUNDS);
    // Short hop gets a minimum span instead of street-level zoom.
    const short = pakistanRouteFitBounds([samundri, faisalabad]);
    expect(short[1][0] - short[0][0]).toBeGreaterThanOrEqual(0.449);
    expect(short[1][1] - short[0][1]).toBeGreaterThanOrEqual(0.449);
  });

  it('origin/destination always labelled; intermediates hidden at low zoom/small screens and on collision', () => {
    const route = [samundri, faisalabad, lahore, karachi];
    expect([...selectRouteLabelCityIds(route, 6, false)].sort()).toEqual(['karachi', 'samundri']);
    expect([...selectRouteLabelCityIds(route, 8, true)].sort()).toEqual(['karachi', 'samundri']);
    const zoomed = selectRouteLabelCityIds(route, 9, true);
    expect(zoomed.has('samundri')).toBe(true);
    expect(zoomed.has('karachi')).toBe(true);
    expect(zoomed.has('lahore')).toBe(true);
    // Faisalabad sits within one label width of Samundri at zoom 9: hidden.
    expect(zoomed.has('faisalabad')).toBe(false);
  });

  it('MapView frames Pakistan, fits route bounds only, and uses the label selector', () => {
    const map = read('src/components/views/MapView.tsx');
    expect(map).toContain('maxBounds: L.latLngBounds(PAKISTAN_BOUNDS)');
    expect(map).toContain('pakistanRouteFitBounds(routeCities)');
    expect(map).toContain('selectRouteLabelCityIds(routeCities, mapZoom, smallScreen)');
    expect(map).not.toContain('bounds.extend([userLocation.lat, userLocation.lng])');
    expect(map).not.toContain('bounds.extend([navCurrentPos.lat, navCurrentPos.lng])');
    expect(map).toContain('zIndexOffset: isOrigin || isDest ? 900 : 500');
  });
});

describe('remaining fix 2026-12-30: sync truth surfaces and truncation', () => {
  it('Owner Panel and main sidebar use the shared SyncTruthLine, no hardcoded claim', () => {
    const modal = read('src/components/ManageBiltyAccessModal.tsx');
    expect(modal).not.toContain('Secure Cloud Synchronized');
    expect(modal).toContain('<SyncTruthLine');
    const header = read('src/components/Header.tsx');
    expect(header).toContain('Main sidebar sync line');
    expect(header).toContain('<SyncTruthLine lang={lang} userEmail={userEmail} />');
    const badge = read('src/components/SyncStatusBadge.tsx');
    expect(badge).toContain('export const SyncTruthLine');
    expect(badge).toContain('syncTruthLabel(syncState, userEmail, lang, isOnline)');
  });

  it('Munshi Desk label wraps and uses clean minimal Gemini composer', () => {
    const munshi = read('src/components/munshi/MunshiView.tsx');
    expect(munshi).toContain('`Desk · ${orders.length} orders`');
    expect(munshi).not.toContain('ord`');
    expect(munshi).toContain('break-words leading-snug text-start');
    expect(munshi).toContain('data-testid="munshi-attach-btn"');
    expect(munshi).toContain('data-testid="munshi-mic-btn"');
    expect(munshi).toContain('data-testid="munshi-send-btn"');
  });

  it('hazard labels wrap instead of truncating', () => {
    const modal = read('src/components/views/HazardReportingModal.tsx');
    expect(modal).toContain('break-words leading-snug');
    expect(modal).not.toContain('${meta.badgeText} truncate');
    const banner = read('src/components/views/RouteHazardAdvisoryBanner.tsx');
    expect(banner).toContain('flex flex-wrap items-center justify-between');
    expect(banner).not.toContain('dark:text-white truncate');
  });
});
