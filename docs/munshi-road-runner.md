# Munshi Road Runner — Phase 2A

Official NHMP road status for the public road page, with no daily editing.

## What it does

- GitHub Actions schedule `0 2,6,14 * * *` UTC = **07:00, 11:00, 19:00 PKT**
  (`.github/workflows/munshi-road-runner.yml`), plus manual dispatch.
- Runs `scripts/munshi-road-runner.ts` (deterministic parser, **no Gemini**).
- Reads the official NHMP Travel Advisory JSON gateway
  (`https://130.nhmp.gov.pk/api/v1/advisories`, the same read-only feed the
  public https://nhmp.gov.pk/travel-advisory page loads; cursor-paginated,
  capped at 4 pages × 50, 3 attempts with backoff on network/429/5xx).
- Priority roads: **M-3, M-4 first**, then M-2, M-5, M-1, N-5. The worst
  status on the highest-priority road becomes the headline of the single
  Phase 1 public document `publicRoadConditions/current`
  (schema/allowlist in `src/munshi/foundation.ts`, mirrored in
  `firestore.rules`: public `get` only, no public list/write).
- METAR visibility (OPFA/OPLA/OPMT) and Geo News headlines are fetched as
  **context only** for the audit log / approval draft. They are labelled
  fog-risk / news, never official closure, and never enter the public
  document.
- Duplicate/no-change: if the same official update is already published
  and still fresh, the public document is not rewritten.
- Stale: an active closure/restriction is stale 90 minutes after
  `lastVerifiedAt` (Phase 1 rule); `expiresAt` also caps freshness.
- Fail-safe: unreadable/conflicting/incomplete NHMP data, or a source
  failure (including the gateway answering non-JSON "Access Denied" to
  some non-browser clients), **never** overwrites the public document with
  a guess. The old document goes stale, the Munshi job is marked `error`,
  an audit entry is written, and one Approval Desk draft per day/reason is
  created under `creatorMunshi/approvals/items/`.
- Every run records job status (`creatorMunshi/jobs/items/job_road_conditions`:
  last run, last result, ready/error/paused) and an audit entry
  (`creatorMunshi/audit/items/`), so Munshi shows last run/status/source.
- Owner pause wins: if Zahdan pauses the Road job in Munshi
  (`enabled=false` synced), scheduled runs skip publishing until re-enabled.

## Why GitHub Actions + service account (evidence, 29 Dec 2026)

- No scheduled workflow existed; CI/deploy/APK workflows only.
- Express server exists (`server.ts`, Munshi routes) and CORS allows
  `*.run.app`, and a `VITE_MUNSHI_API_BASE` secret name exists, but the
  repo contains no deployed backend URL, scheduler, or protected job
  endpoint to trigger — so there is no verified always-on backend.
- Firebase project is `warraich-goods` (per `AGENTS.md`); no
  `firebase.json`/functions/scheduled-functions setup in the repo, and no
  evidence of a billing plan suitable for scheduled Cloud Functions.
- Therefore: free GitHub Actions schedule + Firestore REST with a
  service-account secret. No new dependency, no paid service.

## Activation — Zahdan's steps (nothing is live until all are done)

1. **Merge** the Phase 2A PR (scheduled workflows only run from the
   default branch).
2. **Publish Firestore rules**: Firebase Console → Firestore Database →
   Rules → paste the repo `firestore.rules` (keep the old rules copy for
   rollback) → Publish. This includes Phase 1 `publicRoadConditions/current`
   public-get-only. (Admin/service-account writes bypass rules, but the
   website's public read needs this publish.)
3. **Create a dedicated service account**: Google Cloud Console → IAM &
   Admin → Service Accounts → Create (e.g. `munshi-road-runner`) → grant
   the minimum Firestore write role available (Cloud Datastore User).
   Note honestly: that role can write Firestore data beyond the road
   document; keep the key only in the GitHub secret, never in code/chat,
   and rotate/delete it if ever exposed. Create a JSON key.
4. **Add the GitHub secret**: repo → Settings → Secrets and variables →
   Actions → New repository secret named exactly
   `FIREBASE_SERVICE_ACCOUNT_JSON`, value = the whole JSON key file.
   Optional: `FIREBASE_PROJECT_ID` is not needed (project id is read from
   the key; the workflow also passes the existing
   `VITE_FIREBASE_PROJECT_ID` secret if set).
5. **Test safely**: Actions → "Munshi Road Runner (NHMP)" → Run workflow
   with dry run = true (fetches NHMP, writes nothing). Then run once with
   dry run = false and check Munshi Jobs last result + the public document.
6. If the Road job was paused in Munshi, **enable it** there; otherwise the
   first scheduled run records it enabled.

Until steps 1–4 are done the workflow either does not exist on the default
branch or skips with a warning. **Auto-updates are not live yet.**

## Known limit: NHMP gateway access

On 29 Dec 2026 the gateway returned structured JSON to a browser fetch
but an HTML "Access Denied" page to a direct curl from the build
environment. GitHub-hosted runners may or may not be accepted. If they are
blocked, every run fails safe (stale + Approval Desk draft + error status)
and publishes nothing false; the fix then is an owner-approved alternate
official source/route, not scraping around the block.

## Rollback

- Pause the Road job in Munshi, or disable the workflow in GitHub Actions,
  or delete the `FIREBASE_SERVICE_ACCOUNT_JSON` secret — any one stops
  publishing. The public document then simply goes stale.
- Revert the PR merge to remove runner code/workflow. Firestore rules can
  be re-published from the saved old copy.
