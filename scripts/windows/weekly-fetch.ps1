# Run by the "EventU weekly events" scheduled task (see install-weekly-fetch.ps1).
# Refreshes public/data/events.json and appends the output to .cache/weekly-fetch.log.
param([string]$Npm = 'npm.cmd')

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location -LiteralPath $root
$logDir = Join-Path $root '.cache'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'weekly-fetch.log'

"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm') ===" | Out-File -FilePath $log -Append -Encoding utf8
& $Npm run fetch-events 2>&1 | ForEach-Object { "$_" } | Out-File -FilePath $log -Append -Encoding utf8
"exit code $LASTEXITCODE" | Out-File -FilePath $log -Append -Encoding utf8

# Keep the log short: the last 1000 lines.
$lines = Get-Content -LiteralPath $log -Tail 1000
$lines | Set-Content -LiteralPath $log -Encoding utf8
