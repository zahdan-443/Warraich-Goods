# Munshi Phase 4 — Daily Work (offline-first)

Deterministic daily-work tools inside Munshi (owner-only, as before). Pure
logic lives in `src/munshi/phase4.ts`; the UI is
`src/components/munshi/DailyWorkPanel.tsx`, shown in the Desk **Briefings &
Sync** tab. **No Gemini or network call is made in this phase** — an optional
online polish step can be layered on later and would be labelled as such.

## What it does

- **Morning briefing / evening closing** (`buildDailyBriefing`, green):
  today/tomorrow pickups (head-office + branch registers), open / delivered /
  pending orders, advance still to collect, balance pending on delivered
  orders, overdue/reminder parties, receivables, document expiries (expired
  or within 30 days), open tasks/due reminders, and road status text when
  cached — otherwise an explicit "confirm with NHMP 130" fallback. Output is
  structured sections plus a summary text in English, Urdu, or Roman Urdu.
  `generateLocalBriefing` (offline engine) now appends these sections, so
  chat briefings and the Desk buttons share the same numbers.
- **Backhaul matcher** (`matchBackhaul`, yellow): enter the empty-vehicle
  city (and optional capacity in tons). Open head-office orders, branch
  orders, and party contacts whose destination is Samundri or a nearby named
  city (Faisalabad, Gojra, Tandlianwala, Dijkot, Rajana, Kamalia,
  Mamun Kanjan, مرید والا, Kanjwani, کھدر والا) and whose pickup matches the
  empty city are scored with plain-language reasons (destination, pickup,
  date, capacity fit, freight, overdue party). Each match carries a Roman
  Urdu outreach draft. Internal radius shorthand is never used in output.
- **Party follow-up radar** (`partyFollowupRadar`, yellow): ranks parties by
  overdue days, reminder due, receivable balance (from khata), and last
  freight, with a Roman Urdu draft per party (including a polite balance
  line when money is owed).
- **Rate & khata guardian** (`rateKhataGuardian`, green, read-only): alerts
  for missing advance, advance below 20% of freight, balance pending on
  delivered orders, receivable parties, duplicate expenses (same
  date + amount + category), and unusual expenses (over 3× the category
  median, only when at least 4 expenses exist in that category). It never
  mutates anything.
- **Document & quality watch** (`documentQualityWatch`, green, read-only):
  vehicle registration / route permit / fitness and driver licence expiries
  (expired or within 30 days), plus open orders missing party phone, vehicle,
  driver, goods, or freight.

## Permissions

| Level | Meaning in Phase 4 |
| --- | --- |
| Green | Read-only generation/alerts. Safe to run in-app any time. |
| Yellow | Drafts only (backhaul outreach, party follow-up). A draft is queued into the Approval Desk as a pending `customer_followup` item with its `sourceJobId`, and an audit entry records that nothing was sent. The owner approves/edits/rejects there; sending remains a manual owner action. |
| Red | Blocked outright: sending customer messages without approval, editing/deleting khata entries, bills or expenses, changing rates or marking balances paid, deleting orders/bilties/contacts, publishing anything public from daily-work data. The guardian returns this blocked list explicitly. |

## Jobs registry & schedule design

`DEFAULT_MUNSHI_JOBS` now marks the morning, evening, party follow-up, and
document-watch jobs `runnerReady: true` (in-app generation), and adds
`job_backhaul_matcher` (yellow, 10:30 PKT) and `job_rate_khata_guardian`
(green, 20:30 PKT). **All jobs stay `enabled: false` by default** — the owner
enables them in Jobs & Approvals.

Honest scheduling note: there is **no backend scheduler** for private Munshi
data in this phase. The schedule times are the intended daily rhythm recorded
in the registry; generation happens **in-app when Munshi opens or on demand**
via the Daily Work buttons. (The public road-conditions job is separate: its
GitHub Actions runner uses keyless Workload Identity login, now active.)
Yellow jobs can never auto-run (`canMunshiJobAutoRun` requires green), so
drafts always wait for the owner.

## How to use

1. Open Munshi → Desk → **Briefings & Sync**.
2. Tap **Generate Morning Briefing** or **Generate Evening Closing**; the
   briefing is saved to the briefings list below and audited.
3. For backhaul, type the empty city (+ capacity), tap **Find Loads**, review
   scores/reasons, and **Queue Draft for Approval** on a match.
4. Review the party radar, guardian alerts, and document watch; queue any
   follow-up draft the same way.
5. Decide queued drafts in **Jobs & Approvals** (approve / edit / reject).
   Nothing is sent automatically at any step.

## Limitations

- Data is only as complete as what is stored locally/synced (orders, party
  contacts, khata snapshot, branch registers, vehicles, drivers). Missing
  expiry dates or phone numbers simply produce no alert / a missing-field
  alert.
- Backhaul matching is name-based (exact/contains city match), not
  distance-based; a nearby-but-differently-named pickup town will not match
  unless the empty city text matches it.
- Weight parsing for capacity fit assumes tonnes when the unit is unstated;
  kg and mann are converted.
- Advance-pending in the briefing is the plain uncovered freight on open
  orders; the guardian's 20% rule is the actionable alert.
- No background/push scheduling and no Gemini polishing in this phase.
