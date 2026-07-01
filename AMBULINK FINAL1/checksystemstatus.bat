@echo off
setlocal
title AMBULINK - Check System Status
color 0E

REM ============================================================================
REM  AMBULINK  -  checksystemstatus.bat
REM ----------------------------------------------------------------------------
REM  A quick, plain-language health report. It checks and summarises:
REM     - Core services running?   MySQL (XAMPP), Redis, Backend, Web, Metro
REM     - Connectivity:            backend reachable to web + mobile, local AND
REM                                over the internet (ngrok), all concurrent
REM     - Fleet & staff:           drivers on duty / deployed, ambulances live on
REM                                the map, hospital/fleet admins ready
REM     - Per-hospital readiness:  who can actually accept an emergency now
REM     - Verdict:                 can a client send an emergency and reach the
REM                                nearest driver + an admin right now?
REM ============================================================================

set "ROOT=%~dp0"

node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [FATAL] Node.js is not installed or not on PATH - cannot run the status check.
    pause & exit /b 1
)

if not exist "%ROOT%backend\node_modules\mysql2" (
    color 0C
    echo  [FATAL] backend dependencies missing - run:  cd backend ^&^& npm install
    pause & exit /b 1
)

pushd "%ROOT%backend"
node scripts\system-status.js
set "RC=%ERRORLEVEL%"
popd

echo.
if "%RC%"=="0" goto sum_ready
if "%RC%"=="1" goto sum_notready
goto sum_error

:sum_ready
color 0A
echo  Summary: system is READY to handle emergencies.
goto sum_done

:sum_notready
color 0E
echo  Summary: system is NOT fully ready - see the fix list above.
goto sum_done

:sum_error
color 0C
echo  Summary: status check could not complete - exit code %RC%.
goto sum_done

:sum_done
echo.
pause
endlocal
