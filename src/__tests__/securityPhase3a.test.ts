import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  OWNER_EMAIL,
  isOwnerUser,
  isVerifiedCallerUser,
  verifyEmailVerifiedOwner,
  verifyOwnerOrStaffClaim
} from '../utils/authUtils';
import { checkUserPermissions } from '../utils/calculator';
import {
  ensureBiltyVerificationToken,
  generateBiltyVerificationToken,
  getBiltyVerificationUrl,
  isValidBiltyVerificationToken
} from '../utils/biltyHelpers';

const root = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Phase 3a security: verified owner/branch gating', () => {
  it('cached email, stored role, and unverified owner grant nothing', () => {
    expect(verifyEmailVerifiedOwner({ email: OWNER_EMAIL })).toBe(false);
    expect(verifyEmailVerifiedOwner({ email: OWNER_EMAIL, emailVerified: false })).toBe(false);
    expect(isOwnerUser({ email: OWNER_EMAIL, role: 'owner' })).toBe(false);
    expect(isOwnerUser({ email: 'x@example.com', role: 'owner', emailVerified: true })).toBe(false);
    expect(verifyEmailVerifiedOwner({ email: OWNER_EMAIL.toUpperCase(), emailVerified: true })).toBe(true);
    expect(isVerifiedCallerUser({ email: 'a@b.com', emailVerified: true })).toBe(true);
    expect(isVerifiedCallerUser({ email: 'a@b.com' })).toBe(false);
    expect(verifyOwnerOrStaffClaim({ uid: 'u1', email: OWNER_EMAIL }, [], [])).toBe(false);
    expect(
      verifyOwnerOrStaffClaim({ uid: 'u1', email: 'staff@example.com' }, ['u1'], [])
    ).toBe(false);
    expect(
      verifyOwnerOrStaffClaim(
        { uid: 'u1', email: 'staff@example.com', emailVerified: true },
        ['u1'],
        []
      )
    ).toBe(true);
  });

  it('checkUserPermissions fails closed without verified email', () => {
    const cached = checkUserPermissions({ email: OWNER_EMAIL, role: 'owner' });
    expect(cached.isOwner).toBe(false);
    expect(cached.canAccessBilty).toBe(false);
    const verified = checkUserPermissions({
      email: OWNER_EMAIL,
      emailVerified: true,
      role: 'driver'
    });
    expect(verified.isOwner).toBe(true);
    expect(verified.canAccessBilty).toBe(true);
  });

  it('App derives owner from verifiedAuth, not the cached email', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('const [verifiedAuth, setVerifiedAuth]');
    expect(app).toContain('verifyEmailVerifiedOwner(');
    expect(app).not.toContain('const isOwner = isOwnerEmail(userEmail);');
    expect(app).not.toContain("if (!isOwnerEmail(localStorage.getItem('ah-gmail-user'))) return [];");
    expect(app).toContain('isVerifiedOwner={isOwner}');
    // Offline cached session must not restore branch access
    expect(app).not.toContain('preserve the previously signed-in user');
  });

  it('child panels require isVerifiedOwner in addition to owner email', () => {
    for (const rel of [
      'src/components/Header.tsx',
      'src/components/views/HomeView.tsx',
      'src/components/views/BiltyView.tsx',
      'src/components/views/AddaPanelView.tsx',
      'src/components/munshi/MunshiView.tsx',
      'src/components/ManageBiltyAccessModal.tsx'
    ]) {
      expect(read(rel), rel).toContain('isVerifiedOwner');
    }
    expect(read('src/components/views/BiltyView.tsx')).toContain(
      'branchPermissions ? branchPermissions.createBilty : false'
    );
  });
});

describe('Phase 3a security: bilty verification tokens', () => {
  it('generates unguessable, unique, valid tokens', () => {
    const a = generateBiltyVerificationToken();
    const b = generateBiltyVerificationToken();
    expect(isValidBiltyVerificationToken(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(isValidBiltyVerificationToken('WG-1001')).toBe(false);
    expect(isValidBiltyVerificationToken('')).toBe(false);
  });

  it('Phase 0b: QR URL always carries token for a record; never number-only', () => {
    const record = ensureBiltyVerificationToken({ biltyNo: 'WG-1001' } as { biltyNo: string; verificationToken?: string });
    expect(getBiltyVerificationUrl(record)).toContain('&t=');
    const legacy: { biltyNo: string; verificationToken?: string } = { biltyNo: 'WG-1001' };
    expect(getBiltyVerificationUrl(legacy)).toContain('&t=');
    expect(legacy.verificationToken).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    // Existing token is preserved, not rotated on every print/sync
    const again = ensureBiltyVerificationToken(record);
    expect(again.verificationToken).toBe(record.verificationToken);
  });
});

describe('Phase 3a security: Firestore rules', () => {
  const rules = read('firestore.rules');

  it('deletion requests require verified matching self; no web_ unauthenticated create', () => {
    expect(rules).toContain('match /accountDeletionRequests/{requestId}');
    expect(rules).not.toContain("requestId.matches('^(web_|app_)");
    expect(rules).toContain('requestId == request.auth.uid');
    expect(rules).toContain('request.resource.data.userEmail.lower() == callerEmailLower()');
    expect(rules).toContain('isVerifiedCaller()');
  });

  it('Creator has no cross-user personal-data read', () => {
    expect(rules).not.toContain(
      'allow read: if isOwner() || (isSignedIn() && request.auth.uid == userId);'
    );
    expect(rules).not.toContain(
      'allow read: if isOwner() || (isSignedIn() && resource.data.ownerUid == request.auth.uid);'
    );
    expect(rules).toContain('resource.data.ownerUid == request.auth.uid');
    // Phase 0b: collection-group read is bound to the document path too
    expect(rules).toContain("path[0] == 'users'");
    expect(rules).toContain('path[1] == request.auth.uid');
    expect(rules).toContain("path[2] == 'ledgerAccounts'");
    expect(rules).toContain('isValidLedgerEntryOwnerUid(userId)');
  });

  it('token verification collection is get-only public with branch write checks', () => {
    expect(rules).toContain('match /publicBiltyVerificationTokens/{tokenId}');
    expect(rules).toContain('allow list: if isOwner();');
    expect(rules).toContain('hasOnlyPublicBiltyFields()');
    // Phase 0b: legacy number-keyed collection is no longer public
    expect(rules).toContain('match /publicBiltyVerifications/{docId}');
    expect(rules).not.toMatch(/match \/publicBiltyVerifications\/{docId} \{\s*allow get: if true;/);
    expect(rules).toContain('hasBranchBiltyRead(resource.data.branchId)');
    // Create-only staff soft-delete/overwrite guard
    expect(rules).toContain('function canUpdateBranchBilty(branchId)');
    expect(rules).toContain('allow update: if canUpdateBranchBilty(branchId)');
  });
});

describe('Phase 3a security: reCAPTCHA v3 removed and deletion page', () => {
  it('reCAPTCHA v3 App Check code, env keys, and workflow lines are removed', () => {
    expect(read('src/utils/firebase.ts')).not.toContain('firebase/app-check');
    expect(read('src/utils/firebase.ts')).not.toContain('ReCaptchaV3Provider');
    expect(read('src/utils/firebase.ts')).not.toContain('VITE_FIREBASE_APPCHECK_SITE_KEY');
    expect(read('.env.example')).not.toContain('VITE_FIREBASE_APPCHECK_SITE_KEY');
    expect(read('src/vite-env.d.ts')).not.toContain('VITE_FIREBASE_APPCHECK_SITE_KEY');
    for (const rel of [
      '.github/workflows/deploy.yml',
      '.github/workflows/ci.yml',
      '.github/workflows/build-apk.yml'
    ]) {
      expect(read(rel), rel).not.toContain('VITE_FIREBASE_APPCHECK_SITE_KEY');
    }
  });

  it('public delete-account page performs no unauthenticated Firestore write', () => {
    const page = read('public/delete-account.html');
    expect(page).not.toContain('firestore.googleapis.com');
    expect(page).not.toContain('accountDeletionRequests?documentId=');
    expect(page).toContain('registered email');
  });

  it('privacy text discloses remaining Creator admin access', () => {
    expect(read('public/privacy.html')).toContain('account-deletion requests');
    expect(read('src/components/views/PrivacyPolicyView.tsx')).toContain(
      'account-deletion requests'
    );
  });
});
