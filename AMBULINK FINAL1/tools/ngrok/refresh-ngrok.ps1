# AMBULINK — refresh mobile app to the current ngrok URL.
#
# Use this if the public ngrok URL ever changes (e.g. after a reboot on the free
# tier, IF your account's domain isn't persistent). It:
#   1. Reads the CURRENT ngrok public URL from the local agent (127.0.0.1:4040)
#   2. Compares it to mobile\.env -> NGROK_URL
#   3. If unchanged, does nothing. If changed, updates .env, rebuilds the APK,
#      and reinstalls it on the connected device.
#
# Usage:  powershell -ExecutionPolicy Bypass -File tools\ngrok\refresh-ngrok.ps1
# Requirements: the ngrok service/agent running, a device connected over USB.

$ErrorActionPreference = 'Stop'
$ROOT     = 'C:\finalyear\AMBULINK FINAL1'
$ENV_FILE = Join-Path $ROOT 'mobile\.env'
$APK      = 'C:\ambulink-build\app\outputs\apk\release\app-release.apk'
$MAPS_KEY = 'AIzaSyC0-pwIZa5qpFoDWC4JRC5cLC0Nwf_D998'

function Get-AdbPath {
    $p = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
    if (Test-Path $p) { return $p }
    return (Get-Command adb -ErrorAction SilentlyContinue).Source
}

# 1. Current ngrok URL from the local inspector API
$curUrl = $null
for ($i = 0; $i -lt 10; $i++) {
    try {
        $t = Invoke-RestMethod 'http://127.0.0.1:4040/api/tunnels' -TimeoutSec 4
        $h = $t.tunnels | Where-Object { $_.proto -eq 'https' } | Select-Object -First 1
        if ($h) { $curUrl = $h.public_url; break }
    } catch { }
    Start-Sleep -Seconds 2
}
if (-not $curUrl) {
    Write-Host "Could not read the ngrok URL from 127.0.0.1:4040 — is the ngrok service running?" -ForegroundColor Red
    exit 1
}
Write-Host "Current ngrok URL: $curUrl" -ForegroundColor Cyan

# 2. URL currently baked into mobile\.env
$envText = Get-Content $ENV_FILE -Raw
$m = [regex]::Match($envText, 'NGROK_URL=(\S+)')
$envUrl = if ($m.Success) { $m.Groups[1].Value } else { '' }
Write-Host "mobile/.env NGROK_URL: $envUrl"

if ($envUrl -eq $curUrl) {
    Write-Host "Already up to date — no rebuild needed." -ForegroundColor Green
    exit 0
}

# 3a. Update .env (replace existing line or append)
if ($m.Success) {
    $envText = [regex]::Replace($envText, 'NGROK_URL=\S+', "NGROK_URL=$curUrl")
} else {
    $envText = $envText.TrimEnd() + "`r`nNGROK_URL=$curUrl`r`n"
}
Set-Content -Path $ENV_FILE -Value $envText -Encoding UTF8 -NoNewline
Write-Host "Updated mobile/.env -> $curUrl" -ForegroundColor Yellow

# 3b. Rebuild the APK
Write-Host "Rebuilding APK (this takes ~2 min)..." -ForegroundColor Cyan
$env:GOOGLE_MAPS_API_KEY = $MAPS_KEY
Push-Location (Join-Path $ROOT 'mobile\android')
& .\gradlew.bat assembleRelease -PGOOGLE_MAPS_API_KEY=$MAPS_KEY | Out-Null
$buildOk = ($LASTEXITCODE -eq 0)
Pop-Location
if (-not $buildOk) { Write-Host "Gradle build FAILED." -ForegroundColor Red; exit 1 }

# 3c. Reinstall on the connected device
$adb = Get-AdbPath
if (-not $adb) { Write-Host "adb not found — APK built but not installed." -ForegroundColor Yellow; exit 0 }
& $adb reconnect offline 2>$null | Out-Null
Start-Sleep -Seconds 2
& $adb uninstall com.ambulink 2>$null | Out-Null
& $adb install -r "$APK"
& $adb reverse tcp:3000 tcp:3000 2>$null | Out-Null
Write-Host "Done — app rebuilt and reinstalled with the new URL." -ForegroundColor Green
