param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtime = Join-Path $root '.runtime'
$pidFile = Join-Path $runtime 'server.json'
$stdout = Join-Path $runtime 'server.log'
$stderr = Join-Path $runtime 'server-error.log'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null

function Get-AppProcess([int]$ProcessId) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction SilentlyContinue
  if (-not $proc) { return $null }
  if ($proc.ExecutablePath -notmatch '[\\/]node\.exe$' -or $proc.CommandLine -notmatch 'server[\\/]dist[\\/]index\.js') {
    throw "PID $ProcessId is not the Free Grok Bot server. Refusing to touch an unrelated process."
  }
  return $proc
}

if (Test-Path $pidFile) {
  try {
    $saved = Get-Content $pidFile -Raw | ConvertFrom-Json
    $existing = Get-Process -Id ([int]$saved.pid) -ErrorAction SilentlyContinue
    if ($existing -and $existing.StartTime.ToUniversalTime().Ticks -eq [long]$saved.startTimeTicks) {
      $null = Get-AppProcess ([int]$saved.pid)
      Write-Host "Free Grok Bot is already running (PID $($saved.pid))."
      if (-not $NoBrowser) { Start-Process 'http://localhost:8787' }
      exit 0
    }
  } catch {
    if ($_.Exception.Message -like '*Refusing to touch*') { throw }
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

$node = (Get-Command node.exe -ErrorAction Stop).Source
$proc = Start-Process -FilePath $node -ArgumentList @('--env-file-if-exists=.env', 'server/dist/index.js') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
Start-Sleep -Seconds 3
$running = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if (-not $running) {
  $detail = if (Test-Path $stderr) { (Get-Content $stderr -Raw).Trim() } else { 'No startup error log was produced.' }
  throw "Server exited during startup. $detail"
}
$metadata = [ordered]@{ pid = $proc.Id; startTimeTicks = $running.StartTime.ToUniversalTime().Ticks }
$metadata | ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
Write-Host "Free Grok Bot started (PID $($proc.Id))."
Write-Host "Open http://localhost:8787 in your browser."
if (-not $NoBrowser) { Start-Process 'http://localhost:8787' }
