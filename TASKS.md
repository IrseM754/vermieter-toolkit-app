# TASKS — backlog

Legend: `[ ]` open · `[~]` in progress · `[x]` done · `[B]` blocked (see HUMAN_QUEUE)
Rule: work top to bottom within the current phase; take the first `[ ]` task whose dependencies are
done. Split big tasks before starting them. Add discovered tasks at the end of the relevant phase.

## Phase 0 — Foundation (done in the kickoff session, interactive)
- [x] T-00 Scaffold Vite + React + TS strict; ESLint (incl. no-restricted-imports for src/core),
      Prettier, Vitest, fast-check; `npm run check` script; git init; first commit
- [x] T-01 Folder structure per CLAUDE.md §6; README with dev commands
- [x] T-02 Pre-commit check (simple-git-hooks or husky) running `npm run check`
- [ ] T-03 Verify headless run works: one tiny task completed by `scripts/run-night.ps1`

## Phase 1 — Core domain model & arithmetic (pure TS, heavy testing)
- [x] T-10 Money type (`Cents`), parsing/formatting German format ("1.234,56 €"), tests
- [x] T-11 Date utilities: ISO dates, inclusive day counting, overlap of intervals, leap years; tests
- [x] T-12 Largest-remainder allocation: split a cent amount by integer/fraction weights; property
      tests: sum invariant, non-negativity, proportionality within 1 cent, determinism
- [x] T-13 Domain types + zod schemas: Property, Unit, Tenancy, PersonCountPeriod, VacancyPeriod,
      AdvancePayment history, CostItem, BetrKV category enum (LR-01), DistributionKey
- [x] T-14 legal/constants.ts with LR references; `usesUnverifiedRule` mechanism
- [x] T-15 Occupancy timeline: for a period, compute per unit the day-segments with
      tenant / vacancy / person count
- [x] T-16 Weight calculation per key: area×days, persons×days, units×days, MEA×days, direct,
      custom ratio; vacancy segments assigned to landlord (LR-11)
- [x] T-17 Per-cost-item allocation to segments → to tenancies (+ landlord share)
- [x] T-18 Advance payments: sum per tenancy for the period, handling mid-period changes
- [x] T-19 Statement result per tenancy: lines, total share, advances, Nachzahlung/Guthaben;
      "Rechenweg" data structure explaining each line
- [x] T-20 Validation engine: period length (LR-02), deadline (LR-03), non-allocatable (LR-05),
      key plausibility, missing data, year-over-year jumps; severity levels error/warn/info
- [x] T-21 Reference implementation in tests/reference (independent, naive) + 10 golden cases
      covering: single unit, 3 units by area, tenant change mid-year, vacancy month, person key with
      change in persons, MEA key, direct assignment, heating amounts from provider, advance change
      mid-year, leap year
- [x] T-22 Phase 1 review subagent → turn findings into tasks (20 findings, 2026-11-25 → T-22.x)
- [x] T-22.1 [high] Money conservation: reject fixedAmounts for tenancies outside the period;
      assert tenants + landlord = included items in computeStatement; same fix in the reference
- [x] T-22.2 [high] Unique ids for units, tenancies and cost items in statementInputSchema
- [x] T-22.3 [high, LR-07] Mixed heating key (consumption % + area %); warn on pure consumption key
      for heating; tie consumptionSharePercent to the key
  - [x] T-22.3b Heating split: UI must explain the two parts in the Rechenweg (totalWeight is 0 for this key; components carry both bases)
- [x] T-22.4 [high] Lease-agreed categories per tenancy instead of one flag per cost item
  - [x] T-22.4b UI: tenancy form asks which categories the lease passes on (checklist, default = not recorded); show a hint while a tenancy has no list
- [x] T-22.5 [high, LR-11] Landlord own-use periods (Eigennutzung) with person counts
- [x] T-22.6 [med, LR-03/14] Use the earlier (conservative) deadline until LR-14 is confirmed
- [x] T-22.7 [med, LR-01] Nr. 15 cut-off dates as constants; antenna warning depends on period;
      Glasfaser-Bereitstellungsentgelt note
- [x] T-22.8 [med] Advances received per statement/period (not on the tenancy master record)
- [x] T-22.9 [med] Validate fixedAmounts: signs, parts within item total, vacant unit hint, rule refs
- [x] T-22.10 [med, LR-09] householdServicesLabour <= |amount| (validation error)
- [x] T-22.10b [med, LR-09] LR-09 labour split in the reference implementation + a golden case
- [x] T-22.11 [med] Hand-computed golden cases (>= 3, worked arithmetic) incl. non-calendar period
      across Feb-29 with mid-month advance change; widen statement property generators;
      property tests for weights and validation
- [x] T-22.12 [med, Phase 4 prereq] Readable key basis per line (m², persons, days) + landlord and
      recipient address fields + statement date
  - [x] T-22.12b Phase 4: PDF must refuse to generate without a sender address (senderAddressLines undefined) and print statementDate
- [ ] T-22.13 [med] Cost invoice period with day-based pro-rata; consumption per tenancy (split:)
  - [x] T-22.13a Consumption per tenancy (consumptionByParty key, § 9b HeizkostenV interim reading)
  - [B] T-22.13b Invoice period ≠ billing period: day-based pro-rata helper. Needs LR-16
        (Leistungs- vs Abflussprinzip) confirmed first → HUMAN_QUEUE #11
- [x] T-22.14 [med] Deadline passed: cap/flag Nachzahlung per tenancy; error for periods not yet ended
- [x] T-22.15 [low-med, UX] Rewrite validation messages (names instead of ids, grammar, key-specific
      texts); revisit MEA-sum and not-agreed severities
- [x] T-22.16 [low-med] Validations: 0-person tenancies on persons key, tenancies outside period,
      consumptionSharePercent on non-heating, YoY per category sum incl. drops
- [x] T-22.17 [low] Bound years (1900–2200) and amounts in schemas so validation never throws
- [x] T-22.18 [low] Refine collectRules (consumption → LR-06, LR-13, LR-12 only on tenant change)

## Phase 2 — Storage
- [x] T-30 Dexie schema + repository layer for all domain entities; versioned migrations
- [x] T-31 Backup export/import (JSON, zod-validated, schema version), round-trip tests
- [x] T-32 Sample-data generator (fake "Musterstraße" building, 3 units, realistic costs)

## Phase 3 — UI (German)
- [x] T-40 App shell, routing, layout, design tokens; Playwright set up with one smoke test
- [x] T-41 Objekt & Einheiten screens (CRUD)
- [x] T-42 Mietverhältnisse screens incl. person counts, advance-payment history (split:)
  - [x] T-42a Tenancy list per unit + form (names, dates, own use, person-count and advance history), overlap check on save
  - [x] T-42b Lease categories checklist (= T-22.4b) and forwarding address (mailingAddress) in the tenancy form
- [x] T-43 Kosten erfassen: category picker with German help texts, umlagefähig check, key picker (split:)
  - [x] T-43a Statement drafts: start a new statement (property + period), list of statements, wizard bound to a draft (/abrechnung/:id/:step); steps 1–2 summarise property and tenancies with links to edit
  - [x] T-43b Cost items: list in the draft, add/edit/remove item (category with help text from § 2 BetrKV, label, amount, key incl. per-unit values, lease flag, § 35a labour part); live validation messages per item
  - [ ] T-43c Consumption/ratio values with decimals (e.g. 12,345 m³): needs a scale on the consumption key in core + Rechenweg display; today the form asks for whole numbers
  - [x] T-43d Cost item list: copy items from last year's statement (saves typing, feeds the year-over-year check)
- [x] T-44 Heizkosten-Import screen (per-unit amounts from provider, optional consumption split)
  - [ ] T-44b Heizkosten: interim reading on tenant change (consumptionByParty key, LR-12) as a third method in the heating form
    - [x] T-44b.1 Core: optional consumptionPercent on consumptionByParty (readings part + area × days part, LR-07); validation, Rechenweg, reference, golden case 14
    - [ ] T-44b.2 Heating form: third method "Verbrauch + Fläche mit Zwischenablesung" (reading per tenancy, landlord optional) + e2e
- [x] T-44c Vorauszahlungen & Zahlungen step: scheduled advances (Soll) per tenancy with month breakdown, optional amount actually received (advancesReceived, LR-15)
- [x] T-45 Prüfung screen showing validation results; block finalise on errors
  - [x] T-45b Correcting a finalised statement: today it is locked for good. Offer "Als Kopie neu bearbeiten" (new draft with the same data, title "… (Korrektur)"), keep the final one unchanged
- [x] T-46 Ergebnis screen with "Rechenweg anzeigen" per tenant
- [x] T-47 "Regel noch nicht geprüft" banner for VERIFY rules
- [x] T-48 Demo mode with sample data; e2e test walking the whole wizard
- [x] T-49 Phase 3 review subagent (focus: a non-technical 60-year-old landlord) → tasks
  Phase 3 review findings (2026-11-26), highest first:
  - [x] T-49.1 (H1) Freeze finalised statements: store a snapshot (property, tenancies, input) on finalise; render final statements from it
  - [x] T-49.2 (H2) Tenancy delete/edit used by statements: warn or block ("wird in Abrechnung 2024 verwendet"); no silent breakage of final statements
  - [x] T-49.3 (H3) Validation: billed tenancy in the period without an entry in a fixedAmounts item → warn/error key.fixedAmountsMissingTenancy (unit + property test)
  - [x] T-49.4 (M1) Cost/heating item pages and Vorauszahlungen read-only for final statements (+ e2e)
  - [x] T-49.5 (M2) "Tatsächlich erhalten" = sum for the whole period; warn on implausible values (≈ one month, <50 % / >150 % of Soll)
  - [x] T-49.6 (M3) Whole-number inputs: accept dots only as thousands groups ("12.5" must be rejected, not become 125)
  - [x] T-49.7 (M4) Mietverhältnisse step: conditional vacancy wording + RuleWarning LR-11
  - [x] T-49.8 (M5, M6) Cost form: no preselected key (user confirms the lease key, LR-06); lease checkbox not pre-ticked for Nr. 15/17, default from agreedCategories
  - [x] T-49.9 (M7, M8) Heating manual split: warn on tenant change in a unit (LR-12); drop HKV advice; warn/require separate Nr. 4 / Nr. 5 items for manual split
  - [x] T-49.10 (M9) § 35a hint without "Ablesung" (→ HUMAN_QUEUE #14)
  - [x] T-49.11 (M10, M11) Show objection period (LR-13) on Ergebnis and the deadline (LR-03) in the wizard header and the statement list
  - [x] T-49.12 (M12) Ergebnis wording: "Anteil Mieter" etc. instead of "Ihr" in tenant cards; switch UI to core/resultTexts, delete ui/forms/resultModel
  - [x] T-49.13 (M13) Return to the wizard step after editing property/tenancy from the wizard (?zurueck=)
  - [x] T-49.14 (M14) Backup export/import UI on Datensicherung (storage side done in T-31) + navigator.storage.persist()
  - [x] T-49.15 (M15) Delete drafts; warn on duplicate/overlapping period; year-over-year prefers final statements
  - [x] T-49.16 (L1, L2) RuleWarnings on the cost form fieldsets; category help texts closer to statute (Nr. 6, Nr. 15)
  - [x] T-49.17 (L3, L4, L5) Focus management after failed submit and in confirm dialogs; group errors linked to inputs; darker focus outline
  - [x] T-49.18 (L6, L7, L8) Unique issue keys; Ergebnis error lists problems; PDF step explains it is not available yet
  - [x] T-49.19 (L9, L10, L11) Tenancy form: warn on empty lease category list, on discarding advances with Eigennutzung, persons hint and 0 warning
  - [x] T-49.20 (L12) More e2e: edits after finalising, override → Ergebnis, unit removal with direct key, keyboard-only cost item, no-foreign-requests over the demo wizard
  - [x] T-49.21 Return focus to the trigger button after a confirm dialog is cancelled (follow-up of T-49.17)

## Phase 4 — PDF & polish
- [x] T-50 PDF per tenant: all LR-04 elements, cost table, keys explained, result, disclaimer (split:)
  - [x] T-50a Renderer-independent document model per tenant (src/pdf/statementDocument.ts): LR-04 a–d per row, addresses, date, result, § 35a lines, disclaimer; refuses without sender/date
  - [x] T-50b Render with pdfmake (new dependency) and download in wizard step 8; statementDate field in step 8
  - [x] T-50c PDF: print the objection-period line only if the user opts in (LR-13 "not on PDF unless user wants it"); optional cover letter goes with T-51
- [x] T-51 Cover letter template (editable fields), § 35a table (LR-09) optional
- [ ] T-52 PWA install + offline; About page with disclaimer and privacy statement (split:)
  - [x] T-52a About page: disclaimer, privacy, backup link, open rule count, open-source licences
  - [x] T-52b PWA via vite-plugin-pwa: manifest, precache incl. pdfmake chunks, offline e2e
  - [x] T-52c Confirm the licence of the Roboto font shipped by pdfmake and add its notice to the About page
- [x] T-53 Accessibility pass (labels, keyboard, contrast)
- [x] T-54 MVP review subagent: full SPEC vs. implementation gap analysis → tasks (findings below, 2026-11-26)
  - [x] T-54.1 (H1) Missing sender: Prüfung error `property.noSender` (blocks finalising); legend "(für das PDF nötig)"; on final statements point to "Als Kopie neu bearbeiten"
  - [x] T-54.2 (H2) Manual heating split: per-part amounts and bases in the Rechenweg/PDF (supersedes T-22.3b)
  - [x] T-54.3 (H3) Letter date, letter texts and objection-note choice editable after finalising (they change no number); confirm dialog says what is locked
  - [x] T-54.4 (M4) Plain key explanation: "60,00 m² von 100,00 m²" when all segments cover the whole period; plain sentence otherwise
  - [x] T-54.5 (M5) Rounded lines: "≈" or a rounding footnote; property test for formula vs. share
  - [x] T-54.6 (M6) Provider heating: sentence "Die Heizkostenabrechnung des Messdienstes liegt bei" + reminder in step 8
  - [x] T-54.7 (M7) Prüfung warning when a tenancy has no recorded lease categories (LR-01)
  - [x] T-54.8 (M8) Step 8: warn when the letter date is after the deadline (with a Nachzahlung) or not after the period end
  - [x] T-54.9 (M9) Outcome-dependent payment paragraph (due date, landlord bank details entered by the user)
  - [x] T-54.10 (M10) Persist the objection-note choice in `letter`
  - [x] T-54.11 (M11) Property tests for the PDF document over generated inputs and every key type; unit test per key type for describeLineBasis
  - [x] T-54.12 (M12) e2e/unit check of PDF content (disclaimer per page, ENTWURF, rows, advances, result) for the 3-units/tenant-change/vacancy scenario
  - [x] T-54.13 (M13) categoryHelp Nr. 15 dates from the constants (NR15_*) with formatGermanDate + test
  - [x] T-54.14 (M14) § 35a wording on the PDF: "begünstigt sein können … klärt Ihre Steuerberatung" (LR-09, no tax advice)
  - [x] T-54.15 (M15) Provider heating § 35a: optional per-party labour amount or "anteilig nach Heizkostenbetrag" label
  - [x] T-54.16 (L16) PDF line "Abrechnungszeitraum …; davon Ihre Mietzeit …"
  - [x] T-54.17 (L17) Step 8 note for tenants whose advances are "laut Vertrag" (LR-15, HUMAN_QUEUE #6)
  - [x] T-54.18 (L18) Heating split double rounding: fix the comment or allocate once; property test for the real bound
  - [x] T-54.19 (L19) DIN 5008 form B address positions for window envelopes
  - [x] T-54.20 (L20) File names: unit label, full period, Unicode letters
  - [x] T-54.21 (L21) "Alle PDFs herunterladen" + per-tenant "erstellt" tick
  - [x] T-54.22 (L22) PdfStep: compare letter fields, not references, before saving
  - [x] T-54.23 (L23) Rule list in step 8 derived from what is printed (LR-09 only with the § 35a table)
  - [x] T-54.24 (L24) Direct key: "Direkt Ihrer Wohnung zugeordnet" instead of "365 Tage von 365 Tage"
  - [x] T-54.25 (L25) Third-party notices file (licence texts incl. workbox, pdfkit deps, Roboto) linked from About (absorbs T-52c)
  - [x] T-54.26 (L26) BackupPage: revoke the object URL after a delay
  - [x] T-54.27 (L27) Coverage thresholds in vitest config; clarify the 95 % metric
  - [x] T-54.28 (L28) Demo: landlord name different from the tenants
  - [x] T-54.29 (L29) While rules are VERIFY: confirm before creating final PDFs
  - [x] T-54.30 (L30) Unit test: PDF definition contains no http URLs, images or remote fonts
- [x] T-55 Write docs/MVP_STATUS.md: what works, what's VERIFY, known limitations

## Phase 5 — Post-MVP
- [ ] T-60 WEG mode: Hausgeldabrechnung line entry, classification, transfer into statement
- [ ] T-61 CO₂ split (LR-08) — only after LR-08 is OK
- [ ] T-62 Kautionsverwaltung (LR-10)
- [ ] T-63 Mietkonto / rent ledger, arrears overview
- [ ] T-64 Advance-payment recommendation for next year
- [ ] T-65 CSV bank import with manual column mapping
