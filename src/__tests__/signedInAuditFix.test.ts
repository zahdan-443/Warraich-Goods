import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  syncTruthLabel,
  syncTruthKind,
  syncTruthTimestamp,
  hasSyncProblem,
  isStaleGoogleConnectNotification
} from '../utils/syncTruth';
import {
  notificationKey,
  dedupeNotifications,
  upsertNotification,
  resolveStaleNotifications
} from '../utils/notificationDedupe';
import type { AppNotification } from '../types';

const read = (p: string) => readFileSync(p, 'utf8');
const base = {
  status: 'synced' as const,
  pendingCount: 0,
  blockedCount: 0,
  lastSyncTime: new Date(1760000000000).toISOString(),
  lastError: null,
  errorsList: []
};
const notif = (id: number, title: string, message: string): AppNotification => ({
  id, title, message, time: 'Just now', unread: true, type: 'system'
});

describe('signed-in audit fix 2026-12-30', () => {
  it('1. sync problem only when blocked>0 or a named error exists', () => {
    const bareError = { ...base, status: 'error' as const };
    expect(hasSyncProblem(bareError)).toBe(false);
    expect(syncTruthKind(bareError, 'a@b.c')).toBe('synced');
    expect(syncTruthLabel(bareError, 'a@b.c', 'en')).toContain('Synced');
    expect(syncTruthLabel(bareError, 'a@b.c', 'en')).not.toContain('Sync problem');

    const blocked = { ...base, status: 'error' as const, blockedCount: 3 };
    expect(hasSyncProblem(blocked)).toBe(true);
    expect(syncTruthKind(blocked, 'a@b.c')).toBe('problem');
    expect(syncTruthLabel(blocked, 'a@b.c', 'en')).toContain('3 blocked');

    const named = { ...base, status: 'error' as const, lastError: 'permission-denied' };
    expect(hasSyncProblem(named)).toBe(true);
    expect(syncTruthLabel(named, 'a@b.c', 'en')).toContain('permission-denied');

    expect(syncTruthKind({ ...base, pendingCount: 2 }, 'a@b.c')).toBe('pending');
    expect(syncTruthKind({ ...base, status: 'offline' as const }, 'a@b.c')).toBe('offline');
    expect(syncTruthKind(base, 'a@b.c', false)).toBe('offline');
    expect(syncTruthKind(base, null)).toBe('guest');
  });

  it('1. Owner panel, Munshi sidebar and Desk Briefings share one label/timestamp', () => {
    const badge = read('src/components/SyncStatusBadge.tsx');
    const munshi = read('src/components/munshi/MunshiView.tsx');
    const desk = read('src/components/munshi/DeskPanels.tsx');
    expect(badge).toContain('syncTruthKind');
    expect(badge).toContain('data-sync-kind={truthKind}');
    expect(badge).toContain('syncTruthTimestamp(syncState, lang)');
    expect(munshi).toContain('syncTruthLabel(appSyncState, userEmail, lang, isOnline)');
    expect(munshi).toContain('data-sync-truth');
    expect(munshi).toContain('syncTruthText={appSyncTruth}');
    expect(desk).toContain('data-sync-truth');
    expect(desk).toContain('Munshi records waiting');
    // Same timestamp string inside the label as the standalone formatter.
    const ts = syncTruthTimestamp(base, 'en');
    expect(ts).toBeTruthy();
    expect(syncTruthLabel(base, 'a@b.c', 'en')).toContain(ts as string);
  });

  it('2. Vehicle Account never prefills a sample registration/type', () => {
    const src = read('src/components/views/VehicleAccountView.tsx');
    expect(src).not.toContain("vehicles[0]?.reg || 'LHR-7860'");
    expect(src).toContain("useState<string>(() => vehicles[0]?.reg || '')");
    expect(src).toContain('sample not saved');
    expect(src).toContain('Please enter the real vehicle registration number first.');
    expect(src).not.toContain("label: lang === 'ur' ? 'کرایہ 1");
    expect(src).toContain("{ id: 'income_1', label: '', amount: 0 }");
  });

  it('3. weather drops Live claims when unavailable and reconciles ground visibility', () => {
    const home = read('src/components/HomeWeatherFuelCard.tsx');
    const map = read('src/components/views/MapView.tsx');
    expect(home).toContain('Last updated: never');
    expect(home).toContain('Ground visibility unavailable');
    expect(home).toContain('Ground visibility not checked');
    expect(home).toContain('Ground visibility only:');
    expect(home).not.toContain('Automated ground visibility & news monitor active');
    expect(home).not.toContain('Live weather & alerts active');
    expect(map).toContain('Weather Unavailable');
    expect(map).toContain('no guessed values shown. Last updated:');
    expect(map).toContain('allDisplayCities.some(c => weatherMap[c.id])');
  });

  it('4+8. single Back, FAB safe-area padding and Ledger lift', () => {
    const app = read('src/App.tsx');
    expect(app).not.toContain('showFloatingBack');
    expect(app).not.toContain('FLOATING UPPER-START');
    expect(app).toContain('pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]');
    expect(app).toContain("lifted={activeTab === 'ledger'}");
    const drawer = read('src/components/munshi/MunshiFloatingDrawer.tsx');
    expect(drawer).toContain('lifted');
    expect(drawer).toContain('env(safe-area-inset-bottom,0px)+5.75rem');
    const bilty = read('src/components/views/BiltyView.tsx');
    expect(bilty).toContain('Single Back lives in the sticky ViewHeader');
    expect(bilty).not.toContain('Minimal Slim Back Row');
    const munshi = read('src/components/munshi/MunshiView.tsx');
    expect(munshi).toContain('pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]');
    expect(munshi).toContain("leading-[1.9] py-1");
  });

  it('5. notifications dedupe by event and stale Google-connect auto-resolves', () => {
    const a = notif(1, 'Cloud Sync Complete', 'Done (2 records)');
    const b = notif(2, 'Cloud Sync Complete', 'Done (2 records)');
    const c = notif(3, 'Cloud Sync Complete', 'Done (5 records)');
    expect(notificationKey(a)).toBe(notificationKey(b));
    expect(notificationKey(a)).not.toBe(notificationKey(c));
    expect(dedupeNotifications([a, b, c])).toHaveLength(2);
    expect(upsertNotification([a, c], b).map((n) => n.id)).toEqual([2, 3]);

    const stale = notif(4, 'Munshi Workspace', 'Could not auto-connect Google Workspace. Open Munshi Google Hub and tap Connect once.');
    const success = notif(5, 'Munshi Workspace Connected', 'Google Workspace is connected for Munshi AI automatically.');
    expect(isStaleGoogleConnectNotification(stale, { hubConnected: true })).toBe(true);
    expect(isStaleGoogleConnectNotification(stale, { hubConnected: false })).toBe(false);
    expect(isStaleGoogleConnectNotification(success, { hubConnected: true })).toBe(false);
    const signIn = notif(6, 'Sign-in Required', 'Please sign in with Google to sync and backup your data across devices.');
    const resolved = resolveStaleNotifications([stale, success, signIn, a, b], {
      userEmail: 'a@b.c',
      hubConnected: true
    });
    expect(resolved.map((n) => n.id)).toEqual([5, 1]);
    const app = read('src/App.tsx');
    expect(app).toContain('upsertNotification(prev, newNotif, 30)');
    expect(app).toContain('MUNSHI_WORKSPACE_CHANGED_EVENT, clean');
  });

  it('6. paused Jobs hide Next run and badge says paused, not Runs alone', () => {
    const jobs = read('src/components/munshi/FoundationPanels.tsx');
    expect(jobs).toContain('Paused — will not run');
    expect(jobs).toContain('Paused — no next run');
    expect(jobs).toContain('job.enabled ? <> · {isUr ?');
    expect(jobs).toContain("'Next run'");
  });

  it('7. Route Map labels compact at low zoom/small screens; station cards LTR in English', () => {
    const map = read('src/components/views/MapView.tsx');
    expect(map).toContain('showCityLabel');
    expect(map).toContain("window.innerWidth < 640");
    expect(map).toContain("map.on('zoomend'");
    expect(map).toContain("dir={isUrdu ? 'rtl' : 'ltr'}");
    expect(map).toContain('fittedRouteKeyRef');
  });

  it('9. run-together button labels: Latin sans stack and spaced buttons', () => {
    const css = read('src/index.css');
    expect(css).toContain('--font-sans: "Plus Jakarta Sans", "IBM Plex Sans", ui-sans-serif');
    expect(css).toContain('word-spacing: normal');
    const vehicle = read('src/components/views/VehicleAccountView.tsx');
    expect(vehicle).toContain("'Add Freight Income'");
    expect(vehicle).toContain("'Add Custom Expense'");
    expect(read('src/components/views/MapView.tsx')).toContain("'Report Hazard'");
  });

  it('10+11. Ledger filter wraps; Urdu pill min-h 44 with line-height', () => {
    const ledger = read('src/components/views/LedgerView.tsx');
    expect(ledger).toContain('flex flex-wrap items-center justify-between gap-2 mb-3.5');
    expect(ledger).not.toContain('overflow-x-auto no-scrollbar pb-1');
    const header = read('src/components/ViewHeader.tsx');
    expect(header).toContain('min-h-[44px] min-w-[64px]');
    expect(header).toContain('leading-[1.9]');
    expect(read('src/components/Header.tsx')).toContain('min-h-[44px] min-w-[76px]');
  });
});
