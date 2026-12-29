# Munshi Road Runner — Phase 2A + reported fallback

Official NHMP road status for the public road page, with no daily editing.
When the NHMP gateway blocks the runner (HTTP 403 from GitHub Actions,
confirmed 29 Dec 2026), a free corroborated-news fallback can publish a
clearly labelled **reported (not official)** update instead of leaving
the page stale — see "Reported fallback" below. Munshi runs itself on
the schedule; nobody checks or edits it daily.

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
- METAR visibility (OPFA/OPLA/OPMT) is fetched as **context only** for
  the audit log / approval draft, labelled fog-risk, never official
  closure, and never enters the public document. Geo News headlines are
  context in the same way, and additionally one of the two reported-
  fallback sources below.
- Duplicate/no-change: if the same official update is already published
  and still fresh, the public document is not rewritten.
- Stale: an active closure/restriction is stale 90 minutes after
  `lastVerifiedAt` (Phase 1 rule); `expiresAt` also caps freshness.
- Fail-safe: unreadable/conflicting/incomplete NHMP data, or a source
  failure (including the gateway answering HTTP 403 / non-JSON "Access
  Denied" to non-browser clients), first tries the reported fallback.
  If that cannot corroborate, the public document is **never**
  overwritten with a guess: the old document goes stale, the Munshi job
  is marked `error`, an audit entry is written, and one Approval Desk
  draft per day/reason is created under `creatorMunshi/approvals/items/`,
  including why the fallback did not publish (single-source, stale, or
  disagreeing reports).
- Every run records job status (`creatorMunshi/jobs/items/job_road_conditions`:
  last run, last result, ready/error/paused) and an audit entry
  (`creatorMunshi/audit/items/`), so Munshi shows last run/status/source.
- Owner pause wins: if Zahdan pauses the Road job in Munshi
  (`enabled=false` synced), scheduled runs skip publishing until re-enabled.

## Reported fallback (free, no Gemini, no NHMP bypass)

Runs only when NHMP direct fails or its data is uncertain. Sources, both
free RSS, fetched by the runner itself:

- **Bing News RSS** (`bing.com/news/search?q=...&format=rss`) for four
  fixed queries (M-3, M-4, general closure, reopening). Each item's
  publisher comes from `<News:Source>`; the real publisher URL is
  unwrapped from Bing's redirect link. Note: Bing's RSS terms restrict
  use to personal, non-commercial RSS aggregation — owner accepted this
  free source for the fallback; keep the volume at the scheduled
  3 runs/day and revisit if Bing objects or blocks.
- **Geo News RSS** (`geo.tv/rss/1/1`, the existing advisory source in
  `src/utils/motorwayAdvisory.ts`), counted as publisher "Geo News"
  (a Geo item also seen via Bing counts once).

Exact publish rules — all must hold, otherwise nothing is published:

1. **>=2 independent publishers** (distinct publisher names; the same
   publisher twice counts once) report the **same priority motorway**
   (M-3/M-4/M-2/M-5/M-1/N-5), the **same named section** (e.g. "Lahore
   to Sheikhupura", either direction, or explicit "entire motorway"),
   and the **same status** (closed or open/reopened). A claim needs an
   unambiguous closed/open verb in the same clause; mixed or negated
   wording is ignored.
2. Every corroborating report is **fresh: published <=3 hours** before
   the run (and not future-dated). Stale reports are ignored.
3. **No fresh opposing report** for the same motorway + section. Any
   disagreement (closed vs open) blocks publishing either side.
4. NHMP-attributed corroboration (reports naming NHMP / Motorway
   Police) is preferred when several groups qualify; then M-3/M-4
   priority, closed before open, newest first.
5. **Open is never inferred from absence of news.** "All other
   motorways open" never publishes an open status for a specific road
   by itself; it is only quoted as extra context on a corroborated
   closure when >=2 publishers explicitly said it.

Published reported document (`publicRoadConditions/current`):

- `sourceType: "reported"` (official NHMP documents carry
  `sourceType: "official"`; pre-fallback documents have no field).
- `headline`: "Reported (not official): M-3 closed, Lahore to
  Sheikhupura (as reported) — confirm NHMP 130 before dispatch".
  Schema validation rejects a reported update whose headline lacks
  "reported", "not official", or "130".
- `reportedSources`: 2-5 entries `{name, url, publishedAt}` — publisher
  links and report times. `sourceName` lists the publishers with
  "(not official NHMP)"; `sourceUrl` is the newest report;
  `officialAt` carries the latest report time for reported updates.
- `expiresAt` = oldest corroborating report + 3 hours, so a reported
  update goes stale at most 3 hours after it was verified (the 90-minute
  active-event stale rule also still applies). Schema validation
  rejects reported sources older than 3 hours at verification and
  expiry beyond 3 hours.
- Private fields are still rejected everywhere, including inside
  `reportedSources` entries. `firestore.rules` allowlist mirrors the
  new fields and requires headline + 2-5 sources for reported writes
  (shape only; freshness/distinctness are enforced by runner + schema
  validation, and service-account writes bypass rules anyway).

Known limits: news RSS often lags or repeats old stories, so many runs
will correctly publish nothing and stay stale + draft. Section names
must match across publishers after normalisation; differently-worded
sections will not corroborate. That conservatism is intentional.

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

Status after Phase 2A activation (29 Dec 2026): PR #23 merged, rules
published, `FIREBASE_SERVICE_ACCOUNT_JSON` secret added, dry-run
succeeded as a workflow but the NHMP gateway returned HTTP 403 to the
GitHub runner, so official auto-updates are not live yet — the public
document stayed unchanged/stale. For the reported-fallback PR, after
merge Zahdan must additionally: (1) publish the updated
`firestore.rules` (new `sourceType`/`headline`/`reportedSources`
allowlist) in Firebase Console, keeping the old copy for rollback;
(2) run the workflow once with dry run = true and read the outcome;
(3) approve one real run (dry run = false) and check Munshi Jobs +
the public document before trusting the schedule. Until that PR is
merged and those steps are done: **Auto-updates are not live yet.**

## Known limit: NHMP gateway access

On 29 Dec 2026 the gateway returned structured JSON to a browser fetch
but HTTP 403 / an HTML "Access Denied" page to non-browser clients,
including the GitHub Actions runner. The runner does not scrape around
the block. Instead it tries the reported fallback above; if that cannot
corroborate, the run fails safe (stale + Approval Desk draft + error
status) and publishes nothing false. If NHMP later accepts the runner,
official data automatically wins again because NHMP is always tried
first.

## Rollback

- Pause the Road job in Munshi, or disable the workflow in GitHub Actions,
  or delete the `FIREBASE_SERVICE_ACCOUNT_JSON` secret — any one stops
  publishing. The public document then simply goes stale.
- Revert the PR merge to remove runner code/workflow. Firestore rules can
  be re-published from the saved old copy.
