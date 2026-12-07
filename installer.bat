@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot - first-time setup

echo ==========================================
echo   Free Grok Bot - one-time installation
echo ==========================================
echo.
echo For a full clean reinstall from a newly extracted ZIP, run reset-install.bat.
echo It stops old app servers, backs up old data, installs one permanent new copy,
echo and updates the Desktop/Start Menu shortcuts.

where node >nul 2>nul
if errorlevel 1 goto install_node
for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR goto install_node
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
if not errorlevel 1 goto node_ready

echo Node.js %NODE_MAJOR% is installed, but version 22.22.3 or newer is required.
:install_node
where winget >nul 2>nul
if errorlevel 1 (
  echo Windows Package Manager (winget) was not found.
  echo Install Node.js 22.22.3 or newer from https://nodejs.org/en/download
  echo Then close this window, open a new one, and run installer.bat again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
echo Installing or upgrading Node.js LTS with winget...
winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements
if errorlevel 1 winget upgrade --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements
set "PATH=%ProgramFiles%\nodejs;%ProgramFiles(x86)%\nodejs;%APPDATA%\npm;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was installed or updated, but this window cannot find it yet.
  echo Close this window, open a new one, and run installer.bat again.
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR goto node_version_error
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
if errorlevel 1 goto node_version_error
:node_ready
echo Using Node.js:
node --version
if not exist ".env" (
  echo Creating your private local configuration from .env.example...
  copy ".env.example" ".env" >nul
  if errorlevel 1 (
    echo ERROR: Could not create .env. Check that .env.example exists.
    pause
    exit /b 1
  )
  rem Production serves the web app from the API server, so OAuth returns to port 8787.
  node -e "const fs=require('node:fs');const p='.env';let s=fs.readFileSync(p,'utf8');s=s.replace(/^APP_URL=http:\/\/localhost:5173(?=\s*(?:#|$))/m,'APP_URL=http://localhost:8787');fs.writeFileSync(p,s)"
  if errorlevel 1 (
    echo ERROR: Could not configure the local app URL.
    pause
    exit /b 1
  )
)
echo Creating a session secret only if one is not already configured...
node -e "const fs=require('node:fs');const c=require('node:crypto');const p='.env';let s=fs.readFileSync(p,'utf8');if(/^SESSION_SECRET=\s*(?:#.*)?$/m.test(s)){s=s.replace(/^SESSION_SECRET=\s*(?:#.*)?$/m,'SESSION_SECRET='+c.randomBytes(32).toString('hex'));fs.writeFileSync(p,s)}"
if errorlevel 1 (
  echo ERROR: Could not prepare .env. Your existing file was not replaced.
  pause
  exit /b 1
)
echo.
echo Installing exact dependencies from package-lock.json...
rem better-sqlite3 ships the Windows N-API binary; skip npm's implicit node-gyp rebuild.
call npm ci --ignore-scripts --no-audit --no-fund
if errorlevel 1 (
  echo ERROR: Dependency installation failed. Check your internet connection and rerun installer.bat.
  pause
  exit /b 1
)
echo.
echo Checking TypeScript and building the app...
call npm run typecheck
if errorlevel 1 (
  echo ERROR: Typecheck failed. Setup is not complete; see errors above.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  echo ERROR: Build failed. Setup is not complete; see errors above.
  pause
  exit /b 1
)
echo.
echo Checking the local Docker Sandboxes runtime...
where sbx >nul 2>nul
if not errorlevel 1 goto sbx_ready
choice /C YN /M "Install Docker Sandboxes CLI now (recommended for isolated local Bot computers)"
if errorlevel 2 goto sbx_skipped
where winget >nul 2>nul
if errorlevel 1 (
  echo WARNING: winget was not found. Install Docker's sbx CLI later, then run sbx login.
  goto sbx_skipped
)
winget install -h Docker.sbx
if errorlevel 1 (
  echo WARNING: Docker Sandboxes CLI installation did not complete. You can retry later.
  goto sbx_skipped
)
:sbx_ready
echo Docker Sandboxes CLI detected.
echo Before using local Bot shells, sign in with: sbx login
echo Review the network policy with: sbx policy ls
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$f=Get-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform; if ($f.State -eq 'Enabled') { exit 0 } else { exit 1 }"
if not errorlevel 1 goto sbx_feature_ready
choice /C YN /M "Enable Windows Hypervisor Platform for local Bot computers (administrator permission; restart may be required)"
if errorlevel 2 goto sbx_feature_skipped
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$p=Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList '-NoProfile -Command Enable-WindowsOptionalFeature -Online -FeatureName HypervisorPlatform -All -NoRestart'; exit $p.ExitCode"
if errorlevel 1 goto sbx_feature_failed
echo Hypervisor Platform is enabled. Restart Windows if requested.
goto sbx_feature_ready
:sbx_feature_failed
echo WARNING: Hypervisor Platform was not enabled. Local Docker Sandboxes may not start until it is enabled.
goto sbx_feature_skipped
:sbx_feature_ready
echo Windows Hypervisor Platform is enabled.
:sbx_feature_skipped
:sbx_skipped
echo.
echo Optional: install offline speech dictation (Python 3.11 and a model download).
choice /C YN /M "Install offline dictation now"
if errorlevel 2 goto whisper_skipped
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-whisper.ps1"
if errorlevel 1 echo WARNING: Offline dictation was not installed. You can retry scripts\setup-whisper.ps1 later.
:whisper_skipped
echo.
echo Opening your private configuration file.
echo Local Ollama mode needs no API keys. Configure optional providers only if you want them:
echo Gemini: set MODEL_PROVIDER=gemini and GEMINI_API_KEY.
echo Grok and voice: set MODEL_PROVIDER=xai and XAI_API_KEY.
echo Connected apps: COMPOSIO_API_KEY. Cloud Bot computers: ORGO_API_KEY and ORGO_WORKSPACE_ID.
echo Keep this file private. Do not send it to anyone or upload it.
start "" notepad.exe ".env"
echo.
echo Setup/build completed. After saving .env, double-click start.bat to launch.
echo For a clean reinstall that replaces old launcher targets, run reset-install.bat.
echo You only need to run installer.bat again when repairing this folder.
pause
exit /b 0
:node_version_error
echo ERROR: Node.js 22.22.3 or newer is required. Install it from https://nodejs.org/en/download
start "" "https://nodejs.org/en/download"
pause
exit /b 1
