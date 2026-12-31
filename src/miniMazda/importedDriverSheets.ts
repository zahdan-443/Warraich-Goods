import { formatMobileWithDash } from './formatting';
import { DriverEntry } from './types';

export function normalizePakistaniMobile(raw: string): string {
  return formatMobileWithDash(raw);
}

/**
 * Critical PII removal (2026-12-31): this module previously shipped 63
 * hardcoded driver records (names, mobiles, vehicle numbers) in the repo,
 * web bundle and APK. That data is removed. Driver records must now come
 * only from the signed-in owner's own cloud/local entries — never from a
 * bundled seed.
 *
 * Exposure note: removing the records from current code does not undo
 * exposure via git history, previously built APKs, or cached bundles.
 * History rewrite, Play Store update and notifying affected drivers are
 * separate owner decisions.
 */
export const IMPORTED_DRIVER_SHEET_ENTRIES: DriverEntry[] = [];

// Legacy seed rows used ids drv_sheet_2026_MM_NN and updatedAt values at a
// fixed month base plus a small whole-minute offset. An edited record gets
// a fresh updatedAt, so this identifies *unedited* seeded copies for purge
// without retaining any of the personal data itself.
const LEGACY_SEED_BASES = [
  Date.UTC(2026, 8, 1, 8, 0, 0),
  Date.UTC(2026, 9, 1, 8, 0, 0),
  Date.UTC(2026, 10, 1, 8, 0, 0),
];
const LEGACY_SEED_ID = /^drv_sheet_2026_(09|10|11)_\d{2}$/;

export function isUneditedImportedSeedDriver(
  entry: Pick<DriverEntry, 'id' | 'updatedAt'> | null | undefined
): boolean {
  if (!entry || !LEGACY_SEED_ID.test(entry.id)) return false;
  const updatedAt = entry.updatedAt || 0;
  return LEGACY_SEED_BASES.some((base) => {
    const offset = updatedAt - base;
    return offset >= 0 && offset <= 200 * 60_000 && offset % 60_000 === 0;
  });
}

export function purgeUneditedImportedSeedDrivers(drivers: DriverEntry[]): DriverEntry[] {
  return drivers.filter((d) => !isUneditedImportedSeedDriver(d));
}
