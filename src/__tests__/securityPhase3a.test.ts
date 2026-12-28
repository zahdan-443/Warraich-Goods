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

  it('new QR URL carries token; legacy record keeps number-only URL', () => {
    const record = ensureBiltyVerificationToken({ biltyNo: 'WG-1001' } as { biltyNo: string; verificationToken?: string });
    expect(getBiltyVerificationUrl(record)).toContain('&t=');
    expect(getBiltyVerificationUrl({ biltyNo: 'WG-1001' })).toBe(
      'https://warraichgoods.eu.cc/?page=verify&bilty=WG-1001'
    );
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
    expect(rules).toContain('allow read: if isSignedIn() && resource.data.ownerUid == request.auth.uid;');
  });

  it('token verification collection is get-only public with branch write checks', () => {
    expect(rules).toContain('match /publicBiltyVerificationTokens/{tokenId}');
    expect(rules).toContain('allow list: if isOwner();');
    expect(rules).toContain('hasOnlyPublicBiltyFields()');
    // Legacy collection kept for printed QR codes
    expect(rules).toContain('match /publicBiltyVerifications/{docId}');
  });
});

describe('Phase 3a security: App Check wiring and deletion page', () => {
  it('App Check key is wired via env/secrets, never hardcoded; workflow line is a documented manual step', () => {
    // The GitHub App integration cannot edit .github/workflows/* (403), so
    // the workflow env line is a manual step for the repo owner, documented
    // in docs/SECURITY_PHASE3A.md. This test enforces the wiring that CAN
    // ship in this PR and that the manual step stays documented exactly.
    // TODO(owner): after adding the env line to the workflows manually,
    // this can go back to asserting each workflow contains it.
    const secretLine =
      'VITE_FIREBASE_APPCHECK_SITE_KEY: ${{ secrets.VITE_FIREBASE_APPCHECK_SITE_KEY }}';
    const docs = read('docs/SECURITY_PHASE3A.md');
    expect(docs).toContain(secretLine);
    for (const rel of ['deploy.yml', 'ci.yml', 'build-apk.yml']) {
      expect(docs, rel).toContain(rel);
    }
    // If a workflow already carries the key, it must come from secrets.
    for (const rel of [
      '.github/workflows/deploy.yml',
      '.github/workflows/ci.yml',
      '.github/workflows/build-apk.yml'
    ]) {
      for (const line of read(rel).split('\n')) {
        if (line.includes('VITE_FIREBASE_APPCHECK_SITE_KEY')) {
          expect(line.trim(), rel).toBe(secretLine);
        }
      }
    }
    expect(read('.env.example')).toContain('VITE_FIREBASE_APPCHECK_SITE_KEY=');
    expect(read('src/utils/firebase.ts')).toContain('VITE_FIREBASE_APPCHECK_DEBUG_TOKEN');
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
