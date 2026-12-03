@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot

if not exist ".env" (
  echo Configuration is missing. Please double-click installer.bat first.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if not exist "node_modules" (
  echo Dependencies are missing. Please double-click installer.bat first.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if not exist "server\dist\index.js" (
  echo The production build is missing. Please double-click installer.bat first.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if not exist "web\dist\index.html" (
  echo The web app build is missing. Please double-click installer.bat first.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Run installer.bat again.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
if errorlevel 1 (
  echo Node.js 22.22.3 or newer is required. Run installer.bat again.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if "%TEAMMATES_NO_BROWSER%"=="1" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-windows.ps1" -NoBrowser
) else (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-windows.ps1"
)
if errorlevel 1 (
  echo.
  echo Could not start Free Grok Bot. See the message above and .runtime\server-error.log.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
echo.
echo Free Grok Bot is running in the background.
echo Use stop.bat to shut it down. Run start.bat again next time.
if not "%TEAMMATES_NO_PAUSE%"=="1" pause
