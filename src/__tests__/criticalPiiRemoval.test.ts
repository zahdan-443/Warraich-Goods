import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  IMPORTED_DRIVER_SHEET_ENTRIES,
  isUneditedImportedSeedDriver,
  purgeUneditedImportedSeedDrivers,
} from '../miniMazda/importedDriverSheets';
import { createEmptyDatabase, hydrateNormalizedDatabase } from '../miniMazda/storage';
import type { DriverEntry } from '../miniMazda/types';

const NOV_BASE = Date.UTC(2026, 10, 1, 8, 0, 0);

function driver(id: string, updatedAt: number): DriverEntry {
  return {
    id,
    date: '',
    time: '',
    gariNumber: '',
    gariFeet: '',
    city: '',
    driverName: 'Owner Entry',
    mobileNumber: '',
    weightCapacity: '',
    weightUnit: 'Tons',
    status: 'Available',
    notes: '',
    updatedAt,
  };
}

describe('Critical PII removal', () => {
  it('ships no bundled driver records', () => {
    expect(IMPORTED_DRIVER_SHEET_ENTRIES).toEqual([]);
    expect(createEmptyDatabase().drivers).toEqual([]);
  });

  it('source file contains no mobile-number or seed-row patterns', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/miniMazda/importedDriverSheets.ts'),
      'utf8'
    );
    // Pakistani mobile shapes and legacy seed row literals must not return.
    expect(source).not.toMatch(/03\d{2}[- ]?\d{7}/);
    expect(source).not.toMatch(/mobileNumber:\s*['"]\d/);
    expect(source).not.toMatch(/drv_sheet_2026_\d{2}_\d{2}['"]/);
  });

  it('purges unedited legacy seeds but keeps owner-edited records', () => {
    const unedited = driver('drv_sheet_2026_11_07', NOV_BASE + 9 * 60_000);
    const edited = driver('drv_sheet_2026_11_07', NOV_BASE + 90 * 24 * 60 * 60_000);
    const own = driver('drv_owner_1', NOV_BASE);
    expect(isUneditedImportedSeedDriver(unedited)).toBe(true);
    expect(isUneditedImportedSeedDriver(edited)).toBe(false);
    expect(purgeUneditedImportedSeedDrivers([unedited, edited, own])).toEqual([edited, own]);
  });

  it('hydrate purges unedited seeded local copies', () => {
    const db = hydrateNormalizedDatabase(
      {
        version: 2,
        drivers: [
          driver('drv_sheet_2026_11_01', NOV_BASE + 60_000),
          driver('drv_owner_1', NOV_BASE),
        ],
      },
      'warraich_mini_mazda'
    );
    expect(db.drivers.map((d) => d.id)).toEqual(['drv_owner_1']);
  });
});
