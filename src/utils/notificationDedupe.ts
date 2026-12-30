import type { AppNotification } from '../types';
import { isStaleGoogleConnectNotification, isStaleSignInNotification } from './syncTruth';

/** Stable identity for one notification event: same type + title + message = same event,
 *  however many times it is pushed. Numbers/dates inside the message stay part of the key,
 *  so a genuinely different count is a different event. */
export function notificationKey(n: { title?: string; message?: string; type?: string }): string {
  const norm = (s?: string) => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  return `${n.type || 'system'}|${norm(n.title)}|${norm(n.message)}`;
}

/** Keep the first (newest, list is newest-first) copy of each event, drop repeats. */
export function dedupeNotifications<T extends { title?: string; message?: string; type?: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const n of list) {
    const key = notificationKey(n);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

/** Insert a notification, replacing any existing copy of the same event instead of stacking. */
export function upsertNotification(list: AppNotification[], next: AppNotification, cap = 30): AppNotification[] {
  const key = notificationKey(next);
  return [next, ...list.filter((n) => notificationKey(n) !== key)].slice(0, cap);
}

/** Auto-resolve prompts whose condition no longer holds, then dedupe. */
export function resolveStaleNotifications(
  list: AppNotification[],
  opts: { userEmail?: string | null; hubConnected: boolean }
): AppNotification[] {
  return dedupeNotifications(
    list.filter(
      (n) =>
        !isStaleSignInNotification(n, opts.userEmail) &&
        !isStaleGoogleConnectNotification(n, opts)
    )
  );
}
