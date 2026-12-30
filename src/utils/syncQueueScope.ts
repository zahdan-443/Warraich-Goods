/**
 * Scope-stamping, quarantine and seeded-demo guards for the offline sync queue.
 *
 * Root cause of "Permission denied syncing routes" (2026-12-30): queued actions
 * carried no owner scope. A guest-era / foreign / legacy whole-collection action
 * (e.g. `routes` containing the seeded demo presets) could be adopted into a
 * signed-in scope by the legacy-queue fallback or the guest-import queue move,
 * then replayed forever as a `blocked` item against Firestore rules, while every
 * surface still painted its own sync story.
 *
 * Rules enforced here:
 * - Every newly queued action is stamped with the uid that created it
 *   (`'guest'` when signed out).
 * - A signed-in session only executes actions stamped with its own uid.
 *   Guest/foreign actions, and unstamped legacy *blocked collection* actions,
 *   are quarantined (preserved locally for inspection, never executed, never
 *   counted as pending/blocked) instead of adopted.
 * - Explicit guest-import consent may re-stamp guest actions to the importing
 *   uid, except blocked or whole-collection actions: the merged records
 *   themselves sync through reconciliation, so replaying a stale
 *   whole-collection snapshot could tombstone account records.
 * - Seeded demo routes/fuel (INITIAL_ROUTES / INITIAL_FUEL presets shown to a
 *   fresh guest) are never synced to the cloud.
 */

import type { OfflineAction } from '../types';

export const GUEST_SCOPE_UID = 'guest';

/** Whole-collection action types whose payload is a full collection snapshot. */
export const COLLECTION_ACTION_TYPES: ReadonlySet<string> = new Set([
  'trips',
  'vehicles',
  'drivers',
  'fuel',
  'routes',
  'bilties'
]);

export function isCollectionActionType(type: string | undefined | null): boolean {
  return Boolean(type && COLLECTION_ACTION_TYPES.has(type));
}

/** Stamp an action with the uid (or 'guest') that created it. */
export function stampOfflineAction<T extends OfflineAction>(
  action: T,
  uid: string | null | undefined
): T {
  return { ...action, scopeUid: uid && uid.trim() ? uid.trim() : GUEST_SCOPE_UID };
}

export type QueueActionDisposition = 'execute' | 'quarantine';

/**
 * Decide whether `currentUid`'s session may execute a queued action.
 * - Stamped with the current uid: execute.
 * - Stamped guest/foreign: quarantine (never adopt into another account).
 * - Unstamped legacy action: a blocked whole-collection snapshot is exactly
 *   the stuck poison pill, so quarantine it; other unstamped actions are
 *   assumed to be this device's pre-stamp queue and may execute (the caller
 *   re-stamps them with the current uid).
 */
export function classifyQueuedAction(
  action: Pick<OfflineAction, 'type' | 'status' | 'scopeUid'>,
  currentUid: string | null | undefined
): QueueActionDisposition {
  const stamp = typeof action.scopeUid === 'string' ? action.scopeUid.trim() : '';
  if (stamp) {
    return currentUid && stamp === currentUid ? 'execute' : 'quarantine';
  }
  if (action.status === 'blocked' && isCollectionActionType(action.type)) {
    return 'quarantine';
  }
  return 'execute';
}

/**
 * Explicit guest-import consent: which guest queue actions may be re-stamped
 * to the importing uid. Blocked and whole-collection actions never move;
 * their records already merged locally and sync via reconciliation.
 */
export function guestActionMayMoveOnImport(
  action: Pick<OfflineAction, 'type' | 'status'>
): boolean {
  if (action.status === 'blocked') return false;
  if (isCollectionActionType(action.type)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Seeded demo presets (must mirror INITIAL_ROUTES / INITIAL_FUEL in
// storageSync.ts). Exact-tuple match only: a user-edited copy differs and is
// treated as real data.
// ---------------------------------------------------------------------------

export const SEEDED_DEMO_ROUTES: ReadonlyArray<Record<string, unknown>> = [
  { id: 1, from: 'Lahore', to: 'Karachi Port', dist: 1250, toll: 4800 },
  { id: 2, from: 'Faisalabad', to: 'Rawalpindi', dist: 285, toll: 950 },
  { id: 3, from: 'Multan', to: 'Lahore', dist: 340, toll: 1100 },
  { id: 4, from: 'Sialkot', to: 'Islamabad Dryport', dist: 230, toll: 750 }
];

export const SEEDED_DEMO_FUEL: ReadonlyArray<Record<string, unknown>> = [
  { id: 1, date: '09 Sep 2026', diesel: 290.0, petrol: 280.0, cng: 220.0 },
  { id: 2, date: '01 Sep 2026', diesel: 288.5, petrol: 279.0, cng: 220.0 },
  { id: 3, date: '15 Aug 2026', diesel: 285.0, petrol: 275.0, cng: 215.0 }
];

function matchesSeededTuple(
  item: Record<string, unknown>,
  seeded: ReadonlyArray<Record<string, unknown>>
): boolean {
  return seeded.some((preset) =>
    Object.entries(preset).every(([key, value]) => item[key] === value)
  );
}

/** True when a routes/fuel item is an untouched seeded demo preset. */
export function isSeededDemoItem(
  collName: string,
  item: unknown
): boolean {
  if (!item || typeof item !== 'object') return false;
  const record = item as Record<string, unknown>;
  if (collName === 'routes') return matchesSeededTuple(record, SEEDED_DEMO_ROUTES);
  if (collName === 'fuel') return matchesSeededTuple(record, SEEDED_DEMO_FUEL);
  return false;
}

/** Remove seeded demo presets from a routes/fuel payload before any sync. */
export function stripSeededDemoItems<T extends Record<string, unknown>>(
  collName: string,
  items: T[]
): T[] {
  if (collName !== 'routes' && collName !== 'fuel') return items;
  return items.filter((item) => !isSeededDemoItem(collName, item));
}
