import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BiltyRecord } from '../types';

const mockDoc = vi.fn((_db: any, ...segments: string[]) => ({
  path: segments.join('/')
}));
const mockSetDoc = vi.fn(async (..._args: any[]) => undefined);
const mockDeleteDoc = vi.fn(async (..._args: any[]) => undefined);
const mockGetDoc = vi.fn(async (..._args: any[]) => ({ exists: () => false, data: () => undefined }));

vi.mock('firebase/firestore', () => ({
  doc: (_db: any, ...segments: string[]) => mockDoc(_db, ...segments),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  collection: vi.fn(),
  getDocs: vi.fn(),
  addDoc: vi.fn(),
  runTransaction: vi.fn(),
  onSnapshot: vi.fn()
}));

vi.mock('../utils/firebase', () => ({
  auth: {
    currentUser: {
      uid: 'owner-uid',
      email: 'warraichgoods43@gmail.com',
      emailVerified: true
    }
  },
  db: { __mockDb: true },
  deleteFirebaseUserAccount: vi.fn()
}));

describe('Public Bilty Verification Lifecycle (Create, Update, Delete)', () => {
  const store: Record<string, string> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(store).forEach((k) => delete store[k]);
    globalThis.localStorage = {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, val: string) => {
        store[key] = String(val);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        Object.keys(store).forEach((k) => delete store[k]);
      },
      key: (i: number) => Object.keys(store)[i] || null,
      get length() {
        return Object.keys(store).length;
      }
    } as any;
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true
    });
  });

  it('Phase 0b: writes sanitized copy ONLY to publicBiltyVerificationTokens/{TOKEN}, never the enumerable legacy doc', async () => {
    const { extractPublicBiltyVerification, syncPublicBiltyVerification } = await import('../utils/storage');

    const bilty: BiltyRecord = {
      id: 101,
      biltyNo: 'wgt-99214',
      date: '2026-11-13',
      sendingCity: 'Lahore',
      receivingCity: 'Karachi',
      itemDescription: 'Cotton Bales',
      qty: '40 Bales',
      weight: '8000 kg',
      vehicleNo: 'LES-20-4124',
      senderName: 'Secret Sender',
      senderCnic: '35201-9999999-1',
      senderMobile: '03001112223',
      receiverName: 'Secret Receiver',
      receiverMobile: '03219998887',
      driverName: 'Secret Driver',
      mobileNo: '03451234567',
      total: 120000,
      advance: 40000,
      payable: 80000
    };

    const result = await syncPublicBiltyVerification(bilty);
    expect(result).toBe(true);

    // Legacy record gains a token; only the token doc is written.
    expect(bilty.verificationToken).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(mockDoc).toHaveBeenCalledWith(
      expect.anything(),
      'publicBiltyVerificationTokens',
      bilty.verificationToken
    );
    expect(mockDoc).not.toHaveBeenCalledWith(
      expect.anything(),
      'publicBiltyVerifications',
      expect.anything()
    );
    expect(mockSetDoc).toHaveBeenCalledTimes(1);

    const writtenPayload = mockSetDoc.mock.calls[0]?.[1];
    expect(writtenPayload).toEqual({
      biltyNo: 'WGT-99214',
      biltyDate: '2026-11-13',
      origin: 'Lahore',
      destination: 'Karachi',
      goodsDescription: 'Cotton Bales',
      weightOrQty: '40 Bales / 8000 kg',
      vehicleNo: 'LES-20-4124',
      status: 'Verified',
      branchId: 'head',
      biltyId: 101
    });
    expect(Object.keys(writtenPayload).sort()).toEqual([
      'biltyDate',
      'biltyId',
      'biltyNo',
      'branchId',
      'destination',
      'goodsDescription',
      'origin',
      'status',
      'vehicleNo',
      'weightOrQty'
    ]);
    expect(Object.keys(extractPublicBiltyVerification(writtenPayload)).sort()).toEqual([
      'biltyDate',
      'biltyNo',
      'destination',
      'goodsDescription',
      'origin',
      'status',
      'vehicleNo',
      'weightOrQty'
    ]);
  });

  it('updates sanitized copy when bilty changes and deletes it when bilty is deleted via saveStoredBilties', async () => {
    const { saveStoredBilties, getStoredBilties } = await import('../utils/storage');

    const initial: BiltyRecord = {
      id: 202,
      biltyNo: 'wgt-99214',
      date: '2026-11-13',
      sendingCity: 'Lahore',
      receivingCity: 'Multan',
      itemDescription: 'Wheat',
      qty: '50 Bags',
      weight: '2500 kg',
      vehicleNo: 'FSD-1111',
      driverName: 'Driver X',
      mobileNo: '03001111111',
      senderName: 'Sender X',
      senderCnic: '35201-1111111-1',
      senderMobile: '03002222222',
      receiverName: 'Receiver X',
      receiverMobile: '03003333333',
      total: 50000,
      advance: 0,
      payable: 50000
    };

    saveStoredBilties([initial]);
    await new Promise((r) => setTimeout(r, 10));

    const token = getStoredBilties()[0]?.verificationToken;
    expect(token).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: `publicBiltyVerificationTokens/${token}` },
      expect.objectContaining({
        biltyNo: 'WGT-99214',
        destination: 'Multan',
        status: 'Verified'
      })
    );

    vi.clearAllMocks();

    const edited: BiltyRecord = {
      ...initial,
      verificationToken: token,
      receivingCity: 'Islamabad'
    };
    saveStoredBilties([edited]);
    await new Promise((r) => setTimeout(r, 10));

    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: `publicBiltyVerificationTokens/${token}` },
      expect.objectContaining({
        biltyNo: 'WGT-99214',
        destination: 'Islamabad',
        status: 'Verified'
      })
    );

    vi.clearAllMocks();

    saveStoredBilties([]);
    await new Promise((r) => setTimeout(r, 10));

    // Phase 0b: deleting the bilty deletes BOTH legacy and token docs.
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      path: 'publicBiltyVerifications/WGT-99214'
    });
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      path: `publicBiltyVerificationTokens/${token}`
    });
  });

  it('Phase 0b: token-write failure is surfaced and queued, not swallowed', async () => {
    const { syncPublicBiltyVerification, getStoredOfflineQueue } = await import('../utils/storage');
    mockSetDoc.mockRejectedValueOnce(new Error('network unavailable'));
    const bilty = {
      id: 303,
      biltyNo: 'WGT-30303',
      verificationToken: 'test-token-1234567890abcd',
      date: '2026-11-13',
      sendingCity: 'Lahore',
      receivingCity: 'Karachi',
      itemDescription: 'Rice',
      qty: '10',
      weight: '100 kg',
      vehicleNo: 'LES-1'
    } as BiltyRecord;
    const ok = await syncPublicBiltyVerification(bilty);
    expect(ok).toBe(false);
    expect(
      getStoredOfflineQueue().some(
        (q) => q.type === 'public_bilty' && q.data?.biltyNo === 'WGT-30303'
      )
    ).toBe(true);
  });

  it('deletes public verification doc and clears pending offline queue items in deletePublicBiltyVerification', async () => {
    const { enqueueOfflineAction, deletePublicBiltyVerification, getStoredOfflineQueue } = await import('../utils/storage');

    enqueueOfflineAction('public_bilty', {
      biltyNo: 'WGT-99214',
      biltyDate: '2026-11-13',
      origin: 'Lahore',
      destination: 'Karachi',
      goodsDescription: 'Rice',
      weightOrQty: '100 Bags',
      vehicleNo: 'LES-1234',
      status: 'Verified'
    });
    expect(getStoredOfflineQueue().some((q) => q.data?.biltyNo === 'WGT-99214')).toBe(true);

    const ok = await deletePublicBiltyVerification('wgt-99214', 'test-token-1234567890abcd');
    expect(ok).toBe(true);
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      path: 'publicBiltyVerifications/WGT-99214'
    });
    expect(mockDeleteDoc).toHaveBeenCalledWith({
      path: 'publicBiltyVerificationTokens/test-token-1234567890abcd'
    });
    expect(getStoredOfflineQueue().some((q) => q.data?.biltyNo === 'WGT-99214')).toBe(false);
  });
});
