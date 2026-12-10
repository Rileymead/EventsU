# Creates a Windows scheduled task that refreshes the events every Monday at 7:00 AM.
# If the computer is off or asleep then, it runs as soon as possible afterwards.
# Run with:  npm run schedule-weekly      (no administrator rights needed)
$ErrorActionPreference = 'Stop'
$taskName = 'EventU weekly events'
$script = Join-Path $PSScriptRoot 'weekly-fetch.ps1'

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) { throw 'Could not find npm. Install Node.js from https://nodejs.org and try again.' }
$npm = $npmCmd.Source

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`" -Npm `"$npm`""
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At '7:00 AM'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Downloads new campus events for EventU (npm run fetch-events).' -Force | Out-Null

$next = (Get-ScheduledTask -TaskName $taskName | Get-ScheduledTaskInfo).NextRunTime
Write-Host ''
Write-Host "Scheduled '$taskName': every Monday at 7:00 AM. Next run: $next" -ForegroundColor Green
Write-Host 'Run it now to test:    Start-ScheduledTask -TaskName "EventU weekly events"'
Write-Host 'See what it did:       Get-Content .cache\weekly-fetch.log -Tail 20'
Write-Host 'Turn it off:           npm run unschedule-weekly'
