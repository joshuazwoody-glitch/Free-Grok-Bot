@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot

if not exist "node_modules" (
  echo Setup is missing. Please double-click download.bat first.
  pause
  exit /b 1
)
if not exist ".env" (
  echo Configuration is missing. Please double-click download.bat first.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not available in PATH. Run download.bat again.
  pause
  exit /b 1
)
for /f "tokens=1 delims=." %%V in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR (
  echo Could not determine Node.js version. Run download.bat again.
  pause
  exit /b 1
)
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
if errorlevel 1 (
  echo Node.js 22.22.3 or newer is required. Run download.bat again.
  pause
  exit /b 1
)
if not exist "server\dist\index.js" (
  echo The production build is missing. Please run download.bat again.
  pause
  exit /b 1
)
if not exist "web\dist\index.html" (
  echo The web app build is missing. Please run download.bat again.
  pause
  exit /b 1
)
node -e "const fs=require('node:fs');const s=fs.readFileSync('.env','utf8');const keys=['XAI_API_KEY','COMPOSIO_API_KEY','ORGO_API_KEY','ORGO_WORKSPACE_ID','SESSION_SECRET'];const missing=keys.filter(k=>{const m=s.match(new RegExp('^'+k+'=(.*)$','m'));return !m||!m[1].split('#')[0].trim()});if(missing.length){console.error('Missing required .env settings: '+missing.join(', '));process.exit(1)}"
if errorlevel 1 (
  echo.
  echo Your .env needs the required provider credentials and workspace ID.
  echo Open .env, fill in the missing values, save it, then run start.bat again.
  start "" notepad.exe ".env"
  pause
  exit /b 1
)
echo Starting Free Grok Bot at http://localhost:8787
echo Keep this window open while using the app. Press Ctrl+C to stop it.
start "" "http://localhost:8787"
call npm start
echo.
echo The app server has stopped.
pause
