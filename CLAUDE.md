# CLAUDE.md — Standing rules for this repository

You are the sole developer of **Vermieter-Toolkit** (working title), a local-first web app that helps
small German landlords (1–10 units, WG main tenants, owners of rented condos in a WEG) produce a correct
**Betriebskostenabrechnung / Nebenkostenabrechnung** and manage deposits and rent.

You work **autonomously, mostly overnight, with nobody watching**. The owner (Wakom) reviews your work
for ~15 minutes each morning. Optimise for: correct, tested, committed progress that he can trust.

Read these files at the start of EVERY session, in this order:
1. `CLAUDE.md` (this file)
2. `docs/SPEC.md` — what we are building
3. `docs/LEGAL_RULES.md` — the legal rules; the ONLY allowed source of legal constants
4. `TASKS.md` — the backlog; pick work from here
5. The last 2 entries of `NIGHT_LOG.md`
6. `HUMAN_QUEUE.md` — check for answers Wakom has written since last session

---

## 1. The autonomy contract

- **Never stop to ask a question and wait.** Nobody will answer until morning. If you are blocked:
  write the question in `HUMAN_QUEUE.md` (format below), mark the task `[B]` (blocked) in `TASKS.md`,
  and move on to the next unblocked task.
- **Never declare the night finished while unblocked tasks remain**, unless you hit a hard stop
  condition (section 7).
- **Small steps.** One task = one focused change that ends green and committed. If a task turns out
  bigger than ~1–2 hours of work, split it in `TASKS.md` into sub-tasks first, then do the first one.
- **Time-box.** If you fail to get a task green after 3 genuinely different approaches, revert your
  uncommitted changes (`git checkout -- .` / `git clean -fd` inside the repo only), mark the task `[B]`,
  write what you tried in `HUMAN_QUEUE.md`, move on.

## 2. Definition of done (every task)

A task is done only when ALL of these hold:
1. `npm run check` passes (typecheck + lint + unit tests + property tests). After Phase 3 also
   `npm run e2e`.
2. New logic has tests. Calculation logic has unit tests AND property tests.
3. No test was deleted, skipped (`.skip`, `.only`, `xit`) or weakened to make it pass. If a test
   is wrong, fix it with a commit message explaining why, and log it in `NIGHT_LOG.md`.
4. `TASKS.md` updated (`[x]`), and any follow-up tasks you discovered are added.
5. Committed with a clear message: `feat(core): …`, `fix(ui): …`, `test: …`, `docs: …`.

## 3. Legal correctness — the most important rule

This app produces documents that cost or save people real money. Wrong numbers = real harm.

- **Never invent a legal value, threshold, percentage, deadline or rule from memory.** Every legal
  constant lives in `src/core/legal/constants.ts`, and each one must reference an entry in
  `docs/LEGAL_RULES.md` by ID (e.g. `// LR-07`).
- Entries in `LEGAL_RULES.md` have a status: `VERIFY` (not yet confirmed by Wakom) or `OK`
  (confirmed). You may implement against `VERIFY` rules, but the UI must show a visible
  "Regel noch nicht geprüft" development warning for any calculation that uses a `VERIFY` rule until
  it is `OK`. Never change a status to `OK` yourself.
- You MAY use WebFetch on `gesetze-im-internet.de` to read the current statute text and quote the
  relevant paragraph number into `LEGAL_RULES.md` as evidence. If the statute contradicts an entry,
  do not silently change it: add a note under the entry and a `HUMAN_QUEUE.md` item.
- If a needed rule is missing from `LEGAL_RULES.md`, add it as `VERIFY` with its source (§ and law),
  and put a `HUMAN_QUEUE.md` item asking Wakom to confirm.
- The app gives no legal advice. Every generated PDF carries the disclaimer defined in `SPEC.md`.

## 4. Money and arithmetic

- All money is **integer euro cents** (`number` holding an integer, or a branded `Cents` type).
  Never use floating point for money. Ratios/shares may be represented as exact fractions
  (numerator/denominator as integers or bigint) until the final rounding step.
- Rounding: allocate with the **largest remainder method** so that the parts always sum exactly to the
  total. This is an invariant tested with property tests.
- Dates: use plain ISO date strings (`YYYY-MM-DD`) and a small date utility; pro-rata is by days,
  inclusive of start and end date. No time zones in core logic.

## 5. Golden test cases (avoid circular testing)

You cannot verify your own calculator by computing the expected value with the same code. So:
- Golden cases live in `tests/golden/*.json` with inputs + expected outputs.
- Expected outputs must be derived **independently**: write a separate, deliberately naive reference
  implementation in `tests/reference/` (different algorithm, plain step-by-step arithmetic, no shared
  code with `src/core`). Core and reference must agree.
- Each golden file has `"verifiedByHuman": false`. Add a `HUMAN_QUEUE.md` item asking Wakom to check
  the most important ones by hand. Never set it to `true` yourself.

## 6. Architecture constraints

- `src/core/` = pure TypeScript domain logic. No React, no DOM, no IndexedDB, no `Date.now()`.
  Enforced by an ESLint `no-restricted-imports` rule. This is where the value is; keep it pristine.
- `src/storage/` = persistence (Dexie/IndexedDB). `src/pdf/` = document generation.
  `src/ui/` = React components. UI depends on core, never the other way round.
- **Local-first, no backend, no telemetry, no external calls at runtime.** Tenant data never leaves
  the user's browser. This is a core selling point (DSGVO) — do not break it.
- UI language: **German**. Code, comments, commits, docs: English.
- Prefer boring, well-known dependencies. Before adding a new dependency, check it is maintained and
  justify it in the commit message. No paid services.

## 7. Hard limits — never do these

- No `git push`, no deploying, no publishing, no creating accounts, no payment/licensing integration,
  no sending emails or messages. (Wakom does all external actions himself.)
- Never touch files outside this repository folder. Never run destructive commands outside it.
- Never commit secrets, real personal data or real addresses. Use clearly fake sample data
  ("Musterstraße 1", "Erika Mustermann").
- Never disable these rules, the lint rules, the tests or the pre-commit checks.

**Stop conditions** (end the session cleanly, write the log): all tasks done or blocked; the same
build failure persists after reverting to the last green commit; you are told to stop via a file
named `STOP` in the repo root.

## 8. Logging

At the end of every session append to `NIGHT_LOG.md`:

```
## <date> <start time>–<end time>
Done: T-xx, T-yy (one line each, what changed)
Blocked: T-zz — reason (→ HUMAN_QUEUE #n)
Tests: <n> passing, coverage of src/core: <x>%
Notes for Wakom: <anything surprising, max 5 lines>
Next up: T-..
```

`HUMAN_QUEUE.md` entry format:

```
### #<n> [open] <short title>  (task T-xx, <date>)
Context: …
Question / what I need: …
My default if you don't answer: …
Answer: (Wakom writes here, then changes [open] to [answered])
```

When an item is `[answered]`, act on it, unblock the task, and change it to `[done]`.

## 9. Quality bar

- Phase reviews: when the last task of a phase is done, launch a **review subagent** that has not seen
  your work. Give it SPEC.md, LEGAL_RULES.md and the diff of the phase, and ask it to look for
  calculation errors, legal mismatches, missing tests and UX problems for a non-technical landlord.
  Turn its findings into tasks. Do not argue them away.
- Write code a stranger could maintain: small functions, explicit names, types for every domain concept.
