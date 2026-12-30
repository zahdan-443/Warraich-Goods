import type { SyncStatusState } from '../types';

/** One truthful sync label shared by menu, Munshi, Desk and notifications. */
export function syncTruthLabel(state: SyncStatusState, userEmail: string | null | undefined, lang: 'en' | 'ur' = 'en'): string {
  const ur = lang === 'ur';
  if (!userEmail) return ur ? 'مہمان موڈ — صرف اس ڈیوائس پر، سنک نہیں' : 'Guest — this device only, not synced';
  const last = state.lastSyncTime
    ? new Date(state.lastSyncTime).toLocaleString(ur ? 'ur-PK' : 'en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })
    : null;
  if (state.status === 'offline') return ur ? `آف لائن — تبدیلیاں قطار میں${last ? ` · آخری سنک ${last}` : ''}` : `Offline — changes queued${last ? ` · last synced ${last}` : ' · never synced yet'}`;
  if (state.status === 'syncing') return ur ? 'سنک ہو رہا ہے…' : 'Syncing…';
  if ((state.blockedCount || 0) > 0 || state.status === 'error') return ur ? `سنک مسئلہ — ${state.blockedCount || 0} رکے ہوئے${last ? ` · آخری سنک ${last}` : ''}` : `Sync problem — ${state.blockedCount || 0} blocked${last ? ` · last synced ${last}` : ''}`;
  if (state.pendingCount > 0) return ur ? `${state.pendingCount} ریکارڈ سنک کے منتظر${last ? ` · آخری سنک ${last}` : ''}` : `${state.pendingCount} record(s) waiting to sync${last ? ` · last synced ${last}` : ''}`;
  return last ? (ur ? `سنک مکمل · آخری سنک ${last}` : `Synced · last synced ${last}`) : (ur ? 'سائن ان ہے — ابھی پہلا سنک نہیں ہوا' : 'Signed in — first sync not done yet');
}

export function isStaleSignInNotification(n: { title?: string; message?: string }, userEmail: string | null | undefined): boolean {
  if (!userEmail) return false;
  const text = `${n.title || ''} ${n.message || ''}`.toLowerCase();
  return text.includes('cloud sync pending') || text.includes('sign in with google to enable') || text.includes('sign-in required') || text.includes('please sign in with google to sync');
}
