@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot - Full Clean Reinstall

for %%I in ("%~dp0.") do set "SOURCE_DIR=%%~fI"
for %%I in ("%LOCALAPPDATA%\Programs\Free-Grok-Bot") do set "INSTALLED_DIR=%%~fI"
if /I "%SOURCE_DIR%"=="%INSTALLED_DIR%" (
  echo This is the installed app folder, not a freshly extracted ZIP.
  echo Download and extract the newest Windows ZIP, then run reset-install.bat from that extracted folder.
  pause
  exit /b 1
)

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
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\full-reset-windows.ps1" -SourceRoot "%SOURCE_DIR%"
if errorlevel 1 (
  echo.
  echo FULL RESET DID NOT COMPLETE. Read the error above.
  pause
  exit /b 1
)
exit /b 0
