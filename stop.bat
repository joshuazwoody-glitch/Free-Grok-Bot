@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Stop Free Grok Bot

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-windows.ps1"
if errorlevel 1 (
  echo.
  echo Could not stop Free Grok Bot automatically. See the message above.
  if not "%TEAMMATES_NO_PAUSE%"=="1" pause
  exit /b 1
)
echo.
if not "%TEAMMATES_NO_PAUSE%"=="1" pause
