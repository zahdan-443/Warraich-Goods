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

## Why GitHub Actions + keyless login (evidence, 29 Dec 2026)

- No scheduled workflow existed; CI/deploy/APK workflows only.
- Express server exists (`server.ts`, Munshi routes) and CORS allows
  `*.run.app`, and a `VITE_MUNSHI_API_BASE` secret name exists, but the
  repo contains no deployed backend URL, scheduler, or protected job
  endpoint to trigger — so there is no verified always-on backend.
- Firebase project is `warraich-goods` (per `AGENTS.md`); no
  `firebase.json`/functions/scheduled-functions setup in the repo, and no
  evidence of a billing plan suitable for scheduled Cloud Functions.
- Therefore: free GitHub Actions schedule + Firestore REST. Login is
  **keyless**: GitHub OIDC -> Google Workload Identity Federation ->
  short-lived access token for the dedicated `munshi-road-runner`
  service account (Cloud Datastore User only). No service-account JSON
  key is created, downloaded, pasted, or stored anywhere. (The earlier
  JSON-secret attempt failed on 29 Dec 2026 because only part of the
  key was pasted; keyless login removes that whole failure class.)

## Activation — keyless trust setup (nothing is live until all are done)

1. **Merge** this PR (scheduled workflows only run from the default
   branch). Firestore rules with the reported-fallback allowlist were
   already published live on 29 Dec 2026.
2. **Google Cloud** (project `warraich-goods`, IAM & Admin -> Workload
   Identity Federation): create pool `github` and OIDC provider
   `github-actions` with issuer `https://token.actions.githubusercontent.com`,
   attribute mapping `google.subject=assertion.sub` and
   `attribute.repository=assertion.repository`, and attribute condition
   `assertion.repository == 'zahdan-443/Warraich-Goods'` so only this
   repository can use the trust.
3. **Service account impersonation**: grant
   `roles/iam.workloadIdentityUser` on
   `munshi-road-runner@warraich-goods.iam.gserviceaccount.com` to
   principalSet
   `principalSet://iam.googleapis.com/projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/attribute.repository/zahdan-443/Warraich-Goods`.
   The service account keeps only its existing Cloud Datastore User
   role. Note honestly: that role can write Firestore data beyond the
   road document; the trust condition above is what limits who can act
   as it.
4. **GitHub repository variables** (Settings -> Secrets and variables
   -> Actions -> **Variables**, not secrets):
   - `GCP_WORKLOAD_IDENTITY_PROVIDER` =
     `projects/<PROJECT_NUMBER>/locations/global/workloadIdentityPools/github/providers/github-actions`
   - `GCP_SERVICE_ACCOUNT` =
     `munshi-road-runner@warraich-goods.iam.gserviceaccount.com`
5. **Test safely**: Actions -> "Munshi Road Runner (NHMP)" -> Run
   workflow with dry run = true (fetches NHMP, writes nothing, needs no
   credentials). Then run once with dry run = false and check Munshi
   Jobs last result + the public document + the live road page.
6. If the Road job was paused in Munshi, **enable it** there; otherwise
   the first scheduled run records it enabled.
7. **Clean up the old key**: after the first verified real run, delete
   the `FIREBASE_SERVICE_ACCOUNT_JSON` GitHub secret and delete the
   JSON key(s) on the `munshi-road-runner` service account in Google
   Cloud, so no downloadable credential remains.

Status (29 Dec 2026): PR #23 + reported-fallback PR #24 + website
PR #8 merged/deployed; updated rules published; dry-runs pass
fail-safe (NHMP 403, stale news ignored, nothing false published);
the one approved real run failed on the malformed JSON secret and
wrote nothing. Until this keyless PR is merged, the trust above is
configured, and one real run is verified: **Auto-updates are not live yet.** The schedule itself (07:00/11:00/19:00 PKT) is already on the
default branch and skips with a warning while credentials are absent.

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
  or remove the `GCP_WORKLOAD_IDENTITY_PROVIDER` variable / disable
  the Workload Identity provider — any one stops publishing. The public document then simply goes stale.
- Revert the PR merge to remove runner code/workflow. Firestore rules can
  be re-published from the saved old copy.
