# MVP status (2026-11-26)

A short, honest picture of where the Vermieter-Toolkit stands. Details: `TASKS.md`, open
questions: `HUMAN_QUEUE.md`, legal rules: `docs/LEGAL_RULES.md`.

## What works

- **Objects and units**: address, units with living area and optional MEA, the sender address for
  the letter (needed for the PDF).
- **Tenancies**: tenant names, start/end, person counts and advance payments that change over time,
  own use, the lease's allocatable categories, a new address after moving out.
- **Statement wizard (8 steps)**: object → tenancies → costs → heating → advance payments → review →
  result → PDF.
  - Costs per § 2 BetrKV category with help texts, keys: area, persons, units, MEA, consumption,
    custom ratio, direct assignment; § 35a labour costs.
  - Heating: the provider's per-tenant amounts, or a manual split (consumption % + area).
  - Advance payments: contract amounts per month (pro rata by days) or the amount actually received.
  - Review: errors block finalising, warnings need a tick; links to where each problem is fixed.
  - Result per tenant with a "Rechenweg" for every line.
  - PDF per tenant (in the browser, no upload): every cost row with total, key, basis and
    calculation (LR-04), result, optional § 35a table and objection note, the disclaimer and a page
    number on every page, "ENTWURF" watermark on drafts. Letter date and texts are editable, also
    after finalising.
- **Last year's cost items** can be copied into a new statement (amounts and yearly values start at 0).
- **Final statements** are frozen (snapshot of object and tenancies); corrections via
  "Als Kopie neu bearbeiten".
- **Demo mode**, **backup/restore** (JSON file), **offline / installable** (PWA), **About page**.
- **Privacy**: no backend, no telemetry; an e2e test checks that the demo wizard and PDF creation
  make no request to another host. Works offline.

## Quality

- 499 unit/property tests, 36 end-to-end tests (incl. offline, keyboard-only, axe accessibility
  scan of every page). Core coverage ≈ 97.8 % statements, 93 % branches, enforced in `npm run check`.
- 10 golden cases checked against an independent reference implementation (`tests/reference/`).
- Two independent review rounds (Phase 3, MVP); all High findings fixed.

## Not yet confirmed (blocks real use)

- **All 16 legal rules are `VERIFY`.** The app shows "Regel noch nicht geprüft" wherever one is used.
  Please work through HUMAN_QUEUE #1 (and #2, #3, #5, #6, #8, #10, #11, #14).
- **All golden cases have `verifiedByHuman: false`** (HUMAN_QUEUE #7).
- Help texts per category (#13) and the PDF layout (#15) need your eyes.

## Known limitations

- Invoice periods that differ from the billing period are not pro-rated (T-22.13b, needs LR-16 / #11).
- Consumption values must be whole numbers (T-43c); no interim meter reading on tenant change in the
  heating form (T-44b, the calculation core supports it).
- Open review items, e.g. payment paragraph with due date and bank details (T-54.9), DIN 5008
  window-envelope layout (T-54.19), "download all PDFs" (T-54.21), full licence notices (T-54.25),
  confirmation before final PDFs while rules are unverified (T-54.29). See TASKS.md T-54.x.
- No WEG Hausgeld import, CO₂ split, deposits or rent ledger yet (Phase 5).
