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
- [ ] T-19 Statement result per tenancy: lines, total share, advances, Nachzahlung/Guthaben;
      "Rechenweg" data structure explaining each line
- [ ] T-20 Validation engine: period length (LR-02), deadline (LR-03), non-allocatable (LR-05),
      key plausibility, missing data, year-over-year jumps; severity levels error/warn/info
- [ ] T-21 Reference implementation in tests/reference (independent, naive) + 10 golden cases
      covering: single unit, 3 units by area, tenant change mid-year, vacancy month, person key with
      change in persons, MEA key, direct assignment, heating amounts from provider, advance change
      mid-year, leap year
- [ ] T-22 Phase 1 review subagent → turn findings into tasks

## Phase 2 — Storage
- [ ] T-30 Dexie schema + repository layer for all domain entities; versioned migrations
- [ ] T-31 Backup export/import (JSON, zod-validated, schema version), round-trip tests
- [ ] T-32 Sample-data generator (fake "Musterstraße" building, 3 units, realistic costs)

## Phase 3 — UI (German)
- [ ] T-40 App shell, routing, layout, design tokens; Playwright set up with one smoke test
- [ ] T-41 Objekt & Einheiten screens (CRUD)
- [ ] T-42 Mietverhältnisse screens incl. person counts, advance-payment history
- [ ] T-43 Kosten erfassen: category picker with German help texts, umlagefähig check, key picker
- [ ] T-44 Heizkosten-Import screen (per-unit amounts from provider, optional consumption split)
- [ ] T-45 Prüfung screen showing validation results; block finalise on errors
- [ ] T-46 Ergebnis screen with "Rechenweg anzeigen" per tenant
- [ ] T-47 "Regel noch nicht geprüft" banner for VERIFY rules
- [ ] T-48 Demo mode with sample data; e2e test walking the whole wizard
- [ ] T-49 Phase 3 review subagent (focus: a non-technical 60-year-old landlord) → tasks

## Phase 4 — PDF & polish
- [ ] T-50 PDF per tenant: all LR-04 elements, cost table, keys explained, result, disclaimer
- [ ] T-51 Cover letter template (editable fields), § 35a table (LR-09) optional
- [ ] T-52 PWA install + offline; About page with disclaimer and privacy statement
- [ ] T-53 Accessibility pass (labels, keyboard, contrast)
- [ ] T-54 MVP review subagent: full SPEC vs. implementation gap analysis → tasks
- [ ] T-55 Write docs/MVP_STATUS.md: what works, what's VERIFY, known limitations

## Phase 5 — Post-MVP
- [ ] T-60 WEG mode: Hausgeldabrechnung line entry, classification, transfer into statement
- [ ] T-61 CO₂ split (LR-08) — only after LR-08 is OK
- [ ] T-62 Kautionsverwaltung (LR-10)
- [ ] T-63 Mietkonto / rent ledger, arrears overview
- [ ] T-64 Advance-payment recommendation for next year
- [ ] T-65 CSV bank import with manual column mapping
