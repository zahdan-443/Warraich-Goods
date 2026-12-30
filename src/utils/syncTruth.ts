import type { SyncStatusState } from '../types';

export type SyncTruthKind = 'guest' | 'offline' | 'syncing' | 'problem' | 'pending' | 'synced' | 'never';

/** A sync "problem" only exists when records are actually blocked or a named error is recorded.
 *  A bare status:'error' with blockedCount 0 and no error text must not paint every surface red. */
export function hasSyncProblem(state: SyncStatusState): boolean {
  if ((state.blockedCount || 0) > 0) return true;
  const named = (state.lastError || '').trim();
  const listed = (state.errorsList || []).some((e) => (e.message || '').trim().length > 0);
  return state.status === 'error' && (named.length > 0 || listed);
}

export function syncTruthKind(
  state: SyncStatusState,
  userEmail: string | null | undefined,
  online = true
): SyncTruthKind {
  if (!userEmail) return 'guest';
  if (state.status === 'offline' || !online) return 'offline';
  if (state.status === 'syncing') return 'syncing';
  if (hasSyncProblem(state)) return 'problem';
  if (state.pendingCount > 0) return 'pending';
  return state.lastSyncTime ? 'synced' : 'never';
}

/** The one timestamp format every surface (Owner panel, Munshi sidebar, Desk) must show. */
export function syncTruthTimestamp(state: SyncStatusState, lang: 'en' | 'ur' = 'en'): string | null {
  if (!state.lastSyncTime) return null;
  const d = new Date(state.lastSyncTime);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(lang === 'ur' ? 'ur-PK' : 'en-PK', {
    timeZone: 'Asia/Karachi',
    dateStyle: 'medium',
    timeStyle: 'short'
  });
}

/** One truthful sync label shared by menu, Munshi, Desk and notifications. */
export function syncTruthLabel(state: SyncStatusState, userEmail: string | null | undefined, lang: 'en' | 'ur' = 'en', online = true): string {
  const ur = lang === 'ur';
  const kind = syncTruthKind(state, userEmail, online);
  const last = syncTruthTimestamp(state, lang);
  switch (kind) {
    case 'guest':
      return ur ? 'مہمان موڈ — صرف اس ڈیوائس پر، سنک نہیں' : 'Guest — this device only, not synced';
    case 'offline':
      return ur ? `آف لائن — تبدیلیاں قطار میں${last ? ` · آخری سنک ${last}` : ''}` : `Offline — changes queued${last ? ` · last synced ${last}` : ' · never synced yet'}`;
    case 'syncing':
      return ur ? 'سنک ہو رہا ہے…' : 'Syncing…';
    case 'problem': {
      const named = (state.lastError || '').trim();
      // Keep the named error (which carries the exact failing Firestore
      // path) visible even when a blocked count exists.
      const detail = (state.blockedCount || 0) > 0
        ? (ur
            ? `${state.blockedCount} رکے ہوئے${named ? ` — ${named}` : ''}`
            : `${state.blockedCount} blocked${named ? ` — ${named}` : ''}`)
        : named;
      return ur
        ? `سنک مسئلہ — ${detail}${last ? ` · آخری سنک ${last}` : ''}`
        : `Sync problem — ${detail}${last ? ` · last synced ${last}` : ''}`;
    }
    case 'pending':
      return ur ? `${state.pendingCount} ریکارڈ سنک کے منتظر${last ? ` · آخری سنک ${last}` : ''}` : `${state.pendingCount} record(s) waiting to sync${last ? ` · last synced ${last}` : ''}`;
    case 'never':
      return ur ? 'سائن ان ہے — ابھی پہلا سنک نہیں ہوا' : 'Signed in — first sync not done yet';
    default:
      return ur ? `سنک مکمل · آخری سنک ${last}` : `Synced · last synced ${last}`;
  }
}

export function isStaleSignInNotification(n: { title?: string; message?: string }, userEmail: string | null | undefined): boolean {
  if (!userEmail) return false;
  const text = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  return text.includes('cloud sync pending') || text.includes('sign in with google to enable') || text.includes('sign-in required') || text.includes('please sign in with google to sync') || text.includes('please sign in with google to backup') || text.includes('سائن ان درکار');
}

/** Stale "connect Google (Hub/Workspace)" prompts: resolved once the Hub is connected.
 *  Success notices stay. */
export function isStaleGoogleConnectNotification(
  n: { title?: string; message?: string },
  opts: { hubConnected: boolean; userEmail?: string | null }
): boolean {
  if (!opts.hubConnected) return false;
  const text = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  if (text.includes('workspace connected') || text.includes('is connected for munshi') || text.includes('منسلک ہو گیا')) return false;
  return (
    text.includes('open munshi google hub and tap connect') ||
    text.includes('could not auto-connect google workspace') ||
    text.includes('connect google workspace first') ||
    text.includes('connect google workspace') ||
    text.includes('گوگل ہب میں جا کر') ||
    text.includes('گوگل ورک اسپیس کنیکٹ کریں')
  );
}
