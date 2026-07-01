# AMBULINK — GPS & Live‑Maps Functionality: Root‑Cause Analysis & Fixes

**Date:** 2026‑06‑02
**Outcome:** ✅ Deployed ambulances now stream live GPS and appear on the fleet / admin / client live maps in real time, verified end‑to‑end on a physical Android 14 device.

This document records the (genuinely hard) debugging journey and every fix applied to make the GPS → backend → live‑map pipeline work.

---

## 1. The Reported Problem

> "When a driver deploys, the live fleet map shows the ambulance as *available* but with **no location data**, and it never appears as a pin on the map."

The symptom was misleading because the app's deployment screen confidently showed **"Deployed & Tracking — GPS sent every 15 seconds"**, while the backend received **zero** location updates.

---

## 2. How the Pipeline Is Supposed to Work

```
 Driver phone (Android)                    Backend (Node/Express)                 Maps
 ─────────────────────                     ──────────────────────                 ────
 FusedLocation (native)                    POST /location/update  ──► validate    Fleet map (web + mobile)
   → ForegroundService                        → Redis  ambulink:live:amb:<id>       reads GET /location/fleet
   → broadcast → GPSModule                     → ambulances.last_lat/lng (DB)        + WebSocket ambulance_moved
   → RN 'LocationUpdate' event                 → WS ambulance_moved → tenant maps
   → JS posts /location/update                 → WS ambulance_moved → tracking clients
```

**Key architectural fact:** on the map, **availability** comes from the **database** (`ambulances.status`), but the **map pin** comes from **live GPS in Redis** (`getFleetLocations`). They are decoupled — an ambulance can be "available" in the DB yet have no pin because no driver is streaming GPS.

---

## 3. Root Causes Found (there were several, layered)

### 3.1 ⭐ PRIMARY: the app loaded the **wrong `App.tsx`**
The project contains **two** entry components:

| File | Role | State found |
|------|------|-------------|
| `mobile/App.tsx` (root) | **What `index.js` actually loads** (`import App from './App'`) | A **stale stub** — only FCM permission + session restore + navigator. **No GPS‑posting logic at all.** |
| `mobile/src/App.tsx` | The complete app: server‑URL auto‑detect, WebSocket, FCM, **driver/client GPS posting**, connectivity monitor | **Never loaded by the entry point.** |

Because the entry used the stub, **a deployed‑but‑idle ambulance never posted `/location/update`**. (Trip GPS partly worked because `NavigationScreen` posts on its own; idle‑deployment posting lived only in the unused file.)

**Fix:** `mobile/App.tsx` now re‑exports the real app and keeps the global wrappers:
```tsx
// mobile/App.tsx
export {default} from './src/App';
```
…and `ErrorBoundary` + `OfflineIndicator` were folded into `src/App.tsx`'s root export.

### 3.2 Native Android 14 implicit‑broadcast bug
The GPS path is: `ForegroundService` (FusedLocation) → `sendBroadcast(...)` → `GPSModule` `BroadcastReceiver` → re‑emits the React Native `LocationUpdate` event → JS posts.

On **Android 14 (targetSdk 34)** the service sent an **implicit** broadcast (`new Intent("com.ambulink.LOCATION_UPDATE")` with no package). Android 14 **drops/curtails implicit broadcasts** to dynamically‑registered (`RECEIVER_NOT_EXPORTED`) receivers, so the fix never reached `GPSModule` → never reached JS.

**Fix** (`ForegroundService.java`):
```java
Intent intent = new Intent("com.ambulink.LOCATION_UPDATE");
intent.setPackage(getPackageName());   // explicit same‑app broadcast → reliably delivered
```
This also restored **trip GPS** (NavigationScreen uses the same native event path).

### 3.3 GPS accuracy gate far too strict (50 m)
Both the backend validator and service rejected any fix with `accuracy_m ≥ 50 m`. Real Android fixes indoors / on Wi‑Fi are routinely **30–150 m**, so almost every ping was dropped. The override lived in `backend/.env` (`GPS_ACCURACY_THRESHOLD_M=50`), which beats the code default.

**Fix:** threshold raised to **150 m** in `backend/.env`, `constants.js` (now env‑overridable, default 150), the express‑validator (imports the constant), and the mobile client‑side gates (`App.tsx`, `NavigationScreen.tsx`). The service validator now accepts `0 ≤ accuracy ≤ 150` (a `0`/unknown reading is still usable).

### 3.4 Silent success masked every failure
`locationController.updateLocation` returned **`200 "Location updated"` even when the service rejected the ping** (it never checked `result.success`) and broadcast a "ghost" position.

**Fix:** the controller now returns **`422 GPS_REJECTED`** with a reason when a ping is dropped, and only broadcasts when the position was actually stored.

### 3.5 No fallback when the live key expired
The map read **only** Redis live GPS (TTL ≈ 6.7 min), so a unit vanished between/after pings.

**Fix:** added `last_lat/last_lng/last_heading/last_speed_kmh/last_gps_at` to `ambulances` (migration `004_ambulance_last_position.sql`), persisted on every accepted ping. `getFleetLocations` now **falls back to the last‑known DB position** (flagged `stale:true`) for active ambulances missing a live key.

### 3.6 Fleet‑manager (managed) deploy never started the driver's GPS
`notifyDriverToStartGps` used **FCM only**, and FCM tokens are unreliable in this environment.

**Fix:** it now also pushes `deployment_started` over **WebSocket** (works on localhost/LAN, no token needed), and the mobile app listens for it. The interval was corrected from 5 min → 15 s to match the Redis TTL.

### 3.7 Client posting to a driver‑only endpoint (403 noise)
A logged‑in client (with lingering persisted driver state on a shared test device) was POSTing the driver‑only `/location/update` → 403.

**Fix:** the mobile deployment GPS poster is now **role‑guarded** (`user.role === 'driver'`).

---

## 4. The Build/Cache Trap (why fixes "didn't apply")

A large chunk of time was lost to a build‑system trap, not code:

* Gradle's `createBundleDebugJsAndAssets` reported **`assembleDebug UP‑TO‑DATE`** and **did not re‑bundle on JS‑only changes**.
* The **Metro transform cache** (`%TEMP%\metro-cache` + `metro-file-map-*`) served **stale JS** to the Gradle bundle task (independent of the dev‑server `--reset-cache`).
* This debug build loads the **embedded bundle**, not Metro — so stale JS kept running after every "successful" rebuild + install.

**Reliable procedure to actually ship a JS change:**
1. Delete `C:\Users\SAMUEL\ambulink-build\modules\app\generated\assets\createBundleDebugJsAndAssets\index.android.bundle`
2. Delete `%TEMP%\metro-cache`
3. `gradlew assembleDebug`
4. **Verify** the change is in the new bundle: `Select-String -Path <bundle> -Pattern '<a-unique-marker>'`
5. `adb install -r <apk>` — same debug keystore **preserves the login session** (no uninstall → no logout).

APK output (redirected to avoid spaces in path): `C:\ambulink-build\app\outputs\apk\debug\app-debug.apk`.

---

## 5. Robustness Added

Beyond fixing the root causes, the driver deployment GPS now uses **two independent post paths**, deduplicated so they never double‑post:
1. **Native** foreground‑service `LocationUpdate` events (battery‑efficient).
2. A **JS interval poller** (`getCurrentPosition` every 15 s) — guarantees pings even if the native broadcast bridge is throttled by the OS.

One ping is fired **immediately on deploy** so the ambulance appears on the map within seconds.

---

## 6. End‑to‑End Verification (physical device, Android 14)

App logs:
```
[DEPLOY-GPS] effect run { isDeployed: true, ambulanceId: 22, role: 'driver' }
[DEPLOY-GPS] native event 5.9          ← native bridge works (setPackage fix)
[DEPLOY-GPS] poll got fix 25.7         ← JS poller works
[DEPLOY-GPS] POSTED ok { lat: 3.1147617, lng: 32.3651017, accuracy: 5.9 }
```
Backend access log:
```
"POST /api/v1/location/update HTTP/1.1" 200   (every ~13 s, okhttp = mobile app)
```
Redis (`ambulink:live:amb:22`): `lat 3.1148266, lng 32.3650711, accuracy_m 72.9, driver_state available`
> (accuracy 72.9 m being **stored** proves the 150 m gate fix — it would have been rejected at 50 m.)

Fleet map API (`GET /location/fleet`, hospital_admin): `ambulanceId 22 → lat 3.1148266, lng 32.3650711, status available, stale false` ✅

**Result:** the ambulance shows live on the fleet / admin / client maps and moves in real time.

---

## 7. Files Changed

**Backend**
- `src/config/constants.js` — `GPS_ACCURACY_THRESHOLD_M` 50→150, env‑overridable
- `.env` — `GPS_ACCURACY_THRESHOLD_M=150` (the actual override)
- `src/validators/locationValidator.js` — accuracy max from the shared constant
- `src/services/location/gpsValidator.js` — accept `0 ≤ accuracy ≤ threshold`
- `src/controllers/locationController.js` — honour `result.success`; 422 on reject; broadcast only when stored
- `src/services/location/locationService.js` — persist last position each ping; DB fallback in `getFleetLocations`
- `src/services/deployment/deploymentService.js` — `deployment_started` over WebSocket + FCM; 15 s interval
- `src/migrations/004_ambulance_last_position.sql` — new last‑position columns

**Mobile**
- `App.tsx` (root) — re‑export `./src/App` (the actual fix for "no posting")
- `src/App.tsx` — role‑guarded driver GPS poster + JS poller fallback + WS `deployment_started`; ErrorBoundary/OfflineIndicator
- `src/screens/driver/NavigationScreen.tsx` — accuracy gate 50→150
- `android/app/src/main/java/com/ambulink/ForegroundService.java` — `setPackage()` on the broadcast; notification text

---

## 8. Operational Notes
- **"Available" ≠ "on the map."** Seeded ambulances marked *available* with no live driver correctly have no pin until a driver streams GPS (or has a last‑known position).
- For a pin: log in **as a driver**, **deploy**, grant **location permission**, ideally outdoors/near a window for a fast fix.
- The test phone has **adware** (1xBet/popup browsers) that repeatedly stole focus during testing — unrelated to AMBULINK; recommend removing it.
- Background tracking beyond the foreground service would also need `ACCESS_BACKGROUND_LOCATION` (currently denied) — fine for on‑screen use; a future enhancement is to POST from native code for full background operation.
