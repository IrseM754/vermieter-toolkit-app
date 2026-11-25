You are starting an autonomous overnight work session on this repository. Nobody is watching and
nobody will answer questions until morning.

1. Read, in order: CLAUDE.md, docs/SPEC.md, docs/LEGAL_RULES.md, TASKS.md, the last two entries of
   NIGHT_LOG.md, and HUMAN_QUEUE.md. Act on any items marked [answered] first.
2. If a file named STOP exists in the repo root, write a short NIGHT_LOG entry and end immediately.
3. Run `git status` and `npm run check`. If the tree is dirty from an interrupted session, decide:
   finish it if it is close to green, otherwise revert to the last commit. If the last commit is red,
   fixing it is your first task.
4. Work loop — repeat until a stop condition from CLAUDE.md §7 is reached or you are near the end of
   your context/turn budget:
   a. Pick the next unblocked task from TASKS.md (split it first if it is large). Mark it [~].
   b. Write or extend tests first where it makes sense, then implement.
   c. Run `npm run check` until green. Respect the 3-approaches time-box.
   d. Mark [x], add discovered follow-up tasks, commit.
   e. If it was the last task of a phase, run the phase review with a subagent as CLAUDE.md §9 says.
5. Before you end (always, also when stopping early): make sure the tree is committed or clean,
   append the session entry to NIGHT_LOG.md, commit it.
6. The very last line of your final message must be exactly one of:
   `STATUS: CONTINUE` (unblocked tasks remain)
   `STATUS: ALL_DONE_OR_BLOCKED` (no unblocked tasks left)
   `STATUS: STOPPED` (STOP file or unrecoverable failure)
   followed on the line before by a one-sentence summary for the phone notification.

Be ambitious about throughput but never trade correctness for speed. A smaller amount of verified,
committed work is worth more than a large unverified diff.
