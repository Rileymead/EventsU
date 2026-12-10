# Removes the "EventU weekly events" scheduled task.
$taskName = 'EventU weekly events'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "Removed '$taskName'." -ForegroundColor Green
} else {
  Write-Host "'$taskName' is not scheduled."
}
