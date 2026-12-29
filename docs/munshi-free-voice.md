# Munshi Free Voice (Phase 3)

Free Urdu / Roman Urdu / English voice for Munshi. No Gemini credit for daily
business commands; Gemini only for complex, web-search, or low-confidence work,
and the UI labels it **“Gemini · uses credit”** before it runs.

## How it works
- **Ear:** device/browser speech recognition (`ur-PK` / `en-PK`). Tap mic,
  speak, transcript appears live in the composer and stays **editable** —
  nothing is sent until you tap Send.
- **Brain:** offline engine first (orders, tasks, notes, khata, party
  follow-up, briefing, road cache, bilty/order/reminder/expense draft cards).
  Spoken amounts parse in Urdu/Roman/English: “do lakh pachaas hazar”,
  “پچاس ہزار”, “2.5 lakh”, “85k”.
- **Mouth:** free system text-to-speech, local `ur-PK` voice preferred.
  Auto-speak toggle is remembered; **Stop voice** interrupts instantly.
- **Safety:** money, bilty and customer-message actions are read back
  (amount/phone) and need a **tap on the confirmation card** — voice alone
  never saves, finalises a bilty, or sends a message.
- **Offline draft queue:** a complex request made with no network is queued
  on-device instead of failing; the composer shows the queued count.
- Badge shows Online/Offline plus the route: `Offline · Free`,
  `Offline draft · Free`, or `Gemini · uses credit`.

## Honest limitations
- Recognition quality depends on the phone/browser. Chrome/Android speech
  recognition may use the network unless an Urdu offline language pack is
  installed on the phone; this PR does **not** bundle a downloadable model.
- Free offline voice handles business commands well; it is not full
  conversational AI for every general question — that stays Gemini/online.
- TTS voice quality depends on installed system voices.

## Zahdan phone test checklist (5 minutes)
1. Open Munshi (web link + Android app), choose **Roman Urdu**, tap mic:
   “open orders batao” → transcript editable → Send → offline reply, no credit badge.
2. “order banao Samundri se Lahore kiraya do lakh advance pachaas hazar” →
   card shows PKR 200,000 / read-back; do **not** confirm unless correct.
3. Urdu: “کرایہ پچاس ہزار” in a bilty/order command → amount reads 50,000.
4. “tasks batao”, “notes batao”, “party follow up batao”, “M-3 road status batao”.
5. Turn on airplane mode: repeat 1–4. Note which commands still recognise
   speech offline (this tells us if an Urdu offline pack/model is needed).
6. Auto-speak on: reply is spoken; tap **Stop voice** mid-reply.
7. Ask a complex question online (“draft a letter…”) → badge must say
   Gemini · uses credit before answering.
8. Report: which city/vehicle/party names or numbers were misheard.
