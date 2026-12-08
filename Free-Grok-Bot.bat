@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Free Grok Bot - Control Panel

:menu
cls
echo ==========================================
echo       FREE GROK BOT - CONTROL PANEL
echo ==========================================
echo.
echo   1. Install or repair
echo   2. Start Free Grok Bot
echo   3. Stop Free Grok Bot
echo   4. Open the web app
echo   5. Exit
echo.
echo Updates are available inside the app under Settings.
echo For a full reset, extract a fresh ZIP and run reset-install.bat there.
echo.
choice /C 12345 /N /M "Choose an action [1-5]: "
if errorlevel 5 goto done
if errorlevel 4 goto open_app
if errorlevel 3 goto stop_app
if errorlevel 2 goto start_app
if errorlevel 1 goto install_app

:install_app
call "%~dp0installer.bat"
goto menu

:start_app
set "TEAMMATES_NO_PAUSE=1"
call "%~dp0start.bat"
set "TEAMMATES_NO_PAUSE="
echo.
pause
goto menu

:stop_app
set "TEAMMATES_NO_PAUSE=1"
call "%~dp0stop.bat"
set "TEAMMATES_NO_PAUSE="
echo.
pause
goto menu

:open_app
start "" "http://localhost:8787"
goto menu

:done
exit /b 0
