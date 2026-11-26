# NIGHT_LOG — one entry per session, newest at the bottom

Format: see CLAUDE.md §8.

## 2026-11-25 ~03:15–04:30
Done: T-00/T-01/T-02 scaffold (Vite 8, React 19, TS strict, ESLint boundary for src/core, Vitest + fast-check, pre-commit hook running npm run check)
Done: T-10–T-21 core: Cents money, ISO dates (BGB month periods), largest-remainder allocation, zod domain, occupancy (vacancy, own use), weights, cost allocation, advances, statement with money-conservation invariant, validation engine, golden cases 01–10 against an independent day-by-day reference
Done: T-30–T-32 storage: Dexie repository with validation on read/write, JSON backup export/import, demo data (Musterstraße 1)
Done: T-22 phase review by a fresh subagent → 18 tasks; finished T-22.1/.2/.3/.5/.6/.7/.8/.9/.10/.14/.16/.17/.18 (heatingSplit key, own use, unique ids, deadline reading, Nr. 15 by period, received advances per statement, late Nachzahlung flag, more plausibility checks, rule list)
Done: scripts/run-night.ps1 fixed (prompt via stdin, ntfy topic fallback, back-off); statute evidence for 10 LEGAL_RULES entries, new VERIFY rules LR-14, LR-15
Blocked: T-03 needs you (→ HUMAN_QUEUE #4)
Tests: 322 passing, coverage of src/core: 99.0 % statements, 95.6 % branches
Notes for Wakom: Project lives in the Claude session folder, not Documents (folder access was declined) → HUMAN_QUEUE #4.
All LEGAL_RULES stay VERIFY; golden files stay verifiedByHuman: false (→ #7). Please read #5 (deadline reading) and #6 (Soll vs Ist advances) first — they change money on the statement.
Late statements only warn, they do not cap the Nachzahlung (→ #8). "Task" vs "Agent" in settings (→ #9).
Next up: T-22.4 (lease-agreed categories per tenancy), T-22.10b, T-22.11, T-22.12, T-22.13, T-22.15, then Phase 3 UI (T-40)

## 2026-11-25 ~10:10–10:25
Done: T-22.4 lease-agreed categories per tenancy (non-agreed shares go to the landlord, never to other tenants); golden case 11 with hand-calculated totals
Done: T-22.15 readable validation messages (names instead of ids, key-specific texts; "not agreed in lease" is now a warning)
Blocked: none new. Open questions: HUMAN_QUEUE #1–#10 (new: #10 MEA sum severity)
Tests: 334 passing, coverage of src/core: 98.68 % statements, 94.92 % branches
Notes for Wakom: Project moved from the session folder to Documents\vermieter-toolkit-app (Documents\vermieter-toolkit is still the untouched starter kit).
Next up: T-22.10b, T-22.11, T-22.12, T-22.13, then Phase 3 UI (T-40)

## 2026-11-25 ~10:24–10:40
Done: moved project to Documents\vermieter-toolkit-app; restored .git and node_modules (pre-commit hook active again)
Done: T-22.10b LR-09 labour split in the reference + golden case 12; T-22.13a consumption readings per tenancy (§ 9b HeizkostenV)
Done: T-22.12 readable key basis per line (lineBasis.ts) + landlord/recipient addresses + statement date
Done: T-22.11 golden case 13 (non-calendar, across 29.02.) with hand-pinned totals; weights + validation property tests
Done: T-40 app shell (HashRouter, wizard skeleton, About/privacy, design tokens) + npm run e2e with 5 Playwright tests incl. a no-foreign-requests check
Blocked: T-22.13b invoice-period pro-rata — needs LR-16 (→ HUMAN_QUEUE #11)
Tests: 365 unit/property + 5 e2e passing, coverage of src/core: 97.06 % statements, 93.03 % branches
Notes for Wakom: .claude/settings.json was not copied by the move and is not restored (→ #12). New legal rule LR-16 is from memory, marked VERIFY (→ #11).
Next up: T-41 Objekt & Einheiten screens, T-42 Mietverhältnisse, T-43 Kosten erfassen

## 2026-11-26 ~01:00–01:16
Done: T-41 Objekt & Einheiten screens (list, create/edit with units and landlord address, confirmed delete); strict German area parsing (core/area.ts)
Done: T-42a Mietverhältnisse screens (per-unit list, form with person-count and advance history, own use); repository now rejects overlapping tenancies in a unit
Done: T-42b lease-category checklist and forwarding address in the tenancy form (closes T-22.4b)
Blocked: T-22.13b still waits for LR-16 (→ HUMAN_QUEUE #11)
Tests: 398 unit/property + 12 e2e passing, coverage of src/core: 97.12 % statements, 93.01 % branches
Notes for Wakom: Two property e2e selectors were made exact because a new link also contained "Musterhaus" (test intent unchanged). No new dependencies.
Next up: T-43 Kosten erfassen (needs statement-draft selection: property + period), then T-44–T-48

## 2026-11-26 ~01:20–02:00
Done: T-43a statement drafts (Neue Abrechnung: property + period), list under "Abrechnungen", wizard bound to a draft (/abrechnung/:id/:step) with property and tenancy summaries
Done: T-43b cost items: add/edit/delete, help text per § 2 BetrKV category (paraphrased from the statute), key incl. per-unit values, lease flag, § 35a part, live per-item hints
Done: T-44 Heizkosten: provider result per tenant (+ landlord row, sum checked against the total) or manual split (consumption % + area)
Done: T-44c Vorauszahlungen & Zahlungen: Soll per tenancy with month breakdown, optional amount actually received
Done: T-45 Prüfung (errors block, warnings need a checkbox, finalise asks once more); T-46 Ergebnis with "Rechenweg anzeigen"; T-47 "Regel noch nicht geprüft" warnings; T-48 demo mode (adds the sample next to own data, removable)
Blocked: T-22.13b (→ HUMAN_QUEUE #11), T-03 needs you
Tests: 436 unit/property + 20 e2e passing, coverage of src/core: 97.05 % statements, 92.97 % branches
Notes for Wakom: Please read the category help texts (→ #13). Finalising a statement is permanent; a "correct as copy" feature is queued (T-45b). One e2e run failed 4 tests once right after a screenshot run and passed in 3 reruns; I suspect machine load, will watch. Phase 3 review subagent is running (T-49).
Next up: T-49 findings → tasks, then Phase 4 (PDF)

## 2026-11-26 ~02:00–03:30
Done: T-49.1–T-49.21 Phase 3 review fixes: frozen final statements, tenancy-delete warning, provider result missing a tenant = error, return-to-wizard links (?zurueck=), rule markers on the cost form, Nr. 6/15 help re-read from the statute, Ergebnis lists blocking problems, tenancy-form warnings, focus handling in forms and dialogs, darker focus outline, 4 new e2e scenarios
Done: T-50b PDF per tenant in step 8 (pdfmake, loaded only on demand; disclaimer + page number in every footer; ENTWURF watermark on drafts; letter date stored on the draft and set on finalising)
Done: T-52a About page (open rule count, backup link, licences); T-52b installable offline PWA (vite-plugin-pwa), offline PDF creation tested
Blocked: T-22.13b (→ HUMAN_QUEUE #11), T-03 needs you
Tests: 477 unit/property + 31 e2e passing, coverage of src/core: 97.46 % statements, 93.47 % branches
Notes for Wakom: New dependencies: pdfmake (runtime, MIT) and vite-plugin-pwa (dev, MIT); reasons in the commit messages. Please look at one demo PDF (→ #15). The e2e run now also builds the app once for the offline test (adds ~10 s).
Next up: T-50c (objection-period line opt-in), T-51 cover letter, T-53 accessibility pass, T-54 MVP review

## 2026-11-26 ~03:30–04:30
Done: T-50c objection-period note opt-in (LR-13); T-51 editable letter (salutation, intro, closing, optional § 35a table); T-53 axe-core scan of every page (no violations); T-45b "Als Kopie neu bearbeiten" for final statements; T-49.21 focus return after dialogs
Done: T-54 MVP review (fresh subagent) → 30 tasks T-54.1–30. Fixed: all 3 High (missing sender now blocks finalising; manual heating split shows both part calculations; letter date/texts editable after finalising) and T-54.6/.7/.8/.10/.13/.14/.16/.17/.20/.22/.23/.24/.26/.27/.28/.30
Fixed bug: after finalising, the wizard page still showed "Entwurf löschen" until navigating away
Blocked: T-22.13b (→ #11), T-03 needs you
Tests: 496 unit/property + 36 e2e passing, coverage of src/core: ~97.8 % statements, 93.3 % branches (now enforced in npm run check)
Notes for Wakom: New dev dependency @axe-core/playwright (MPL-2.0). New Prüfung checks: missing sender = error; no recorded lease categories = warning (the demo leases now record all categories). One e2e run failed once under load and passed in 3 reruns.
Next up: T-54.4/.5 (plainer key text, rounding note), T-54.9 payment paragraph, T-54.11/.12 PDF content tests, T-55 MVP_STATUS.md

## 2026-11-26 ~04:30–04:50
Done: T-54.4/.5/.9/.11/.12/.18/.21/.29 and T-55 MVP_STATUS.md (committed in the previous stretch)
Done: T-43d copy last year's cost items into an empty statement (amounts and yearly values start at 0)
Done: T-54.25 + T-52c full third-party notices (public/THIRD_PARTY_NOTICES.txt, `npm run notices`); Roboto is SIL OFL 1.1 per the font file itself, About page corrected
Done: T-54.15 § 35a labour on provider heating labelled "anteilig nach Ihrem Heizkostenbetrag"
Done: T-54.19 DIN 5008 form B window-envelope layout with fold/punch marks → all T-54 findings done
Done: T-44b interim reading on tenant change: core key option (readings part + area part, LR-07/LR-12) with reference, golden case 14 (hand-calculated) and the third heating-form method
Blocked: T-22.13b (→ #11), T-03 needs you
Tests: 535 unit/property + 39 e2e passing, coverage of src/core: 98.4 % statements, 94.0 % branches
Notes for Wakom: Please test-print one PDF in a window envelope (→ #16). New golden case 14 (interim reading) belongs to #7. The scenarios e2e flaked once under load again and passed on rerun.
Next up: T-43c decimal consumption values, Phase 5 (T-60 onward)
