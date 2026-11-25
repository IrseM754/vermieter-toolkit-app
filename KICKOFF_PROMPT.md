(Paste this into an interactive Claude Code session in the new project folder. Stay at the keyboard
for this one: about 30–60 minutes. It sets up everything the overnight runs depend on.)

---

We're starting a new project in this folder. Read CLAUDE.md, docs/SPEC.md, docs/LEGAL_RULES.md and
TASKS.md fully first. These are the ground rules; follow them.

This session is the interactive kickoff (Phase 0). I'm here and can answer questions now, so ask me
anything that would otherwise block you overnight. Please:

1. Briefly tell me anything in the spec or rules you think is unclear, contradictory or risky, and
   what you'd change. Ask me up to 5 questions now; record my answers in the relevant docs.
2. Do T-00 to T-02: scaffold the project exactly per the tech stack in SPEC.md §7, set up
   `npm run check` (typecheck + lint + tests), the ESLint boundary rule for src/core, the pre-commit
   check, and git. Create empty NIGHT_LOG.md and HUMAN_QUEUE.md with headers.
3. Check .claude/settings.json: confirm the allowed commands are enough for you to work headless
   (npm, npx, node, git without push). Tell me if something is missing instead of widening it
   silently.
4. Read the current statute texts on gesetze-im-internet.de for § 556 and § 556a BGB, § 1 and § 2
   BetrKV, and §§ 7, 8, 12 HeizkostenV. Add the precise § references and short evidence notes to
   LEGAL_RULES.md. Flag any mismatch with what's written there (especially LR-01 No. 15).
   Don't change statuses.
5. Do T-03 together with me: I'll run `scripts/run-night.ps1 -MaxSessions 1` while you're idle, to
   confirm a headless session can pick up a task, commit and write the log. (You can start T-10 as
   the test task.)
6. End by summarising what I need to verify (the HUMAN_QUEUE items) and commit everything.
