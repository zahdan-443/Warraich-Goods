import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

const SUBCOLLECTIONS = [
  'collections', // legacy docs incl. collections/tombstones
  'biltiesDocs',
  'tripsDocs',
  'vehiclesDocs',
  'driversDocs',
  'fuelDocs',
  'routesDocs',
  'cashbookEntries',
  'khataSettings',
  'khataBills',
  'khataEmployees',
  'khataEmployeeEntries',
  'khataReceivingPoints',
  'khataReceivingEntries',
  'khataDailyExpenses',
];

describe('PR34 explicit user sync rules', () => {
  it('every sync subcollection has explicit simple-uid match before wildcard', () => {
    const r = readFileSync('firestore.rules', 'utf8');
    const users = r.indexOf('match /users/{userId}');
    const wildcard = r.indexOf('match /{subcollection=**}', users);
    expect(users).toBeGreaterThan(-1);
    expect(wildcard).toBeGreaterThan(users);
    for (const sub of SUBCOLLECTIONS) {
      for (const suffix of ['{docId}', '{docId}/{nested=**}']) {
        const needle = `match /${sub}/${suffix} {\n        allow read, write: if isSignedIn() && request.auth.uid == userId;\n      }`;
        const at = r.indexOf(needle, users);
        expect(at, needle).toBeGreaterThan(users);
        expect(at, needle).toBeLessThan(wildcard);
      }
    }
  });

  it('biltyAttachments keeps strict creator-only rule, no simple-uid shortcut', () => {
    const r = readFileSync('firestore.rules', 'utf8');
    expect(r).not.toContain('match /biltyAttachments/{docId}');
    expect(r).toContain('match /biltyAttachments/{attachmentId}');
    expect(r).toContain("subcollection[0] != 'biltyAttachments'");
  });

  it('storageSync Docs mapping is fully covered', () => {
    const sync = readFileSync('src/utils/storageSync.ts', 'utf8');
    for (const docs of ['biltiesDocs', 'tripsDocs', 'vehiclesDocs', 'driversDocs', 'fuelDocs', 'routesDocs']) {
      expect(sync).toContain(`'${docs}'`);
      expect(SUBCOLLECTIONS).toContain(docs);
    }
  });
});
