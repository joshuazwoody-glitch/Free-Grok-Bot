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
