# Driver Dost — Phase 3a Security Fixes (2026-12-28)

Highest-risk subset from the 2026-12-28 deep audit. **Do not merge or deploy
until Zahdan approves.** No production Firebase/hosting settings were changed
by this pull request.

## What changed

1. **Owner/branch UI requires a verified Firebase Auth user.**
   Authorization derives only from `onAuthStateChanged` / native auth with
   `emailVerified === true` and an owner-email match (owner) or an active
   branch membership (staff). The cached `ah-gmail-user` localStorage email
   is display/local-scope only and grants nothing; setting it on a shared
   device now yields guest mode. Unverified accounts keep personal/guest
   features only. Offline with no Firebase Auth session fails closed for
   owner-only bilty creation/printing and branch panels.
   - Follow-up (not in this PR): an offline PIN/biometric unlock for the
     owner on their own device, so a cold offline start does not wait for
     Firebase Auth to emit the persisted session.

2. **Account-deletion requests require the verified account owner.**
   Firestore rules and the client both require an authenticated,
   email-verified caller whose uid is the request document id and whose
   verified email matches `userEmail`. The public `delete-account.html`
   page no longer writes to Firestore for a typed email; it prepares an
   email that must be sent **from the registered address** (verified on
   receipt), or the user submits in-app while signed in. The verified
   Creator can still read/process the deletion queue.

3. **App Check wiring (no secrets in code).**
   The client initializes reCAPTCHA v3 App Check only when
   `VITE_FIREBASE_APPCHECK_SITE_KEY` is present, so local development
   without a key keeps working (App Check inactive).
   Optional `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` is for local debugging only.
   - **Manual step for Zahdan (GitHub workflows):** the Muse GitHub App
     integration cannot edit `.github/workflows/*` (403), so add this exact
     env line next to `VITE_FIREBASE_MEASUREMENT_ID` in
     `.github/workflows/deploy.yml` (2 places), `.github/workflows/ci.yml`
     (2 places) and `.github/workflows/build-apk.yml` (1 place):

     ```
     VITE_FIREBASE_APPCHECK_SITE_KEY: ${{ secrets.VITE_FIREBASE_APPCHECK_SITE_KEY }}
     ```

     Until then builds simply run without App Check (inactive, not broken).
   - **Manual step for Zahdan (Firebase Console):** App Check → register
     the web app with reCAPTCHA v3 (add the site domains:
     `zahdan-443.github.io`, `warraichgoods.eu.cc`, `localhost` for dev),
     copy the site key into the GitHub repository secret
     `VITE_FIREBASE_APPCHECK_SITE_KEY`, redeploy, watch App Check metrics
     in monitor mode first, and only then enable enforcement for Firestore
     (enforcing before the key is live in all builds would block users).
     Android Play Integrity registration is a separate console step.

4. **Privacy contradiction resolved by tightening rules.**
   Investigation: the only client use of Creator cross-user personal read
   was a dead helper (`getAllRegisteredUsers` listing `users/`), with no
   callers. Rules now restrict `users/{uid}`, `usersData/{uid}` (and
   subcollections) and the Khata `entries` collectionGroup to the record
   owner; the Creator reads only their own uid/email-keyed docs. Remaining
   Creator admin access — shared branch/business records, branch
   membership, deletion-request queue, activity/crash/hazard moderation
   logs — is now disclosed honestly in the privacy policy (app + web).
   - Manual step: confirm the Play Console Data Safety answers still match
     this disclosure before the next store release.

5. **Bilty verification tokens (backward compatible).**
   New bilties get a 128-bit unguessable `verificationToken`; new QR codes
   and links carry `&t={TOKEN}` and resolve through
   `publicBiltyVerificationTokens/{TOKEN}` (public `get`, owner-only
   `list`, same non-PII field allowlist and branch write checks; the token
   is never stored inside the document). Legacy
   `publicBiltyVerifications/{BILTY_NO}` docs and number-only lookup remain
   so already-printed QR codes keep working, with client friction on
   manual number lookup (8 attempts / 10 minutes per device; QR/token
   links unthrottled).
   - Follow-ups (not in this PR): teach the company website verifier
     (`warraichgoods.eu.cc`) to resolve `&t=` tokens, then retire legacy
     number-keyed public docs (or require a second factor such as phone
     last-4) once printed legacy QR codes age out. Until then, sequential
     legacy numbers remain enumerable by direct Firestore calls — App Check
     enforcement (step 3) is the main mitigation.

## Deploy order after approval

1. Merge the PR (only with Zahdan's approval).
2. Deploy `firestore.rules` to the `warraich-goods` Firebase project
   (Console → Firestore → Rules, or Firebase CLI) and verify in the Rules
   Playground: unauthenticated deletion create = deny; verified self
   deletion create = allow; Creator read of another user's
   `users/{uid}` = deny; token doc get = allow, list = deny.
3. Complete the App Check console step above in monitor mode before
   enforcing.
4. Smoke-test: guest mode opens without login; verified owner sees bilty/
   Adda/Munshi; cached-email-only device sees guest mode; new bilty QR
   contains `&t=` and verifies; old bilty number still verifies.
