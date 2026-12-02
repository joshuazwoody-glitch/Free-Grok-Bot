@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot

if not exist ".env" (
  echo Configuration is missing. Please double-click installer.bat first.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Dependencies are missing. Please double-click installer.bat first.
  pause
  exit /b 1
)
if not exist "server\dist\index.js" (
  echo The production build is missing. Please double-click installer.bat first.
  pause
  exit /b 1
)
if not exist "web\dist\index.html" (
  echo The web app build is missing. Please double-click installer.bat first.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Run installer.bat again.
  pause
  exit /b 1
)
node -e "const fs=require('node:fs');const s=fs.readFileSync('.env','utf8');const keys=['XAI_API_KEY','COMPOSIO_API_KEY','ORGO_API_KEY','ORGO_WORKSPACE_ID','SESSION_SECRET'];const missing=keys.filter(k=>{const m=s.match(new RegExp('^'+k+'=(.*)
if errorlevel 1 (
  echo.
  echo Could not start Free Grok Bot. See the message above and .runtime\server-error.log.
  pause
  exit /b 1
)
echo.
echo Free Grok Bot is running in the background.
echo Use stop.bat to shut it down. Run start.bat again next time.
pause
,'m'));return !m||!m[1].split('#')[0].trim()});if(missing.length){console.error('Missing required .env settings: '+missing.join(', '));process.exit(1)}"
if errorlevel 1 (
  echo.
  echo Fill in the required credentials in .env, save it, then run start.bat again.
  start "" notepad.exe ".env"
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-windows.ps1"
if errorlevel 1 (
  echo.
  echo Could not start Free Grok Bot. See the message above and .runtime\server-error.log.
  pause
  exit /b 1
)
echo.
echo Free Grok Bot is running in the background.
echo Use stop.bat to shut it down. Run start.bat again next time.
pause
