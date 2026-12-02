$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtime = Join-Path $root '.runtime'
$pidFile = Join-Path $runtime 'server.json'
if (-not (Test-Path $pidFile)) {
  Write-Host 'Free Grok Bot is not running (no local process record).'
  exit 0
}
$saved = Get-Content $pidFile -Raw | ConvertFrom-Json
$processId = [int]$saved.pid
$proc = Get-Process -Id $processId -ErrorAction SilentlyContinue
if (-not $proc -or $proc.StartTime.ToUniversalTime().Ticks -ne [long]$saved.startTimeTicks) {
  Remove-Item $pidFile -Force
  Write-Host 'Free Grok Bot is already stopped.'
  exit 0
}
$details = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
if (-not $details -or $details.ExecutablePath -notmatch '[\\/]node\.exe$' -or $details.CommandLine -notmatch 'server[\\/]dist[\\/]index\.js') {
  throw "PID $processId no longer identifies this app's server. Refusing to terminate an unrelated process; remove .runtime/server.json only after checking the process."
}
Stop-Process -Id $processId -Force
Wait-Process -Id $processId -Timeout 10 -ErrorAction SilentlyContinue
Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
Write-Host 'Free Grok Bot has stopped.'
