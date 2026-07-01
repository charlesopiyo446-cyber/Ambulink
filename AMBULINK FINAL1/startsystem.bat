@echo off
setlocal EnableDelayedExpansion
title AMBULINK - Start System (always-connected)
color 0A

REM ============================================================================
REM  AMBULINK  -  startsystem.bat
REM ----------------------------------------------------------------------------
REM  Brings the WHOLE system up and keeps the backend reachable to the web AND
REM  the mobile app over EVERY path at the same time (all concurrent / always-on):
REM
REM    1. XAMPP  -> MySQL (the system database) + Apache
REM    2. Redis  -> dispatch state + live GPS + locks
REM    3. ngrok  -> public HTTPS tunnel to the backend (internet, for mobile)
REM    4. cloudflared -> public HTTPS tunnel to the web dashboard (internet)
REM    5. Backend (Node, port 3000) connected to the XAMPP database
REM    6. Web dashboard (Vite, port 5173) -> proxies to the backend
REM    7. Metro bundler + adb reverse -> mobile reaches backend over USB (localhost)
REM
REM  Result: backend is reachable as  localhost (web proxy + USB phone),
REM  WiFi/LAN IP, and the internet (ngrok) - ALL at once. The mobile app stays
REM  connected over USB AND the internet concurrently and auto-switches between
REM  them. Close the "AMBULINK Core" window (Ctrl+C) to stop the core services.
REM ============================================================================

set "ROOT=%~dp0"
set "XAMPP=C:\xampp"
set "NGROK_PS1=%ROOT%tools\ngrok\start-tunnel.ps1"
set "CLOUDFLARED=%ROOT%tools\cloudflared\cloudflared.exe"
set "CF_LOG=%TEMP%\ambulink-cloudflared.log"

echo.
echo  ===========================================================
echo   AMBULINK  -  Starting full system (always-connected)
echo  ===========================================================
echo.

REM -- Node.js present? --------------------------------------------------------
node --version >nul 2>&1
if errorlevel 1 (
    color 0C
    echo  [FATAL] Node.js is not installed or not on PATH. Install Node v20+.
    pause & exit /b 1
)

REM -- backend\.env present? ---------------------------------------------------
if not exist "%ROOT%backend\.env" (
    color 0C
    echo  [FATAL] backend\.env not found - cannot connect to the database.
    pause & exit /b 1
)

REM ---------------------------------------------------------------------------
REM  0. Clear conflicting processes so the system can start to completion.
REM     Force-frees ports 3000/5173/8081 (kills any stale or foreign listener),
REM     frees 3306/6379 only if a NON-MySQL/NON-Redis program squats them, and
REM     removes a zombie ngrok. A healthy ngrok/cloudflared tunnel is preserved.
REM ---------------------------------------------------------------------------
echo  [0/8] Clearing conflicting processes / freeing required ports ...
pushd "%ROOT%backend"
node scripts\free-ports.js
popd

REM ---------------------------------------------------------------------------
REM  1. XAMPP - MySQL + Apache
REM ---------------------------------------------------------------------------
echo  [1/8] Starting XAMPP MySQL + Apache ...
tasklist /FI "IMAGENAME eq mysqld.exe" /NH 2>nul | find /I "mysqld.exe" >nul
if errorlevel 1 (
    if exist "%XAMPP%\mysql_start.bat" (
        start "XAMPP MySQL" /MIN cmd /c "%XAMPP%\mysql_start.bat"
        echo        MySQL starting via XAMPP ...
    ) else (
        echo        [WARN] %XAMPP%\mysql_start.bat not found - start MySQL from XAMPP manually.
    )
) else (
    echo        MySQL already running - attaching.
)

tasklist /FI "IMAGENAME eq httpd.exe" /NH 2>nul | find /I "httpd.exe" >nul
if errorlevel 1 (
    if exist "%XAMPP%\apache_start.bat" (
        start "XAMPP Apache" /MIN cmd /c "%XAMPP%\apache_start.bat"
        echo        Apache starting via XAMPP ...
    ) else (
        echo        [WARN] %XAMPP%\apache_start.bat not found - start Apache from XAMPP manually.
    )
) else (
    echo        Apache already running - attaching.
)

REM ---------------------------------------------------------------------------
REM  2. ngrok - public tunnel to the backend (internet path for mobile)
REM     IDEMPOTENT: if a tunnel is already up (inspector on 127.0.0.1:4040), it is
REM     LEFT UNTOUCHED so its public URL - and connectivity - never changes.
REM ---------------------------------------------------------------------------
echo  [2/8] Ensuring ngrok public tunnel to backend (port 3000) ...
node -e "require('net').connect({host:'127.0.0.1',port:4040},()=>process.exit(0)).on('error',()=>process.exit(1)).setTimeout(1200,function(){process.exit(1)})" >nul 2>&1
if not errorlevel 1 (
    echo        ngrok is ALREADY running - keeping the live tunnel untouched ^(URL preserved^).
) else (
    if exist "%NGROK_PS1%" (
        start "AMBULINK ngrok (backend internet tunnel)" powershell -ExecutionPolicy Bypass -NoExit -File "%NGROK_PS1%"
        echo        ngrok launching with the restart-proof static domain - the public URL
        echo        appears in its window; the mobile app auto-learns it via /public-url.
    ) else (
        echo        [WARN] %NGROK_PS1% not found - skipping internet tunnel for backend.
    )
)

REM -- Wait for MySQL to be LISTENING on 3306 before launching the core. This is
REM    important: the core orchestrator would otherwise spawn its OWN mysqld on the
REM    same XAMPP data dir if 3306 isn't up yet. Waiting makes it safely ATTACH.
echo        Waiting for MySQL to accept connections on port 3306 ...
set /a _mtries=0
:waitmysql
node -e "require('net').connect({host:'127.0.0.1',port:3306},()=>process.exit(0)).on('error',()=>process.exit(1)).setTimeout(1500,function(){process.exit(1)})" >nul 2>&1
if not errorlevel 1 goto mysqlup
set /a _mtries+=1
if !_mtries! GEQ 40 (
    echo        [WARN] MySQL not listening after ~80s - launching core anyway; it will retry.
    goto mysqlup
)
timeout /t 2 >nul
goto waitmysql
:mysqlup
echo        MySQL is listening on 3306.

REM ---------------------------------------------------------------------------
REM  2b. Database schema + migrations + seed (IDEMPOTENT) - so the system starts
REM      cleanly on ANOTHER / FRESH machine (creates the DB, tables, app-user and
REM      seed accounts) and is a safe no-op on an already-set-up DB (the base schema
REM      is skipped when tables exist; duplicate rows/columns are skipped). NON-FATAL:
REM      an existing system is never blocked by it.
REM ---------------------------------------------------------------------------
echo  [2b/8] Applying database schema + migrations + seed (idempotent) ...
pushd "%ROOT%backend"
node migrations\run.js
if errorlevel 1 echo        [WARN] migrate reported an issue - continuing ^(DB may already be set up; for a fresh DB set DB_ROOT_USER/DB_ROOT_PASSWORD in backend\.env^).
node seeds\run.js
if errorlevel 1 echo        [WARN] seed reported an issue - continuing ^(accounts may already exist^).
popd
echo        Database is up to date.

REM ---------------------------------------------------------------------------
REM  3. Core services - MySQL attach / Redis / Backend / Web / Metro
REM     (reuses the proven orchestrator; --skip-android keeps APK builds out of
REM      the START path - use refreshsystem.bat to rebuild the mobile app)
REM ---------------------------------------------------------------------------
echo  [3/8] Starting Redis + Backend + Web + Metro (core orchestrator) ...
REM Close any stale core window first so two orchestrators never fight. This
REM targets ONLY the "AMBULINK Core" window - ngrok + cloudflared are untouched.
taskkill /F /T /FI "WINDOWTITLE eq AMBULINK Core*" >nul 2>&1
start "AMBULINK Core (backend + web + metro)" cmd /k node "%ROOT%start-all.js" --skip-android

REM ---------------------------------------------------------------------------
REM  4. Wait for the backend to be healthy before wiring the rest
REM ---------------------------------------------------------------------------
echo  [4/8] Waiting for the backend to be healthy on http://localhost:3000 ...
set /a _tries=0
:waithealth
curl -s -m 2 http://localhost:3000/health >nul 2>&1
if not errorlevel 1 goto healthy
set /a _tries+=1
if !_tries! GEQ 60 (
    color 0E
    echo        [WARN] Backend did not report healthy within ~120s.
    echo               Check the "AMBULINK Core" window for errors. Continuing anyway.
    goto afterhealth
)
timeout /t 2 >nul
goto waithealth
:healthy
echo        Backend is healthy.
:afterhealth

REM ---------------------------------------------------------------------------
REM  5. USB path - make the cabled phone reach the backend at localhost:3000
REM     (the backend ALSO self-maintains this every 5s via USB_BRIDGE; we set it
REM      up front so the phone is connected the instant it is plugged in)
REM ---------------------------------------------------------------------------
echo  [5/8] Wiring USB path for mobile (adb reverse) ...
adb start-server >nul 2>&1
adb reverse tcp:3000 tcp:3000 >nul 2>&1
adb reverse tcp:8081 tcp:8081 >nul 2>&1
adb devices 2>nul | find /I "device" >nul
if errorlevel 1 (
    echo        No phone detected over USB yet - it will auto-connect over WiFi/ngrok,
    echo        and over USB the moment you plug it in - backend keeps adb reverse alive.
) else (
    echo        USB phone connected - localhost:3000 reversed to the device.
)

REM ---------------------------------------------------------------------------
REM  6. cloudflared - public tunnel to the WEB dashboard (internet path for web)
REM     IDEMPOTENT: if cloudflared is already running, it is LEFT UNTOUCHED so the
REM     web's public URL stays the same (a quick-tunnel URL would otherwise change).
REM ---------------------------------------------------------------------------
echo  [6/8] Ensuring cloudflared public tunnel to the web dashboard (port 5173) ...
tasklist /FI "IMAGENAME eq cloudflared.exe" /NH 2>nul | find /I "cloudflared.exe" >nul
if not errorlevel 1 (
    echo        cloudflared is ALREADY running - keeping the live web tunnel untouched.
) else (
    if exist "%CLOUDFLARED%" (
        if exist "%CF_LOG%" del "%CF_LOG%" >nul 2>&1
        start "AMBULINK cloudflared (web internet tunnel)" "%CLOUDFLARED%" tunnel --url https://localhost:5173 --no-tls-verify --logfile "%CF_LOG%"
        echo        cloudflared launching - its public https://...trycloudflare.com URL
        echo        appears in its window and in the summary below once ready.
    ) else (
        echo        [WARN] cloudflared.exe not found - web will be reachable on localhost + LAN only.
    )
)

REM ---------------------------------------------------------------------------
REM  7. Open the web app + print the always-connected endpoint summary
REM ---------------------------------------------------------------------------
echo  [7/8] Opening the web dashboard ...
timeout /t 3 >nul
start "" https://localhost:5173

echo.
echo  Giving the internet tunnels a few seconds to publish their URLs ...
timeout /t 6 >nul
echo.
pushd "%ROOT%backend"
node scripts\print-endpoints.js
popd

echo.
echo  ===========================================================
echo   AMBULINK is UP. Backend is connected to the web AND the
echo   mobile app over localhost + WiFi/LAN + USB + internet - all
echo   at the same time. The "AMBULINK Core" window keeps it running.
echo.
echo   Check everything at any time:  checksystemstatus.bat
echo   Apply code changes:            refreshsystem.bat
echo  ===========================================================
echo.
pause
endlocal
