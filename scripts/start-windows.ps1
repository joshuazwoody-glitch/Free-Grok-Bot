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

# Recover gracefully when an earlier launch (or another terminal) already owns the app port.
$listener = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
  $ownerPid = [int]$listener.OwningProcess
  $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid" -ErrorAction SilentlyContinue
  if ($owner -and $owner.ExecutablePath -match '[\\/]node\.exe
$proc = Start-Process -FilePath $node -ArgumentList @('--env-file=.env', 'server/dist/index.js') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
Start-Sleep -Seconds 2
$running = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if (-not $running) {
  if (Test-Path $stderr) {
    Write-Host '--- Server error log ---'
    Get-Content -Path $stderr -Tail 80
  }
  if (Test-Path $stdout) {
    Write-Host '--- Server output log ---'
    Get-Content -Path $stdout -Tail 80
  }
  throw "Server exited during startup. Logs are shown above and saved in .runtime."
}
$metadata = [ordered]@{ pid = $proc.Id; startTimeTicks = $running.StartTime.ToUniversalTime().Ticks }
$metadata | ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
Write-Host "Free Grok Bot started (PID $($proc.Id))."
Write-Host "Open http://localhost:8787 in your browser."
if (-not $NoBrowser) { Start-Process 'http://localhost:8787' }
 -and $owner.CommandLine -match 'server[\\/]dist[\\/]index\.js') {
    try {
      $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8787/api/health' -TimeoutSec 3
      if ($health.ok -eq $true) {
        $running = Get-Process -Id $ownerPid -ErrorAction Stop
        @{ pid = $ownerPid; startTimeTicks = $running.StartTime.ToUniversalTime().Ticks } |
          ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
        Write-Host "Free Grok Bot is already running and healthy on port 8787 (PID $ownerPid)."
        if (-not $NoBrowser) { Start-Process 'http://localhost:8787' }
        exit 0
      }
    } catch {
      Write-Warning "A Free Grok Bot process owns port 8787 (PID $ownerPid), but its health check did not pass."
      Write-Warning "Check .runtime\server.log and .runtime\server-error.log before stopping it."
      throw
    }
  }
  throw "Port 8787 is already in use by PID $ownerPid ($($owner.Name)). Close the other application or stop the other Free Grok Bot instance, then run start.bat again. No process was stopped automatically."
}

$node = (Get-Command node.exe -ErrorAction Stop).Source
$proc = Start-Process -FilePath $node -ArgumentList @('--env-file=.env', 'server/dist/index.js') -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
Start-Sleep -Seconds 2
$running = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
if (-not $running) {
  if (Test-Path $stderr) {
    Write-Host '--- Server error log ---'
    Get-Content -Path $stderr -Tail 80
  }
  if (Test-Path $stdout) {
    Write-Host '--- Server output log ---'
    Get-Content -Path $stdout -Tail 80
  }
  throw "Server exited during startup. Logs are shown above and saved in .runtime."
}
$metadata = [ordered]@{ pid = $proc.Id; startTimeTicks = $running.StartTime.ToUniversalTime().Ticks }
$metadata | ConvertTo-Json | Set-Content -Path $pidFile -Encoding UTF8
Write-Host "Free Grok Bot started (PID $($proc.Id))."
Write-Host "Open http://localhost:8787 in your browser."
if (-not $NoBrowser) { Start-Process 'http://localhost:8787' }
