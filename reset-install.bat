@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot - Full Clean Reinstall

echo ==========================================
echo   FREE GROK BOT - FULL CLEAN REINSTALL
echo ==========================================
echo.
echo This installs the NEW extracted version into one permanent folder:
echo   %%LOCALAPPDATA%%\Programs\Free-Grok-Bot
echo.
echo Old server copies will be stopped. Old settings and database data
echo are backed up before the new install starts with a clean profile.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\full-reset-windows.ps1" -SourceRoot "%~dp0"
if errorlevel 1 (
  echo.
  echo FULL RESET DID NOT COMPLETE. Read the error above.
  pause
  exit /b 1
)
exit /b 0
