# AMBULINK - start the ngrok public tunnel to the backend (port 3000).
# Usage:  powershell -ExecutionPolicy Bypass -File tools\ngrok\start-tunnel.ps1
#
# This exposes the local backend (http://localhost:3000) on a public HTTPS URL so
# the mobile app / web app can reach it over the internet (cellular or any WiFi).
#
# -- CONNECTIVITY IS KEPT UNCHANGED --------------------------------------------
# 1. IDEMPOTENT: if an ngrok agent is already running (its inspector answers on
#    127.0.0.1:4040), this script does NOT start a second one - it leaves the
#    live tunnel (and its public URL) exactly as-is and idles. So re-running
#    startsystem.bat / refreshsystem.bat never resets the tunnel.
# 2. RESTART-PROOF URL: it binds the STATIC domain from static-domain.txt
#    (or AMBULINK_NGROK_DOMAIN). That domain never changes across restarts and
#    matches mobile/.env NGROK_URL, so the apps keep working unchanged.
# 3. SAFE FALLBACK: if the static domain can't bind (e.g. not owned by this
#    account), it automatically falls back to a random domain so a tunnel still
#    comes up - the mobile app then auto-learns that URL via /public-url.

$ErrorActionPreference = 'Continue'

$ngrok = Join-Path $PSScriptRoot 'ngrok.exe'
if (-not (Test-Path $ngrok)) {
    Write-Error "ngrok.exe not found in $PSScriptRoot"
    exit 1
}

function Test-NgrokAgentUp {
    try {
        $null = Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2 -ErrorAction Stop
        return $true
    } catch { return $false }
}

function Get-NgrokPublicUrl {
    try {
        $t = Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 2 -ErrorAction Stop
        $h = $t.tunnels | Where-Object { $_.proto -eq 'https' } | Select-Object -First 1
        if (-not $h) { $h = $t.tunnels | Select-Object -First 1 }
        if ($h) { return $h.public_url }
    } catch { }
    return $null
}

# -- 1. Already running? Keep it untouched - do NOT reset connectivity. ---------
if (Test-NgrokAgentUp) {
    $existing = Get-NgrokPublicUrl
    Write-Host "ngrok is ALREADY running - leaving the live tunnel untouched (connectivity preserved)." -ForegroundColor Green
    if ($existing) { Write-Host "Current public backend URL: $existing" -ForegroundColor Cyan }
    Write-Host "Close this window only if you intend to stop ngrok. This script will now idle." -ForegroundColor DarkGray
    while ($true) { Start-Sleep -Seconds 3600 }
    exit 0
}

# Make sure the authtoken is registered (idempotent - safe to re-run).
& $ngrok config add-authtoken '3EiLQqPU5ETxk0jTDEOdcINxF1T_5q1QBU6YRx3ZBLu5ojQUD' | Out-Null

# Resolve the static domain (env var wins, then static-domain.txt).
$domain = $env:AMBULINK_NGROK_DOMAIN
$domainFile = Join-Path $PSScriptRoot 'static-domain.txt'
if (-not $domain -and (Test-Path $domainFile)) {
    # First non-empty, non-comment (#) line is the domain.
    $domain = (Get-Content $domainFile | Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') } | Select-Object -First 1)
    if ($domain) { $domain = $domain.Trim() }
}
# Normalise: strip any https:// prefix and trailing slash.
if ($domain) { $domain = $domain -replace '^https?://','' -replace '/+$','' }

function Start-NgrokRandom {
    Write-Host "Starting ngrok with a RANDOM domain (the mobile app auto-learns it via /public-url)." -ForegroundColor Cyan
    & $ngrok http 3000
}

if ($domain) {
    Write-Host "Starting ngrok with STATIC domain (restart-proof): https://$domain -> localhost:3000" -ForegroundColor Green
    Write-Host "This URL never changes across restarts. mobile/.env NGROK_URL = https://$domain" -ForegroundColor Yellow

    # Launch in the background so we can verify the static domain actually bound;
    # if it fails (e.g. domain not owned) we fall back to a random domain instead
    # of leaving the system with no tunnel.
    $proc = Start-Process -FilePath $ngrok -ArgumentList @('http', "--url=$domain", '3000') -PassThru -NoNewWindow

    $bound = $false
    for ($i = 0; $i -lt 12; $i++) {
        Start-Sleep -Seconds 1
        if ($proc.HasExited) { break }
        if (Test-NgrokAgentUp) { $bound = $true; break }
    }

    if ($bound) {
        Write-Host "Tunnel is UP on https://$domain - connectivity established." -ForegroundColor Green
        Wait-Process -Id $proc.Id
        exit 0
    }

    Write-Host "Static domain '$domain' did not bind (it may not be reserved on this account)." -ForegroundColor Red
    Write-Host "Falling back to a RANDOM domain so the system still has internet access." -ForegroundColor Yellow
    if (-not $proc.HasExited) { try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {} }
    Start-Sleep -Seconds 1
    Start-NgrokRandom
} else {
    Write-Host "No static domain configured in static-domain.txt - using a random domain." -ForegroundColor Yellow
    Write-Host "For a restart-proof URL, put your free static domain in tools\ngrok\static-domain.txt." -ForegroundColor Yellow
    Start-NgrokRandom
}
