import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { syncTruthLabel, isStaleSignInNotification } from '../utils/syncTruth';
import { getRouteComparisonOptions } from '../utils/routeComparison';

const read = (p: string) => readFileSync(p, 'utf8');

describe('UX Critical/High fixes 2026-12-30', () => {
  it('sync truth is single and honest', () => {
    const base = { status: 'synced' as const, pendingCount: 0, blockedCount: 0, lastSyncTime: new Date(1760000000000).toISOString(), lastError: null, errorsList: [] };
    expect(syncTruthLabel(base, null, 'en')).toContain('Guest');
    expect(syncTruthLabel(base, 'a@b.c', 'en')).toContain('Synced');
    expect(syncTruthLabel({ ...base, pendingCount: 2 }, 'a@b.c', 'en')).toContain('2');
    expect(isStaleSignInNotification({ title: 'Cloud Sync Pending', message: 'Sign in with Google to enable sync' }, 'a@b.c')).toBe(true);
    expect(isStaleSignInNotification({ title: 'Cloud Sync Pending', message: 'Sign in' }, null)).toBe(false);
  });
  it('no fabricated weather fallbacks remain', () => {
    expect(read('src/components/views/MapView.tsx')).not.toContain("safetyLevel: 'safe' as const,\n            safetyLabelEn: 'Clear & Fair'");
    expect(read('src/components/HomeWeatherFuelCard.tsx')).not.toContain('visibilityKm: 8.5');
    expect(read('src/components/views/RouteWeatherAdvisoryBanner.tsx')).toContain('hasFullRouteCoverage');
  });
  it('English serif stack is Latin, Urdu font only RTL', () => {
    const css = read('src/index.css');
    expect(css).toContain('--font-serif: "Libre Baskerville"');
    expect(css).toContain('body.urdu');
  });
  it('Samundri-Lahore comparison uses 145km toll corridor', async () => {
    const res = await getRouteComparisonOptions({ origin: 'Samundri', dest: 'Lahore', fuelPrice: 340, mileage: 7 });
    expect(res.routes.some((o) => o.distanceKm === 145)).toBe(true);
  });
  it('guest/sample/confirm labels present', () => {
    expect(read('src/App.tsx')).toContain('only on this device');
    expect(read('src/components/views/VehicleAccountView.tsx')).toContain('sample not saved');
    expect(read('src/components/views/VehiclesView.tsx')).toContain('cannot be undone');
  });
});
