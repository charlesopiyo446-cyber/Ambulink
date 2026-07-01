@echo off
setlocal
title AMBULINK - Get Login Credentials
color 0B

REM ============================================================================
REM  AMBULINK  -  getcredentials.bat
REM ----------------------------------------------------------------------------
REM  Prints a TABLE of every system login: user type (role), name, login phone,
REM  tenant/hospital, and PASSWORD. Passwords are stored as one-way bcrypt
REM  hashes, so this verifies each account's hash against the project's known
REM  default / seed / test passwords and shows the matching one; accounts with a
REM  changed password show "(custom - unknown)" since a hash cannot be reversed.
REM
REM  100%% READ-ONLY: it opens its own short-lived DB connection and runs SELECT
REM  only. It does NOT start, stop, or modify anything - so it never interferes
REM  with the running backend, MySQL, Redis, or the tunnels. Safe to run anytime.
REM
REM  Usage:
REM    getcredentials.bat            (all accounts)
REM    getcredentials.bat driver     (only roles containing "driver")
REM    getcredentials.bat admin      (only roles containing "admin")
REM ============================================================================

set "ROOT=%~dp0"

node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [FATAL] Node.js is not installed or not on PATH - cannot read credentials.
    pause & exit /b 1
)

if not exist "%ROOT%backend\node_modules\bcrypt" (
    color 0C
    echo  [FATAL] backend dependencies missing - run:  cd backend ^&^& npm install
    pause & exit /b 1
)

pushd "%ROOT%backend"
node scripts\get-credentials.js %1
set "RC=%ERRORLEVEL%"
popd

if not "%RC%"=="0" (
    color 0E
    echo.
    echo  Could not read credentials. Is MySQL running? Start it with startsystem.bat.
)
echo.
pause
endlocal
