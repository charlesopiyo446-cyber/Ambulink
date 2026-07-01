@echo off
setlocal EnableDelayedExpansion
title AMBULINK - Refresh System (apply new changes)
color 0B

REM ============================================================================
REM  AMBULINK  -  refreshsystem.bat
REM ----------------------------------------------------------------------------
REM  Applies the latest code changes everywhere:
REM     1. Restart the backend (Node) so it runs the newest server code
REM     2. Rebuild the web dashboard (tsc + vite build) + restart its dev server
REM     3. Rebuild the Android APK and (re)install it on the connected device
REM
REM  The internet tunnels (ngrok + cloudflared) from startsystem.bat keep running
REM  and reconnect to the restarted backend automatically - they are NOT touched,
REM  so the system stays reachable on the same public URLs across a refresh.
REM ============================================================================

set "ROOT=%~dp0"

echo.
echo  ===========================================================
echo   AMBULINK  -  Refreshing system to apply new changes
echo  ===========================================================
echo.

node --version >nul 2>&1
if errorlevel 1 ( color 0C & echo  [FATAL] Node.js not found on PATH. & pause & exit /b 1 )

REM ---------------------------------------------------------------------------
REM  1. Rebuild the web dashboard (typecheck + production build)
REM     Non-fatal: a TS error here should not block restarting the live system.
REM ---------------------------------------------------------------------------
echo  [1/4] Rebuilding the web dashboard (tsc + vite build) ...
pushd "%ROOT%web"
call npm run build
if errorlevel 1 (
    color 0E
    echo        [WARN] web build reported errors - see above. The dev server will
    echo               still serve the latest source via HMR after restart.
    color 0B
) else (
    echo        Web build OK.
)
popd

REM ---------------------------------------------------------------------------
REM  2. Stop ONLY the old core supervisor (backend/web/metro) so they restart
REM     cleanly. The ngrok (4040) and cloudflared tunnels are deliberately NOT
REM     touched - they stay up and simply reconnect to the restarted backend, so
REM     the public URLs and connectivity are KEPT UNCHANGED across the refresh.
REM ---------------------------------------------------------------------------
echo  [2/4] Stopping ONLY the previous core services (tunnels kept running) ...
taskkill /F /T /FI "WINDOWTITLE eq AMBULINK Core*" >nul 2>&1
REM Free the core ports + clear any conflicting process via the shared helper.
REM It force-frees 3000/5173/8081, KEEPS MySQL/Redis, and never kills a healthy
REM ngrok(4040)/cloudflared tunnel - so connectivity is preserved across refresh.
pushd "%ROOT%backend"
node scripts\free-ports.js
popd
timeout /t 2 >nul
echo        Old backend / web / metro stopped. ngrok + cloudflared left untouched.

REM ---------------------------------------------------------------------------
REM  3. Restart backend + web + metro AND rebuild + install the mobile APK
REM     (full orchestrator run = restart Node backend, fresh Vite, fresh Metro,
REM      gradle assembleDebug -> adb install -r -> launch on the connected phone)
REM ---------------------------------------------------------------------------
echo  [3/4] Restarting backend + web + metro and rebuilding/installing the mobile app ...
echo        (Gradle build can take several minutes on the first run - watch the
echo         "AMBULINK Core" window for progress. No device = mobile step skipped.)
start "AMBULINK Core (backend + web + metro)" cmd /k node "%ROOT%start-all.js"

REM ---------------------------------------------------------------------------
REM  4. Wait for the backend to come back healthy, then show endpoints
REM ---------------------------------------------------------------------------
echo  [4/4] Waiting for the backend to come back healthy ...
set /a _tries=0
:waithealth
curl -s -m 2 http://localhost:3000/health >nul 2>&1
if not errorlevel 1 goto healthy
set /a _tries+=1
if !_tries! GEQ 90 (
    color 0E
    echo        [WARN] Backend not healthy yet - check the "AMBULINK Core" window.
    goto afterhealth
)
timeout /t 2 >nul
goto waithealth
:healthy
echo        Backend is healthy again.
:afterhealth

echo.
pushd "%ROOT%backend"
node scripts\print-endpoints.js
popd

echo.
echo  ===========================================================
echo   Refresh complete. Backend restarted, web rebuilt, and the
echo   mobile APK rebuilt + installed on the connected device
REM    (if one was attached). Tunnels kept running across the refresh.
echo.
echo   Verify everything:  checksystemstatus.bat
echo  ===========================================================
echo.
pause
endlocal
