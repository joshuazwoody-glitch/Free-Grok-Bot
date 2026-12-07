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
echo   5. Full clean reinstall (new extracted ZIP)
echo   6. Exit
echo.
echo Updates are available inside the app under Settings.
echo Full reset backs up old data and installs one clean current copy.
echo.
choice /C 123456 /N /M "Choose an action [1-6]: "
if errorlevel 6 goto done
if errorlevel 5 goto reset_app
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

:reset_app
call "%~dp0reset-install.bat"
goto menu

:open_app
start "" "http://localhost:8787"
goto menu

:done
exit /b 0
