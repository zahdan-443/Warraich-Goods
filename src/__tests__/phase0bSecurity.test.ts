import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const mockState = vi.hoisted(() => {
  const docs = new Map<string, Record<string, unknown>>();
  return {
    docs,
    mockUser: { uid: 'victim_uid', email: 'victim@example.com' } as {
      uid: string;
      email: string;
    } | null,
    reset() {
      docs.clear();
      this.mockUser = { uid: 'victim_uid', email: 'victim@example.com' };
    }
  };
});

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({
    __type: 'doc',
    path: segments.join('/'),
    id: segments[segments.length - 1]
  }),
  collection: (_db: unknown, ...segments: string[]) => ({
    __type: 'coll',
    path: segments.join('/')
  }),
  collectionGroup: (_db: unknown, name: string) => ({ __type: 'collGroup', groupName: name }),
  where: (field: string, op: string, value: unknown) => ({ __type: 'where', field, op, value }),
  query: (target: Record<string, unknown>, ...constraints: Array<{ field?: string; value?: unknown }>) => ({
    ...target,
    constraints
  }),
  getDoc: async (ref: { path: string }) => {
    const val = mockState.docs.get(ref.path);
    return { exists: () => val !== undefined, id: ref.path.split('/').pop(), ref, data: () => val };
  },
  getDocs: async (target: {
    __type?: string;
    path?: string;
    groupName?: string;
    constraints?: Array<{ field?: string; value?: unknown }>;
  }) => {
    if (target.__type === 'collGroup' && target.groupName) {
      const ownerConstraint = target.constraints?.find(c => c.field === 'ownerUid')?.value;
      const matched = Array.from(mockState.docs.entries())
        .filter(([p, d]) => p.includes(`/${target.groupName}/`) && d.ownerUid === ownerConstraint)
        .map(([p, d]) => ({ id: p.split('/').pop() || '', ref: { path: p }, data: () => d }));
      return { docs: matched, empty: matched.length === 0, forEach: (cb: (doc: unknown) => void) => matched.forEach(cb) };
    }
    const targetPath = target.path || '';
    const matched = Array.from(mockState.docs.entries())
      .filter(([p]) => p.startsWith(targetPath + '/') && !p.slice(targetPath.length + 1).includes('/'))
      .map(([p, d]) => ({ id: p.split('/').pop() || '', ref: { path: p }, data: () => d }));
    return { docs: matched, empty: matched.length === 0, forEach: (cb: (doc: unknown) => void) => matched.forEach(cb) };
  },
  setDoc: async (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
    const prev = opts?.merge ? mockState.docs.get(ref.path) || {} : {};
    mockState.docs.set(ref.path, { ...prev, ...data });
  },
  deleteDoc: async (ref: { path: string }) => {
    mockState.docs.delete(ref.path);
  }
}));

vi.mock('../utils/firebase', () => ({
  db: { __mockDb: true },
  auth: {
    get currentUser() {
      return mockState.mockUser;
    }
  }
}));

import {
  fetchKhataFromFirestore,
  getAllLedgerEntries,
  isLedgerEntryOwnedByPath
} from '../utils/ledgerStorage';

const root = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, val: string) => store.set(key, String(val)),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] || null,
      get length() {
        return store.size;
      }
    },
    configurable: true,
    writable: true
  });
}

describe('Phase 0b: cross-user Khata injection guard', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    mockState.reset();
  });

  it('isLedgerEntryOwnedByPath binds ownerUid AND document path to the uid', () => {
    const entry = { id: 'e1', accountId: 'acc1', ownerUid: 'victim_uid' };
    expect(
      isLedgerEntryOwnedByPath(entry, 'users/victim_uid/ledgerAccounts/acc1/entries/e1', 'victim_uid')
    ).toBe(true);
    // Forged ownerUid under the attacker's own subtree
    expect(
      isLedgerEntryOwnedByPath(entry, 'users/attacker_uid/ledgerAccounts/acc1/entries/e1', 'victim_uid')
    ).toBe(false);
    // Foreign ownerUid under the victim path
    expect(
      isLedgerEntryOwnedByPath(
        { ...entry, ownerUid: 'attacker_uid' },
        'users/victim_uid/ledgerAccounts/acc1/entries/e1',
        'victim_uid'
      )
    ).toBe(false);
    // Account / entry id mismatch, missing path, branch path
    expect(
      isLedgerEntryOwnedByPath(entry, 'users/victim_uid/ledgerAccounts/other/entries/e1', 'victim_uid')
    ).toBe(false);
    expect(isLedgerEntryOwnedByPath(entry, undefined, 'victim_uid')).toBe(false);
    expect(
      isLedgerEntryOwnedByPath(entry, 'branches/head/ledgerAccounts/acc1/entries/e1', 'victim_uid')
    ).toBe(false);
  });

  it('fetchKhataFromFirestore rejects a forged-ownerUid entry from another subtree', async () => {
    const uid = 'victim_uid';
    mockState.docs.set(`users/${uid}/ledgerAccounts/acc1`, {
      id: 'acc1',
      kind: 'party',
      name: 'Party',
      openingAmount: 0,
      openingDirection: 'get',
      source: 'manual',
      createdAt: '2026-12-31T08:00:00Z',
      updatedAt: '2026-12-31T08:00:00Z'
    });
    mockState.docs.set(`users/${uid}/ledgerAccounts/acc1/entries/legit`, {
      id: 'legit',
      accountId: 'acc1',
      ownerUid: uid,
      type: 'gave',
      amount: 1000,
      date: '2026-12-31',
      source: 'manual',
      createdAt: '2026-12-31T08:00:00Z',
      updatedAt: '2026-12-31T08:00:00Z'
    });
    // Attacker plants an entry under their own subtree stamped with the
    // victim's ownerUid so the collection-group query returns it.
    mockState.docs.set('users/attacker_uid/ledgerAccounts/acc1/entries/forged', {
      id: 'forged',
      accountId: 'acc1',
      ownerUid: uid,
      type: 'gave',
      amount: 999999,
      date: '2026-12-31',
      source: 'manual',
      createdAt: '2026-12-31T09:00:00Z',
      updatedAt: '2026-12-31T09:00:00Z'
    });

    await fetchKhataFromFirestore();

    const entries = getAllLedgerEntries();
    expect(entries.some(e => e.id === 'legit')).toBe(true);
    expect(entries.some(e => e.id === 'forged')).toBe(false);
  });

  it('rules bind collection-group read to path and entry writes to path uid', () => {
    const rules = read('firestore.rules');
    expect(rules).toContain('match /{path=**}/entries/{entryId}');
    expect(rules).toContain("path[0] == 'users'");
    expect(rules).toContain('path[1] == request.auth.uid');
    expect(rules).toContain("path[2] == 'ledgerAccounts'");
    expect(rules).toContain('function isValidLedgerEntryOwnerUid(pathUserId)');
    expect(rules).toContain('match /ledgerAccounts/{accountId}/entries/{entryId}');
    expect(rules).toContain("subcollection[0] != 'ledgerAccounts'");
  });
});

describe('Phase 0b: public bilty verification is token-only', () => {
  it('client never writes or reads the legacy enumerable doc (delete-only cleanup)', () => {
    const sync = read('src/utils/storageSync.ts');
    expect(sync).not.toContain("setDoc(doc(db, 'publicBiltyVerifications'");
    expect(sync).not.toContain("getDoc(doc(db, 'publicBiltyVerifications'");
    expect(sync).toContain("setDoc(doc(db, 'publicBiltyVerificationTokens', token), tokenPayload)");
    // Token failure throws instead of being swallowed
    expect(sync).not.toContain('Token doc is additive');
    expect(sync).toContain('missing-verification-token');
    // Digest includes the token
    expect(sync).toContain('verificationTokenFromDigestEntry');
    expect(sync).toContain('buildPublicBiltyCloudPayload(b as Partial<BiltyRecord>');
    // Delete removes legacy + token together
    expect(sync).toContain('deletePublicBiltyVerificationDocs');

    const verify = read('src/components/views/VerifyView.tsx');
    expect(verify).not.toContain('publicBiltyVerifications');
    expect(verify).toContain('publicBiltyVerificationTokens');
  });

  it('rules: legacy get is not public, token get is, create-only staff cannot soft-delete/overwrite', () => {
    const rules = read('firestore.rules');
    expect(rules).not.toMatch(/match \/publicBiltyVerifications\/{docId} \{\s*allow get: if true;/);
    expect(rules).toContain('match /publicBiltyVerificationTokens/{tokenId}');
    expect(rules).toContain('allow get: if tokenId is string && tokenId.size() >= 16');
    expect(rules).toContain('function canUpdateBranchBilty(branchId)');
    expect(rules).toContain("request.resource.data._deleted != true");
    expect(rules).toContain('resource.data.createdByUid == request.auth.uid');
    expect(rules).toContain('allow update: if canUpdateBranchBilty(branchId)');
    // Create-only staff cannot repoint a token to another bilty number
    expect(rules).toContain('request.resource.data.biltyNo == resource.data.biltyNo');
  });
});
