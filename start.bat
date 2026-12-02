@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot

if not exist "node_modules" (
  echo Dependencies are missing. Double-click installer.bat once to install the app.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if not exist "server\dist\index.js" (
  echo The production build is missing. Double-click installer.bat once to build the app.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
if not exist "web\dist\index.html" (
  echo The web app build is missing. Double-click installer.bat once to build the app.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Double-click installer.bat to install it.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
node -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&(b>22||(b===22&&c>=3)))?0:1)"
if errorlevel 1 (
  echo Node.js 22.22.3 or newer is required. Double-click installer.bat to update it.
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
  echo Could not start Free Grok Bot.
  echo Diagnostic log: "%~dp0.runtime\server-error.log"
  if exist ".runtime\server-error.log" type ".runtime\server-error.log"
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
echo.
echo Free Grok Bot is running. Provider setup can be completed inside the app.
echo Use stop.bat to shut it down. Run start.bat again next time.
if not "%TEAMMATES_NO_PAUSE%"=="1" pause
