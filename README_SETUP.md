# Setup — how to use this starter kit

1. Create the folder, e.g. `Documents\vermieter-toolkit`, and copy all files in (keep the structure:
   `docs/`, `scripts/`, `.claude/`).
2. Open Claude Code in that folder (interactive) and paste the content of `KICKOFF_PROMPT.md`.
   Stay for this session (~30–60 min) and answer its questions.
3. Set your ntfy topic once as a *user* environment variable (so Task Scheduler sees it too):
   `[Environment]::SetEnvironmentVariable("NTFY_TOPIC", "your-topic", "User")`
   (or pass `-NtfyTopic "your-topic"` to the script).
4. Test a single headless session: `.\scripts\run-night.ps1 -MaxSessions 1`
   (If PowerShell blocks scripts: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)
5. Schedule it: Windows Task Scheduler → new task → trigger Sun–Thu 23:35 → action
   `powershell.exe -ExecutionPolicy Bypass -File "C:\...\vermieter-toolkit\scripts\run-night.ps1"`
   with "Start in" set to the repo folder. Or add it to your existing night-shift runner.
   The task must run as your user (so `claude` is on PATH and logged in).

## Morning routine (~15 min)
1. Read the ntfy notifications and the newest entry in `NIGHT_LOG.md`.
2. Answer open items in `HUMAN_QUEUE.md` (write the answer, set `[answered]`).
3. Every few days: `git log --oneline -20`, run `npm run dev`, click through what's new.
4. Verify legal rules in `docs/LEGAL_RULES.md` when you have time. Only you set `OK`.
5. Add or reorder tasks in `TASKS.md` to steer.

## Emergency stop
Create an empty file `STOP` in the repo root. Delete it to resume next night.
