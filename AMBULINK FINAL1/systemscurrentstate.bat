@echo off
setlocal
title AMBULINK - Current System State
color 0B
REM UTF-8 so the table/box characters render correctly in the console.
chcp 65001 >nul 2>&1

REM ============================================================================
REM  AMBULINK  -  systemscurrentstate.bat
REM ----------------------------------------------------------------------------
REM  Prints a point-in-time SNAPSHOT of every actor in the system so you can see
REM  "who is live right now" BEFORE running a test. Tables (by actor) show:
REM
REM    1. AMBULANCE UNITS ON DUTY  - deployed driver + ambulance = one unit
REM         (a deployed driver with LIVE GPS = an AVAILABLE ambulance), with the
REM         driver name + phone, tenant, GPS position/age, and AVAILABLE? verdict.
REM    2. CLIENTS                  - logged-in clients (and any streaming a
REM         tracking GPS), with phone, tenant and GPS.
REM    3. ADMINS & OPERATORS       - approval/dispatch authority per ACTIVE tenant,
REM         with phone, logged-in state and whether each admin is REACHABLE.
REM    4. SUMMARY BY TENANT        - units / admins / "emergency-ready?" at a glance.
REM
REM  Reads the SAME live sources the system uses: MySQL (deployments, users,
REM  tenants, ambulances) + Redis (sessions, live GPS, admin Busy flags).
REM  Read-only - it changes NOTHING. The backend does NOT need to be running,
REM  but MySQL + Redis do (they are part of the running system).
REM ============================================================================

set "ROOT=%~dp0"

REM -- Node present? -----------------------------------------------------------
node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [FATAL] Node.js is not installed or not on PATH.
    pause & exit /b 1
)

REM -- backend\.env present (DB + Redis connection details)? --------------------
if not exist "%ROOT%backend\.env" (
    color 0C
    echo  [FATAL] backend\.env not found - cannot connect to MySQL/Redis.
    pause & exit /b 1
)

pushd "%ROOT%backend"
node scripts\systems-current-state.js
set "RC=%ERRORLEVEL%"
popd

echo.
if not "%RC%"=="0" (
    color 0E
    echo  [WARN] Snapshot ended with an error - is MySQL + Redis running? ^(run startsystem.bat^)
)
echo.
pause
endlocal
