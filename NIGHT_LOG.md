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
