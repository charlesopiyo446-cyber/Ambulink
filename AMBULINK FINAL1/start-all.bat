@echo off
setlocal EnableDelayedExpansion
title AMBULINK — System Launcher v3.0.0
color 0A

echo.
echo  ===========================================================
echo   AMBULINK Emergency Dispatch System  ^|  v3.0.0
echo   Force-restart all services + Android APK rebuild
echo  ===========================================================
echo.
echo  Usage:  start-all.bat  [options]
echo.
echo    (no flags)        Kill existing services, rebuild APK, restart everything
echo    --skip-build      Skip Gradle rebuild — launch APK already on device
echo    --skip-android    Skip all Android steps (no build, install, or launch)
echo    --keep-running    Legacy: skip services that are already running
echo.
echo  Examples:
echo    start-all.bat                 (full restart + rebuild)
echo    start-all.bat --skip-build    (quick restart, keep existing APK)
echo    start-all.bat --skip-android  (backend + web + Metro only)
echo.

:: ── Node.js check ────────────────────────────────────────────────────────────
node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [FATAL] Node.js is not installed or not on PATH.
    echo.
    echo          Install Node.js v20 or later from https://nodejs.org
    echo.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node --version 2^>nul') do set NODE_VER=%%v
echo  Node.js !NODE_VER! detected.

:: ── Verify orchestrator script ───────────────────────────────────────────────
if not exist "%~dp0start-all.js" (
    color 0C
    echo  [FATAL] start-all.js not found at: %~dp0
    echo.
    pause
    exit /b 1
)

:: ── Verify backend .env ──────────────────────────────────────────────────────
if not exist "%~dp0backend\.env" (
    color 0C
    echo  [FATAL] backend\.env not found.
    echo.
    echo          Copy backend\.env.example to backend\.env and fill in:
    echo            DB_HOST, DB_USER, DB_PASSWORD, DB_NAME
    echo            FIREBASE_SERVICE_ACCOUNT, FIREBASE_DATABASE_URL
    echo            GOOGLE_MAPS_API_KEY
    echo            JWT_PRIVATE_KEY, JWT_PUBLIC_KEY
    echo.
    pause
    exit /b 1
)

:: ── Verify web .env ──────────────────────────────────────────────────────────
if not exist "%~dp0web\.env" (
    color 0E
    echo  [WARN] web\.env not found — web dashboard may not connect to Firebase or backend.
    echo.
)

echo  Pre-checks passed.  Starting orchestrator...
echo  Ctrl+C to stop all services, or run stop-all.bat in another window.
echo.

:: Pass ALL CLI arguments through to the Node orchestrator unchanged (%*)
node "%~dp0start-all.js" %*
set EXIT_CODE=!errorlevel!

if !EXIT_CODE! neq 0 (
    color 0C
    echo.
    echo  [ERROR] Startup failed  ^(exit code !EXIT_CODE!^).
    echo.
    echo  Troubleshooting:
    echo    1. MySQL    — XAMPP at C:\xampp?  mysqld.exe present?
    echo    2. Redis    — Redis at C:\Redis?  redis-server.exe present?
    echo    3. Env      — backend\.env has valid Firebase + Maps credentials?
    echo    4. Deps     — run "npm install" inside backend\, web\, and mobile\
    echo    5. Logs     — check backend\logs\ for server errors
    echo    6. Android  — try  start-all.bat --skip-build  if Gradle fails
    echo    7. Ports    — something else using 3000, 6379, or 3306?
    echo.
)

endlocal
pause
