param(
  [string]$SourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step([string]$Message) {
  Write-Host ''
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Copy-BackupItem([string]$Source, [string]$Destination) {
  if (Test-Path -LiteralPath $Source) {
    $parent = Split-Path -Parent $Destination
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
    Copy-Item -LiteralPath $Source -Destination $Destination -Recurse -Force
  }
}

function Set-FreeGrokShortcut([string]$ShortcutPath, [string]$Launcher) {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($ShortcutPath)
  $shortcut.TargetPath = $Launcher
  $shortcut.Arguments = ''
  $shortcut.WorkingDirectory = Split-Path -Parent $Launcher
  $shortcut.Description = 'Launch the current Free Grok Bot installation'
  $shortcut.Save()
}

function Set-LegacyLauncher([string]$Folder, [string]$FileName, [string]$NewTarget, [string]$BackupFolder) {
  $oldPath = Join-Path $Folder $FileName
  if (-not (Test-Path -LiteralPath $oldPath)) { return }
  if ($BackupFolder) {
    $savedPath = Join-Path (Join-Path $BackupFolder 'launchers') $FileName
    if (-not (Test-Path -LiteralPath $savedPath)) {
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $savedPath) | Out-Null
      Copy-Item -LiteralPath $oldPath -Destination $savedPath -Force
    }
  }
  $forwarder = @(
    '@echo off',
    'setlocal EnableExtensions',
    'echo This was an older Free Grok Bot launcher.',
    'echo Opening the current installation instead...',
    ('call "' + $NewTarget + '" %*'),
    'exit /b %ERRORLEVEL%'
  ) -join "`r`n"
  Set-Content -LiteralPath $oldPath -Value $forwarder -Encoding ASCII
}

$SourceRoot = [IO.Path]::GetFullPath(([string]$SourceRoot).Trim().Trim('"'))
$TargetRoot = Join-Path $env:LOCALAPPDATA 'Programs\Free-Grok-Bot'
$Launcher = Join-Path $TargetRoot 'Free-Grok-Bot.bat'
$Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackupRoot = Join-Path ([Environment]::GetFolderPath('MyDocuments')) "Free-Grok-Bot-Backups\reset-$Timestamp"

$required = @('package.json', 'package-lock.json', '.env.example', 'installer.bat', 'start.bat', 'stop.bat', 'Free-Grok-Bot.bat', 'server', 'web')
foreach ($item in $required) {
  if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot $item))) {
    throw "The extracted update package is incomplete: missing $item. Extract the entire new ZIP and run reset-install.bat from that folder."
  }
}
if ([IO.Path]::GetFullPath($SourceRoot).TrimEnd('\') -ieq [IO.Path]::GetFullPath($TargetRoot).TrimEnd('\')) {
  throw 'Run reset-install.bat from the newly extracted ZIP folder, not from inside the old installed app folder.'
}

Write-Host 'FREE GROK BOT — FULL CLEAN REINSTALL' -ForegroundColor White
Write-Host "New source: $SourceRoot"
Write-Host "New install: $TargetRoot"
Write-Host "Backup:     $BackupRoot"
Write-Host ''
Write-Host 'This will stop old Free Grok Bot servers, replace the canonical installed app,'
Write-Host 'rebuild dependencies and the web app, and point known shortcuts at the new install.'
Write-Host 'Your old .env, database, chats, memories, and Bot workspaces are backed up first.'
Write-Host 'The new installation starts with a clean database and local Ollama/Docker defaults.'
Write-Host ''
$confirm = Read-Host 'Type RESET to continue'
if ($confirm -cne 'RESET') {
  Write-Host 'Reset cancelled. No files were changed.' -ForegroundColor Yellow
  exit 0
}

Write-Step 'Stopping old Free Grok Bot server processes'
$processes = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
  Where-Object {
    $_.CommandLine -and
    $_.CommandLine -match '(?i)server[\\/]+dist[\\/]+index\.js'
  })

foreach ($item in $processes) {
  $pidToStop = [int]$item.ProcessId
  Write-Host "Stopping Free Grok Bot Node server PID $pidToStop"
  Stop-Process -Id $pidToStop -Force -ErrorAction SilentlyContinue
}
foreach ($item in $processes) {
  Wait-Process -Id ([int]$item.ProcessId) -Timeout 10 -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 2

Write-Step 'Backing up existing app data and settings'
New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
if (Test-Path -LiteralPath $TargetRoot) {
  Copy-BackupItem -Source (Join-Path $TargetRoot '.env') -Destination (Join-Path $BackupRoot '.env')
  Copy-BackupItem -Source (Join-Path $TargetRoot 'data') -Destination (Join-Path $BackupRoot 'data')
  Copy-BackupItem -Source (Join-Path $TargetRoot '.runtime') -Destination (Join-Path $BackupRoot '.runtime')
  $backupNote = @"
Free Grok Bot reset backup
Created: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
Original install: $TargetRoot

This backup preserves the old .env, SQLite database, chat history, Bot memories,
Bot workspace folders, and runtime logs. The new installation deliberately starts
with a clean data folder. Keep this backup private because .env may contain API keys.
"@
  Set-Content -LiteralPath (Join-Path $BackupRoot 'BACKUP-INFO.txt') -Value $backupNote -Encoding UTF8
  Remove-Item -LiteralPath $TargetRoot -Recurse -Force
}

Write-Step 'Finding older extracted installs and preserving their user data'
$searchRoots = @(
  (Join-Path $env:USERPROFILE 'Downloads'),
  (Join-Path $env:USERPROFILE 'Desktop'),
  (Join-Path $env:USERPROFILE 'Documents'),
  $env:LOCALAPPDATA,
  (Join-Path $env:LOCALAPPDATA 'Programs')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }

$legacyIndex = 0
$legacyInstallations = @()
foreach ($searchRoot in $searchRoots) {
  $folders = Get-ChildItem -LiteralPath $searchRoot -Directory -Force -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '(?i)free[\s_-]*grok[\s_-]*bot|local[\s_-]*grokbot|orgo[\s_-]*teammates|grokbot' }
  foreach ($folder in $folders) {
    $legacyPath = [IO.Path]::GetFullPath($folder.FullName).TrimEnd('\')
    if ($legacyPath -ieq $SourceRoot.TrimEnd('\') -or $legacyPath -ieq $TargetRoot.TrimEnd('\')) { continue }
    if (-not (Test-Path -LiteralPath (Join-Path $legacyPath 'package.json'))) { continue }
    $package = $null
    try { $package = Get-Content -LiteralPath (Join-Path $legacyPath 'package.json') -Raw | ConvertFrom-Json } catch { continue }
    if ($package.name -notmatch '(?i)orgo-teammates|local-grokbot|free-grok-bot' -or -not (Test-Path -LiteralPath (Join-Path $legacyPath 'server'))) { continue }

    $legacyIndex++
    $safeName = ($folder.Name -replace '[^A-Za-z0-9._-]', '_')
    $legacyBackup = Join-Path $BackupRoot ("legacy-{0}-{1}" -f $legacyIndex, $safeName)
    Copy-BackupItem -Source (Join-Path $legacyPath '.env') -Destination (Join-Path $legacyBackup '.env')
    Copy-BackupItem -Source (Join-Path $legacyPath 'data') -Destination (Join-Path $legacyBackup 'data')
    Copy-BackupItem -Source (Join-Path $legacyPath '.runtime') -Destination (Join-Path $legacyBackup '.runtime')
    $legacyInstallations += [pscustomobject]@{ Path = $legacyPath; Backup = $legacyBackup }
    Write-Host "Preserved user data from old installation: $legacyPath"
  }
}
if ($legacyIndex -eq 0) {
  Write-Host 'No additional old extracted installations were found in Downloads, Desktop, Documents, or Programs.'
}
$backupNote = @"
Free Grok Bot full-reset backup
Created: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')

This folder contains any old .env files, SQLite databases, chat history, Bot memories,
Bot workspace directories, and runtime logs discovered during the reset. The new
installation starts with a clean data folder. Previous API keys are not copied into
the new profile. Keep these backups private because .env files may contain secrets.
"@
Set-Content -LiteralPath (Join-Path $BackupRoot 'BACKUP-INFO.txt') -Value $backupNote -Encoding UTF8

Write-Step 'Installing the new version into one stable Windows location'
New-Item -ItemType Directory -Force -Path $TargetRoot | Out-Null
$copyArgs = @(
  $SourceRoot, $TargetRoot, '/E', '/R:2', '/W:1', '/NFL', '/NDL', '/NP',
  '/XD', '.git', 'node_modules', 'data', '.runtime', '.venv-whisper', 'logs', 'updates', 'backups',
  'local-models', 'vms', 'computers', 'browser-profiles', 'files',
  '/XF', '.env'
)
& robocopy.exe @copyArgs | Out-Null
$copyExit = $LASTEXITCODE
if ($copyExit -gt 7) { throw "Copying the new app failed (robocopy exit $copyExit). The backup remains at $BackupRoot." }

Write-Step 'Running the new installer in the new permanent folder'
Push-Location $TargetRoot
try {
  & (Join-Path $TargetRoot 'installer.bat')
  if ($LASTEXITCODE -ne 0) {
    throw "The new installer failed (exit $LASTEXITCODE). Your previous data backup is at $BackupRoot."
  }
} finally {
  Pop-Location
}

if (-not (Test-Path -LiteralPath (Join-Path $TargetRoot 'server\dist\index.js')) -or
    -not (Test-Path -LiteralPath (Join-Path $TargetRoot 'web\dist\index.html'))) {
  throw "The new application build is incomplete. Rerun installer.bat in $TargetRoot. Backup: $BackupRoot"
}

Write-Step 'Neutralizing old launchers so they cannot start stale copies'
foreach ($legacy in $legacyInstallations) {
  Set-LegacyLauncher -Folder $legacy.Path -FileName 'start.bat' -NewTarget (Join-Path $TargetRoot 'start.bat') -BackupFolder $legacy.Backup
  Set-LegacyLauncher -Folder $legacy.Path -FileName 'stop.bat' -NewTarget (Join-Path $TargetRoot 'stop.bat') -BackupFolder $legacy.Backup
  Set-LegacyLauncher -Folder $legacy.Path -FileName 'installer.bat' -NewTarget (Join-Path $TargetRoot 'installer.bat') -BackupFolder $legacy.Backup
  Set-LegacyLauncher -Folder $legacy.Path -FileName 'Free-Grok-Bot.bat' -NewTarget $Launcher -BackupFolder $legacy.Backup
  Set-LegacyLauncher -Folder $legacy.Path -FileName 'reset-install.bat' -NewTarget $Launcher -BackupFolder $legacy.Backup
}
# The extracted ZIP folder is setup media now; redirect its ordinary launchers too.
Set-LegacyLauncher -Folder $SourceRoot -FileName 'start.bat' -NewTarget (Join-Path $TargetRoot 'start.bat') -BackupFolder $null
Set-LegacyLauncher -Folder $SourceRoot -FileName 'stop.bat' -NewTarget (Join-Path $TargetRoot 'stop.bat') -BackupFolder $null
Set-LegacyLauncher -Folder $SourceRoot -FileName 'installer.bat' -NewTarget (Join-Path $TargetRoot 'installer.bat') -BackupFolder $null
Set-LegacyLauncher -Folder $SourceRoot -FileName 'Free-Grok-Bot.bat' -NewTarget $Launcher -BackupFolder $null
Set-LegacyLauncher -Folder $SourceRoot -FileName 'reset-install.bat' -NewTarget $Launcher -BackupFolder $null

Write-Step 'Removing old Free Grok Bot Docker microVMs'
$sbx = Get-Command sbx -ErrorAction SilentlyContinue
if ($sbx) {
  try {
    $sandboxText = & $sbx.Source '--no-input' 'ls' '--json' 2>$null
    if ($LASTEXITCODE -eq 0 -and $sandboxText) {
      $sandboxJson = ($sandboxText -join [Environment]::NewLine)
      $sandboxes = @(ConvertFrom-Json -InputObject $sandboxJson)
      $oldSandboxes = @($sandboxes | Where-Object { $_.name -and $_.name -match '^fgb-' })
      if ($oldSandboxes.Count -gt 0) {
        Write-Host "Found $($oldSandboxes.Count) old Free Grok Bot sandbox(s):"
        $oldSandboxes | ForEach-Object { Write-Host "  $($_.name)" }
        $removeVm = Read-Host 'Remove these old fgb-* microVMs? Their old host workspaces are preserved in the backup where available [Y/N]'
        if ($removeVm -match '^(?i)y(es)?$') {
          foreach ($sandbox in $oldSandboxes) {
            & $sbx.Source '--no-input' 'rm' '--force' ([string]$sandbox.name)
            if ($LASTEXITCODE -ne 0) { Write-Warning "Could not remove sandbox $($sandbox.name). You can inspect it later with sbx ls." }
          }
        }
      } else {
        Write-Host 'No old Free Grok Bot microVMs were found.'
      }
    } else {
      Write-Warning 'Could not list Docker Sandboxes. The app is installed; old microVMs were left untouched.'
    }
  } catch {
    Write-Warning "Docker Sandbox cleanup was skipped: $($_.Exception.Message)"
  }
} else {
  Write-Host 'Docker sbx CLI is not installed yet. The new installer can install it later.'
}

Write-Step 'Updating Desktop and Start Menu shortcuts'
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$taskbar = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
$publicDesktop = Join-Path $env:PUBLIC 'Desktop'
$shortcutRoots = @($desktop, $startMenu, $taskbar, $publicDesktop) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
$shell = New-Object -ComObject WScript.Shell
foreach ($root in $shortcutRoots) {
  Get-ChildItem -LiteralPath $root -Filter '*.lnk' -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      $existing = $shell.CreateShortcut($_.FullName)
      $target = [string]$existing.TargetPath
      if ($_.BaseName -match '(?i)free[\s_-]*grok[\s_-]*bot|orgo[\s_-]*teammates' -or
          $target -match '(?i)free[\s_-]*grok[\s_-]*bot|orgo[\s_-]*teammates|local[\s_-]*grokbot') {
        Set-FreeGrokShortcut -ShortcutPath $_.FullName -Launcher $Launcher
      }
    } catch {
      Write-Warning "Could not update shortcut $($_.FullName): $($_.Exception.Message)"
    }
  }
}
Set-FreeGrokShortcut -ShortcutPath (Join-Path $desktop 'Free Grok Bot.lnk') -Launcher $Launcher
if (Test-Path -LiteralPath $startMenu) {
  Set-FreeGrokShortcut -ShortcutPath (Join-Path $startMenu 'Free Grok Bot.lnk') -Launcher $Launcher
}

Write-Step 'Reset complete'
Write-Host 'Use the new Desktop shortcut: Free Grok Bot'
Write-Host "New install: $TargetRoot"
Write-Host "Old data backup: $BackupRoot"
Write-Host 'Only the new canonical installation is linked by the updated shortcuts.'
Write-Host 'Old extracted folders remain available, but their old launchers now forward to the new install.'
Start-Process -FilePath $env:ComSpec -ArgumentList @('/c', ('"' + $Launcher + '"')) -WorkingDirectory $TargetRoot
