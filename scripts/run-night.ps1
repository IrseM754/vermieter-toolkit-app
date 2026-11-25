<#
  run-night.ps1 — runs repeated headless Claude Code sessions overnight on this repo.

  Usage (from the repo root, in PowerShell):
    $env:NTFY_TOPIC = "your-topic"          # optional, for phone notifications
    .\scripts\run-night.ps1                 # runs until 07:00 or until no tasks are left
    .\scripts\run-night.ps1 -MaxSessions 1  # single test session

  Schedule it with Windows Task Scheduler (like your globo-censos night shift), e.g. Sun–Thu 23:35,
  or fold the loop into your existing runner. To stop gracefully: create a file named STOP in the
  repo root.
#>
param(
  [string]$EndTime = "07:00",
  [int]$MaxSessions = 50,
  [int]$MaxTurns = 250,
  [int]$BackoffMinutes = 20
)

$ErrorActionPreference = "Continue"
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
$logDir = Join-Path $repo "logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Send-Note([string]$msg) {
  if ($env:NTFY_TOPIC) {
    try {
      Invoke-RestMethod -Method Post -Uri "https://ntfy.sh/$($env:NTFY_TOPIC)" `
        -Headers @{ Title = "Vermieter-Toolkit" } -Body $msg | Out-Null
    } catch { }
  }
}

# End time: today if still ahead, otherwise tomorrow
$end = [datetime]::ParseExact($EndTime, "HH:mm", $null)
if ($end -le (Get-Date)) { $end = $end.AddDays(1) }

$prompt = Get-Content (Join-Path $repo "NIGHTLY_PROMPT.md") -Raw
$session = 0
$quickFails = 0
Send-Note "Night shift started, runs until $EndTime."

while ((Get-Date) -lt $end -and $session -lt $MaxSessions) {
  if (Test-Path (Join-Path $repo "STOP")) { Send-Note "STOP file found, ending."; break }

  $session++
  $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm"
  $logFile = Join-Path $logDir "session_$stamp.log"
  $started = Get-Date

  $output = & claude -p $prompt --max-turns $MaxTurns 2>&1 | Tee-Object -FilePath $logFile
  $text = ($output | Out-String)
  $duration = ((Get-Date) - $started).TotalMinutes

  $lines = $text.Trim() -split "`r?`n"
  $statusLine = ($lines | Where-Object { $_ -match "^STATUS:" } | Select-Object -Last 1)
  $summary = if ($lines.Count -ge 2) { $lines[-2] } else { "no summary" }

  if ($statusLine -match "ALL_DONE_OR_BLOCKED") {
    Send-Note "All tasks done or blocked. $summary"
    break
  }
  if ($statusLine -match "STOPPED") {
    Send-Note "Session stopped: $summary"
    break
  }

  if ($duration -lt 3) {
    # Very short session: probably usage limit or a crash. Back off.
    $quickFails++
    Send-Note "Session $session ended after $([math]::Round($duration,1)) min (limit or error). Backing off $BackoffMinutes min."
    if ($quickFails -ge 4) { Send-Note "Too many quick failures, ending night."; break }
    Start-Sleep -Seconds ($BackoffMinutes * 60)
    continue
  }

  $quickFails = 0
  Send-Note "Session $session done ($([math]::Round($duration)) min): $summary"
}

$lastLog = (Get-Content (Join-Path $repo "NIGHT_LOG.md") -Tail 8) -join " | "
Send-Note "Night shift over after $session session(s). Last log: $lastLog"
