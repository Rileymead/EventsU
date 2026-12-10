# Lets a phone on your home Wi-Fi open EventU's test server (npm run phone).
#
#   npm run phone:allow      add one Windows Firewall rule: inbound TCP port 5173, private networks only
#   npm run phone:disallow   remove that rule again
#
# It also turns off Windows' automatic "block Node.js" rule, which is created if the
# "Allow Node.js to communicate on these networks?" pop-up was ever cancelled, because a
# block rule wins over any allow rule. Asks for administrator permission (UAC) once.
param([switch]$Remove, [switch]$Elevated)
$ErrorActionPreference = 'Stop'
$name = 'EventU phone testing'

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host 'Windows will ask for permission to change the firewall...'
  $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Elevated')
  if ($Remove) { $argList += '-Remove' }
  $p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList $argList
  exit $p.ExitCode
}

try {
  Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  if ($Remove) {
    Write-Host "Removed the firewall rule '$name'."
  } else {
    New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort 5173 `
      -Action Allow -Profile Private, Domain | Out-Null
    Write-Host "Added firewall rule '$name': phones on private networks can reach port 5173."

    $blocks = Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
      Where-Object { $_.Program -like '*\node.exe' } |
      Get-NetFirewallRule -ErrorAction SilentlyContinue |
      Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Block' -and $_.Enabled -eq 'True' }
    foreach ($b in $blocks) {
      Disable-NetFirewallRule -Name $b.Name
      Write-Host "Turned off the rule '$($b.DisplayName)' that was blocking Node.js."
    }

    $public = Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public'
    foreach ($n in $public) {
      Write-Host ''
      Write-Host "Your network '$($n.Name)' is set to Public, where Windows still blocks other devices."
      Write-Host 'If it is your home Wi-Fi, set it to Private: Settings > Network & internet > Wi-Fi >'
      Write-Host "'$($n.Name)' > Network profile type > Private."
    }
  }
} catch {
  Write-Host "Something went wrong: $_"
  if ($Elevated) { Read-Host 'Press Enter to close' }
  exit 1
}
if ($Elevated) { Read-Host 'Done. Press Enter to close this window' }
