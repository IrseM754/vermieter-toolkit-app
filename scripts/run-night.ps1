<#
  run-night.ps1 - runs repeated headless Claude Code sessions overnight on this repo.

  Usage (from the repo root, in PowerShell):
    .\scripts\run-night.ps1                          # runs until 07:00 or until no tasks are left
    .\scripts\run-night.ps1 -MaxSessions 1           # single test session
    .\scripts\run-night.ps1 -NtfyTopic "your-topic"  # phone notifications via ntfy.sh

  ntfy topic: taken from -NtfyTopic, else $env:NTFY_TOPIC, else the *user* environment variable
  NTFY_TOPIC. Task Scheduler does not see variables set in an interactive shell, so set it once with
    [Environment]::SetEnvironmentVariable("NTFY_TOPIC", "your-topic", "User")
  or pass -NtfyTopic in the scheduled action.

  Schedule it with Windows Task Scheduler, e.g. Sun-Thu 23:35, "Start in" = repo folder.
  To stop gracefully: create a file named STOP in the repo root.
#>
param(
  [string]$EndTime = "07:00",
  [int]$MaxSessions = 50,
  [int]$MaxTurns = 250,
  [int]$BackoffMinutes = 20,
  [int]$MaxQuickFailures = 4,
  [string]$NtfyTopic = ""
)

$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
$logDir = Join-Path $repo "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

if (-not $NtfyTopic) { $NtfyTopic = $env:NTFY_TOPIC }
if (-not $NtfyTopic) { $NtfyTopic = [Environment]::GetEnvironmentVariable("NTFY_TOPIC", "User") }

function Send-Note([string]$msg) {
  if ($NtfyTopic) {
    try {
      Invoke-RestMethod -Method Post -Uri "https://ntfy.sh/$NtfyTopic" `
        -Headers @{ Title = "Vermieter-Toolkit" } -Body $msg | Out-Null
    } catch { }
  }
}

if (-not (Get-Command claude -ErrorAction SilentlyContinue)) {
  Send-Note "claude CLI not found on PATH for this user; night shift not started."
  Write-Error "claude CLI not found on PATH"
  exit 1
}

# End time: today if still ahead, otherwise tomorrow
$end = [datetime]::ParseExact($EndTime, "HH:mm", $null)
if ($end -le (Get-Date)) { $end = $end.AddDays(1) }

$promptFile = Join-Path $repo "NIGHTLY_PROMPT.md"
$session = 0
$quickFails = 0
Send-Note "Night shift started, runs until $EndTime."

while ((Get-Date) -lt $end -and $session -lt $MaxSessions) {
  if (Test-Path (Join-Path $repo "STOP")) { Send-Note "STOP file found, ending."; break }

  $session++
  $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm"
  $logFile = Join-Path $logDir "session_$stamp.log"
  $started = Get-Date

  # The prompt goes in through stdin, not as an argument: Windows PowerShell 5.1 mangles embedded
  # double quotes in arguments to native programs.
  $output = Get-Content $promptFile -Raw -Encoding UTF8 |
    & claude -p --max-turns $MaxTurns 2>&1 |
    ForEach-Object { "$_" } |
    Tee-Object -FilePath $logFile
  $text = ($output | Out-String)
  $duration = ((Get-Date) - $started).TotalMinutes

  $lines = @($text.Trim() -split "`r?`n" | Where-Object { $_.Trim() -ne "" })
  $statusIndex = -1
  for ($i = $lines.Count - 1; $i -ge 0; $i--) {
    if ($lines[$i] -match "^STATUS:") { $statusIndex = $i; break }
  }
  $statusLine = if ($statusIndex -ge 0) { $lines[$statusIndex] } else { "" }
  $summary = if ($statusIndex -ge 1) { $lines[$statusIndex - 1] } else { "no summary" }
  $limitHit = $text -match "(?i)usage limit|rate limit|limit reached|resets at"

  if ($statusLine -match "ALL_DONE_OR_BLOCKED") {
    Send-Note "All tasks done or blocked. $summary"
    break
  }
  if ($statusLine -match "STOPPED") {
    Send-Note "Session stopped: $summary"
    break
  }

  if (-not $statusLine -or $duration -lt 3) {
    # Crash, usage limit, or a session that ended without the required STATUS line: back off.
    # (A session that printed STATUS: CONTINUE is trusted even if its text mentions limits.)
    $quickFails++
    $reason = if ($limitHit) { "usage limit" } elseif (-not $statusLine) { "no STATUS line" } else { "very short" }
    Send-Note "Session $session ended after $([math]::Round($duration,1)) min ($reason). Backing off $BackoffMinutes min."
    if ($quickFails -ge $MaxQuickFailures) { Send-Note "Too many failed sessions in a row, ending night."; break }
    if ((Get-Date).AddMinutes($BackoffMinutes) -ge $end) { Send-Note "Back-off would pass end time, ending night."; break }
    Start-Sleep -Seconds ($BackoffMinutes * 60)
    continue
  }

  $quickFails = 0
  Send-Note "Session $session done ($([math]::Round($duration)) min): $summary"
}

$lastLog = (Get-Content (Join-Path $repo "NIGHT_LOG.md") -Tail 8) -join " | "
Send-Note "Night shift over after $session session(s). Last log: $lastLog"
