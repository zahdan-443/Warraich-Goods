# Munshi Phase 5 — Growth Drafts + Website Watchdog (approval-first)

Deterministic, no Gemini. Pure logic: `src/munshi/phase5.ts`; UI:
`src/components/munshi/GrowthPanel.tsx` in Desk **Briefings & Sync**.
**Nothing auto-posts, sends, edits or deletes — ever.** Every output is a
yellow draft queued in the Approval Desk with an audit entry.

## Weekly growth drafts
7 ranking themes (Goods Transport / Truck Rental / Home Shifting in
Samundri, Return Load to Samundri, Commercial Goods, Transport Company,
Samundri→Karachi/Lahore) × 8 channels: Facebook, Instagram, Threads, X,
LinkedIn, YouTube Shorts, TikTok, Google Business Profile.

Rules enforced by `validateGrowthDraft` (invalid drafts are never queued):
- Named pickup cities only (Samundri, Faisalabad, Gojra, Tandlianwala,
  Dijkot, Rajana, Kamalia, Mamun Kanjan, مرید والا, Kanjwani, کھدر والا);
  internal radius wording is banned; exact Urdu spellings required.
- Hybrid contact strategy: clean captions by default; phone/website footer
  only on Day 1/Day 7 Facebook, Threads and YouTube descriptions; WhatsApp
  number in TikTok captions only (no WhatsApp button there); X, LinkedIn
  and Google point to the WhatsApp button on https://warraichgoods.eu.cc.
- No email in captions, no prices on Google drafts.

## Website watchdog (green, read-only)
Fetches homepage, fleet, booking, road-conditions page and sitemap with a
timeout; flags HTTP errors, fetch failures, missing expected keywords,
banned public wording, and stale/missing road verification (page must keep
NHMP 130 fallback, never a guessed status). Alerts queue as
`website_change` approval drafts — Munshi never edits the live site.

## Feedback + release notes (yellow)
Paste reviews (one per line, optional `5 | text` rating) for a count /
average / theme summary plus polite reply drafts. Release changes become
English + Urdu release-note drafts. Replies are never sent automatically.

## Jobs
`job_growth_drafts` (yellow, 09:00 PKT), `job_website_watchdog` (green,
08:30 PKT), `job_feedback_summary` (yellow, 11:00 PKT) — all disabled by
default, in-app generation (no backend scheduler for private data; yellow
jobs can never auto-run).

## Limitations
Watchdog runs only when Munshi is open and online; it checks public pages
only (no Search Console/analytics). Drafts are templates — owner edits in
Approval Desk before posting manually. Feedback themes are keyword-based.
