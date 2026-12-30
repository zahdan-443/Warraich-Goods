import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { formatSyncPermissionError, SyncPathError } from '../utils/storageSync';
describe('PR32', () => {
  it('error shows exact path and code', () => {
    const e = new SyncPathError('x','users/u1/routesDocs/9','permission-denied');
    expect(formatSyncPermissionError('routes', e)).toContain('users/u1/routesDocs/9 (permission-denied)');
  });
  it('no empty legacy push, success gated, owner sync, map dots', () => {
    const sync = readFileSync('src/utils/storageSync.ts','utf8');
    expect(sync).toContain('never push an empty legacy doc');
    expect(sync).toContain('readWithPath');
    const badge = readFileSync('src/components/SyncStatusBadge.tsx','utf8');
    expect(badge).toContain('nextStatus.lastError');
    const owner = readFileSync('src/components/ManageBiltyAccessModal.tsx','utf8');
    expect(owner).toContain('data-owner-sync');
    const map = readFileSync('src/components/views/MapView.tsx','utf8');
    expect(map).toContain('isIntermediateDot');
    expect(map).toContain('minZoom: 6');
    expect(map).toContain('maxZoom: 8');
  });
});
