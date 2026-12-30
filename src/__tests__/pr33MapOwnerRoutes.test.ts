import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
describe('PR33', () => {
  it('reconcile trusts auth uid, never caller-supplied targetUid', () => {
    const s = readFileSync('src/utils/storageSync.ts', 'utf8');
    expect(s).toContain('const uid = user?.uid;');
    expect(s).not.toContain('const uid = targetUid || user?.uid;');
  });
  it('explicit routesDocs rules match with simple uid check', () => {
    const r = readFileSync('firestore.rules', 'utf8');
    expect(r).toContain('match /routesDocs/{docId}');
    expect(r).toContain('match /collections/{docId}');
    const explicit = r.indexOf('match /routesDocs/{docId}');
    const wildcard = r.indexOf('match /{subcollection=**}', r.indexOf('match /users/{userId}'));
    expect(explicit).toBeGreaterThan(-1);
    expect(explicit).toBeLessThan(wildcard);
  });
  it('map fits route, legend clear of attribution, Adda sync line', () => {
    const map = readFileSync('src/components/views/MapView.tsx', 'utf8');
    expect(map).toContain('minZoom: 5');
    expect(map).toContain('zoomSnap: 0.25');
    expect(map).toContain('h-[300px]');
    expect(map).toContain('absolute top-3');
    const adda = readFileSync('src/components/views/AddaPanelView.tsx', 'utf8');
    expect(adda).toContain('data-owner-sync');
    expect(adda).toContain('<SyncTruthLine lang={lang} userEmail={userEmail} />');
  });
});
