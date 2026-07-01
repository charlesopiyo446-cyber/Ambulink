# AMBULINK — Latest System Status (Detailed)

**Last updated:** 2026-06-24
**Purpose:** The single authoritative reference for the current state of AMBULINK. Read this first when resuming work. Everything below is taken from the live codebase/DB, not idealized.

**Build/deploy state (2026-06-24):** backend restarted & healthy on :3000; web rebuilt (`web/dist`, `tsc && vite build` clean); mobile **RELEASE APK rebuilt** (`gradlew assembleRelease`, keystore SHA-1 `48:E5:56:0E:D3:11:61:7C:3E:99:CC:90:4F:4F:79:3A:9A:6C:3A:F6`) + installed on device `1327637499001990` via `adb install -r` (same signature → **login preserved, no uninstall**). **RELEASE is the standard build** — the Google Maps key is restricted to the release SHA-1, so a *debug* build shows a **blank map**. All emergency-workflow suites regression-verified green (see §17/§19). **Verified LIVE on-device this round:** admin approval popup, driver dispatch → navigation → trip-progression → complete, client tracking, and pending-no-units recovery — each ran end-to-end on the phone with the ambulance auto-returning to `available` after delivery.

---

## Table of contents
1. Overview & core principle
2. Architecture & tech stack
3. Connectivity / transports
4. Roles & capabilities
5. Tenants
6. Working credentials
7. Data model (key tables + columns)
8. Status state machines (the heart of the workflow)
9. REST API reference (all endpoints)
10. WebSocket event catalog
11. Redis key catalog
12. Constants & thresholds
13. Emergency engine — selection / availability / escalation / workflow
14. GPS & maps logic
15. Notification flows
16. Migrations
17. This session's fixes (2026-06-21)
18. Build / run / deploy
19. Test suites
20. Known caveats / deferred
21. File map

---

## 1. Overview & core principle
A **multi-tenant** emergency ambulance dispatch platform. A client (patient) raises an emergency; the system **automatically** selects the nearest deployed ambulance by real-time GPS, asks the owning hospital's admin to approve the **release** of that ambulance, the assigned driver confirms, and all parties track the ambulance live on Google Maps.

**Core principle — fully automatic emergency dispatch, no human dispatcher:**
- Emergencies are auto-dispatched to the nearest eligible unit. The admin only **Approves/Declines** the release. **No manual driver assignment for emergencies.**
- Manual driver assignment exists **only for non-emergency** (scheduled) bookings.
- **Mobile = the locator.** There is one driver account; a driver logs in and **deploys** a chosen ambulance from the tenant's fleet. From then on, that ambulance is identified by the driver's active deployment + live GPS stream.

---

## 2. Architecture & tech stack
| Layer | Tech | Location | Notes |
|---|---|---|---|
| Backend API | Node.js + Express | `backend/src/` | REST under `/api/v1`, WebSocket, BullMQ workers |
| Database | MySQL | schema `ambulink` | user `ambulink_user`, port 3306 |
| Cache / realtime state | Redis | port 6379 | live GPS, locks, escalation queue, sessions, OTP |
| Realtime push | WebSocket (`ws`) | `backend/src/websocket/wsServer.js` | **primary** live channel; FCM is fallback |
| Job queues | BullMQ (on Redis) | `backend/src/workers/` | escalation, retry, reminders, health, cleanup, reports |
| Mobile | React Native (Android) | `mobile/` | driver, client, admin, fleet, dispatcher, analyst |
| Web | React + Vite + TypeScript | `web/` | full actor parity; Zustand stores |
| Maps | Google Maps (Routes / Distance Matrix / Maps SDK / Maps JS) | both | backend proxies directions; key kept server-side |
| Push | Firebase FCM | optional fallback | often no valid token on LAN/USB builds |
| Storage | MinIO | port 9000 | report/file storage |

**Ports:** backend `3000`, web dev `5173` (HTTPS via `web/certs/`), MySQL `3306`, Redis `6379`, MinIO `9000`.

**Response envelope:** `{ success, message, data }`; errors `{ success:false, error:{ code, message } }`. Auth: JWT (RS256) access + refresh; sessions cached in Redis (`ambulink:session:`).

---

## 3. Connectivity / transports (phone ↔ backend)
| Transport | How | Stability | Notes |
|---|---|---|---|
| **USB** | backend auto-maintains `adb reverse tcp:3000` (`utils/usbBridge.js`) → phone `localhost:3000` | Most stable | Preferred for reliable popups |
| **ngrok** | internet tunnel; mobile default when no USB | Flaky on campus net (RSTs → WS flapping) | Free tier; URL changes per restart (auto-learned via `/public-url`) |
| **LAN** | phone → PC LAN-IP:3000 | Depends on subnet/firewall/AP-isolation | Backend binds `0.0.0.0` |

- Mobile auto-detects/falls back: `mobile/src/config/serverConfig.ts` (`probeForServer`, 5 s connectivity monitor, force WS reconnect on URL change).
- Web is served over **HTTPS** (`web/certs/ambulink-cert.pem|key.pem`) so browser geolocation works on a LAN IP; `/api` and `/ws` are proxied to `localhost:3000`.

---

## 4. Roles & capabilities
Enum: `client, driver, hospital_admin, hospital_sysadmin, fleet_manager, dispatcher, report_analyst, super_admin`.

| Role | Key abilities |
|---|---|
| **client** | Fire emergency SOS / non-emergency booking; cancel (until transporting); track; rate; stream own GPS; manage own profile/medical |
| **driver** | Deploy self to an ambulance; undeploy; stream GPS; receive emergency dispatch popup; confirm/decline; progress trip status |
| **hospital_admin** | Approve/decline emergency release; force-dispatch; view tenant requests/fleet/incidents; manage staff; reports; toggle Busy |
| **hospital_sysadmin** | All admin + create staff + **availability-floor override** + tenant availability policy |
| **fleet_manager** | Managed deploy; fleet-overview/health; manage ambulances; reports |
| **dispatcher** | Place emergency on behalf of a caller (`on_behalf_of_*`); view |
| **report_analyst** | Reports + audit log (read-only analytics) |
| **super_admin** | Everything **cross-tenant**; create/manage tenants; pick a tenant to act as (`X-Act-As-Tenant` header / WS `watch_tenant`) |

Per-route RBAC via `rbac([...])` middleware + `tenantScope` (auto-scopes queries to the caller's tenant; super-admin can cross).

---

## 5. Tenants
Real: **1 = Gulu Regional Referral Hospital**, **2 = St. Mary's Hospital Lacor**, **3 = Lira Regional Referral Hospital** (also 4 Kitgum, 5 Uganda Red Cross). IDs 12+ are test tenants. Tenant row carries floor policy (`min_available_ambulances`, `min_available_admins`, `availability_policy_enabled`, `availability_warn_threshold`), billing policy, rate card, region, contacts, DPO email.

---

## 6. Working credentials  (password for ALL: `Ambulink@123`)
Login = **phone number** (no email column). Full list in `WORKING_CREDENTIALS.md`. Re-seed: `node backend/_seed_creds.js` then `node backend/_seed_more.js`.

| Scope | Roles | Phones |
|---|---|---|
| all | super_admin | `+256701000000` |
| **T1 Gulu** | sysadmin/admin/dispatcher/analyst/fleet_mgr/driver | `+256701000001 … 06` |
| T1 extra drivers ×5 | driver | `+256711000001 … 05` |
| **T2 Lacor** | sysadmin…driver | `+256702000001 … 06` |
| T2 extra drivers ×5 | driver | `+256712000001 … 05` |
| **T3 Lira** | sysadmin…driver | `+256703000001 … 06` |
| T3 extra drivers ×5 | driver | `+256713000001 … 05` |
| clients (tenant-agnostic) | client | `+256701000901`, `+256701000902`, `+256720000001 … 10` |

46 accounts, all `is_active=1, is_verified=1`. Multi-tenancy isolation verified (each admin sees only their tenant; super-admin sees all).

---

## 7. Data model (key tables)

### `users`
`id, tenant_id(nullable), role(enum), full_name, phone(UNIQUE), password_hash, national_id, age, sex, location, blood_group, allergies, chronic_conditions, emergency_contact_name, emergency_contact_phone, fcm_token_encrypted, fcm_token_iv, is_active, is_verified, failed_login_count, locked_until, privacy_consent, consent_at, sos_suspended_until, false_alarm_count, created_at, updated_at`

### `tenants`
`id, name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, service_billing_policy, min_available_ambulances, min_available_admins, availability_policy_enabled, availability_warn_threshold, is_active, created_by, …`

### `ambulances`
`id, tenant_id, plate_number, model, year, capacity, ambulance_type, fuel_level, insurance_expiry, maintenance_due_date, equipment_notes, current_driver_id, status(enum), is_active, last_service_date, last_lat, last_lng, last_heading, last_speed_kmh, last_gps_at, …`
- **status enum:** `available, en_route, transporting, maintenance, offline`

### `deployments`
`id, driver_id, ambulance_id, tenant_id, deployed_by, deployment_source, device_id, device_model, device_os, status(enum: active|inactive), deployed_at, last_gps_at, gps_pings_today, undeployed_at, undeployed_by, notes, …`

### `dispatch_requests`
`id, client_id, request_type(emergency|non_emergency), emergency_type, ambulances_needed, scene_lat, scene_lng, scene_address, scene_accuracy_m, accuracy_degraded, offline_submitted, destination_lat, destination_lng, destination_address, pickup_at, status(enum), slots_assigned, slots_filled, response_time_s, delivery_at, payment_status, payment_hold_id, notes, preferred_tenant_id, lead_admin_id, preferred_plate_number, fare_estimate_ugx, agreed_amount_ugx, …`
- **status enum:** `pending, pending_no_units, partially_accepted, accepted, in_progress, transporting, completed, cancelled, cancelled_admin, failed`

### `dispatch_assignments`
`id, request_id, ambulance_id, driver_id, tenant_id, is_cross_tenant, cross_tenant_approved, admin_id, status(enum), haversine_dist_km, road_dist_km, road_duration_s, escalation_level, bullmq_job_id, notified_at, accepted_at, en_route_at, declined_at, decline_reason, scene_arrived_at, on_board_at, completed_at, actual_duration_s, vehicle_failure`
- **status enum:** `pending_approval, notified, accepted, declined, en_route, on_scene, transporting, completed, failed, escalated, superseded, cancelled`

Supporting tables: `request_tenant_approvals` (per-(request,tenant) approval cache), `location_history`, `incident_reports`, `notifications`, `feedback_ratings`, `audit_log`, **`payments`** (migration 009 — `id, request_id, client_id, tenant_id, transaction_type(hold|release|refund), amount_ugx, momo_reference, hold_id, status(pending|success|failed), processed_at, created_at`; hold_id escrow used by `momoService`).

---

## 8. Status state machines

### Request lifecycle (emergency)
```
pending ──dispatch()──> (assignment pending_approval/notified)
  │
  ├─ admin approve + driver confirm ─> in_progress ─> transporting ─> completed
  ├─ no eligible units ─────────────> pending_no_units ─(retry loop)─> failed
  └─ client/admin cancel ───────────> cancelled / cancelled_admin
multi-unit partial fills ──────────> partially_accepted ─> accepted
```

### Assignment lifecycle
```
pending_approval ──admin approves──> notified ──driver confirms──> accepted
       │                                  │                           │
   (60s no approve)                  (60s no confirm)            en_route
       └──────────> escalated <───────────┘                         │
                       │                                          on_scene
            re-dispatch to next unit                                 │
                                                              transporting (on_board)
                                                                     │
                                                                 completed
   declined / superseded / cancelled / failed = terminal off-paths
```

### Ambulance status
`available` (eligible for dispatch) → `en_route`/`transporting` (on a trip, excluded) → back to `available` on completion. `maintenance`/`offline` = never dispatched.

### Deployment status
`active` (driver on shift, streaming GPS) ↔ `inactive` (undeployed). Undeploy is **floor-guarded**.

---

## 9. REST API reference  (base `/api/v1`)

**`/auth`** — `POST /register`, `POST /login`, `POST /verify-otp`, `POST /refresh`, `POST /logout`, `POST /resend-otp`

**`/requests`** — `POST /emergency`, `POST /non-emergency`, `GET /`, `GET /map-pins`, `GET /coordination/pending`, `GET /approvals/pending` (admin approval queue, oldest-first), `GET /:id`, `PATCH /:id/accept` (admin approve), `PATCH /:id/decline`, `PATCH /:id/driver-accept`, `PATCH /:id/driver-decline`, `PATCH /:id/driver-status`, `PATCH /:id/cancel`, `GET /:id/history`, `POST /:id/force-dispatch`, `POST /:id/feedback`, `GET /:id/client-medical`

**`/location`** — `POST /update` (driver GPS), `POST /client-update` (client GPS), `GET /ambulance/:id`, `GET /fleet`, `GET /directions` (Routes proxy → polyline + distance + ETA)

**`/deployment`** — `POST /deploy/self` (driver), `POST /deploy/managed` (fleet/admin), `POST /undeploy`, `GET /my`, `GET /active`, `GET /history`, `GET /fleet-overview`

**`/ambulances`** — `POST /`, `GET /`, `GET /available`, `GET /fleet-health`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `PATCH /:id/assign-driver`, `PATCH /:id/status`

**`/users`** — `GET /me`, `PATCH /me`, `PATCH /me/password`, `POST /me/fcm-token`, `GET|PATCH /me/availability`, `POST /me/privacy-consent`, `GET /me/data-export`, `DELETE /me`, `POST /staff`, `PATCH /:id/reset-password`, `PATCH /:id`, `GET /:id`, `GET /`

**`/tenants`** — `POST /`, `GET /`, `GET /availability`, `PATCH /availability-policy`, `GET /:id`, `PATCH /:id`, `DELETE /:id`

**`/reports`** — `GET /dashboard`, `/dispatch-metrics`, `/driver-performance/:driverId`, `/sla-violations`, `/driver-earnings`, `/fleet-utilization`, `/audit-log`, `/export`

**`/hospitals`** — `GET /` (ranked list: can-treat→specialised→nearest), `GET /recommend` (best destination hospital). Query: `?emergencyType=&lat=&lng=`
**`/requests/:id/destination`** — `PATCH` (driver) sets the destination hospital (`{hospitalTenantId}` or custom `{destinationLat,destinationLng,destinationAddress}`)

**`/incidents`** — `POST /`, `GET /`, `GET /:id`, `PATCH /:id/status`
**`/client`** — `POST /session/start`, `POST /session/end`, `POST /location`, `GET /location`
**`/payments`** — `POST /hold`, `POST /release`, `POST /refund`, `GET /:id`
**`/notifications`** — `GET /`, `PATCH /:id/read`, `PATCH /read-all`
**`/health`** — `GET /`, `GET /detailed`   ·   **`/ussd`** — `POST /`

Conventions: API request/response bodies are **camelCase** on the wire for most reads; `verify-otp` takes `{ userId, otp }`. DECIMAL lat/lng arrive as **strings** → always coerce.

---

## 10. WebSocket event catalog
Connect: `ws://<host>:3000?token=<JWT>`. Server envelope: `{ type, data, ts }`. Mobile/web services unwrap `data` and re-emit by `type` (web also aliases `ambulance_moved`→`location_update`).

| Event | Direction | Meaning |
|---|---|---|
| `connected` | →client | handshake ack |
| `emergency_admin_alert` | →tenant admins | new emergency needs **APPROVE RELEASE** (carries `requiresApproval`, scene, distance, clientName) |
| `emergency_dispatch` | →assigned driver | approved → **CONFIRM GOING TO SCENE** (scene, sceneLabel, distance, ETA) |
| `ambulance_moved` | →tenant + tracking client | live GPS `{ambulanceId, lat, lng, heading, speed_kmh, ts, status}` |
| `client_moved` | →assigned driver + tenant | client's live GPS |
| `approval_closed` | →tenant admins | another admin approved (or cancelled) → close sibling popups |
| `lead_admin_assigned` | →tenant | announces the Lead Admin who approved (also emitted on failover to a new Lead) |
| `lead_admin_cleared` | →tenant | Lead Admin disconnected with no connected successor → observer lockout lifted (any admin may act) |
| `deployment_started` | →driver | managed (remote) deploy → start GPS |
| `destination_set` | →client + tenant | driver chose the destination hospital → tracking maps re-route scene→hospital |
| `request_created` | broadcast | new request raised |
| `request_updated` | broadcast | status change (`pending/accepted/in_progress/transporting/completed/cancelled`) → tracking screens refetch |
| `driver_status_changed` | →fleet | undeploy/offline → drop live marker |

Routing: `pushToUser(userId,…)`, `pushToTenant(tenantId,…)`, `broadcast(…)`. Tenant rooms keyed by `tenant_id`; super-admin joins a room via `watch_tenant`.

---

## 11. Redis key catalog
| Key prefix | Holds | TTL |
|---|---|---|
| `ambulink:live:amb:<id>` | live ambulance GPS hash (lat,lng,accuracy,speed,heading,ts,status,driver_state) | **400 s** |
| `ambulink:live:client:<id>` | live client GPS | **700 s** |
| `ambulink:dispatch:amb:<id>` | per-ambulance cross-request lock (anti double-dispatch) | up to 2 h |
| `ambulink:dispatch:lock:<reqId>` | per-request lock (legacy/primary) | — |
| `ambulink:deploy:driver:<id>` | active deployment marker | — |
| `ambulink:session:<userId>` | JWT session cache | — |
| `ambulink:otp:<…>` | OTP codes | short |
| `ambulink:ratelimit:<…>` | rate-limit counters | window |
| `ambulink:admin:busy:<userId>` | admin "Busy" flag (skipped by emergency fan-out) | — |

Escalation timers live in BullMQ queues on Redis (`escalation_queue`, `retry_queue`).

> **Tip:** between heavy test runs clear `ambulink:dispatch:*` and `ambulink:live:amb:*`, and reset stuck `active` deployments.

---

## 12. Constants & thresholds (`backend/src/config/constants.js`)
| Constant | Value | Meaning |
|---|---|---|
| `GPS_ACCURACY_THRESHOLD_M` | 150 | "high-confidence" bar (reference) |
| `GPS_DISPLAY_ACCURACY_MAX_M` | **2000** | max accuracy still **stored/shown** on the map (coarse ok; garbage >2000 rejected) |
| `GPS_SPEED_THRESHOLD_KMH` | 180 | reject implausible speed |
| `FLEET_FALLBACK_MAX_AGE_S` | **900** | DB last-position only shown if `last_gps_at` within 15 min |
| `DEPLOYMENT_GPS_STALE_THRESHOLD_S` | 120 | default staleness for dispatch eligibility |
| `GPS_STALENESS_BY_STATE` | available 120 / en_route 30 / on_scene 120 / transporting 30 / completed 180 | per-state freshness for dispatch |
| `GPS_INTERVALS` | EN_ROUTE 5 s, AVAILABLE/ON_SCENE 15 s, TRANSPORTING 5 s, COMPLETED 30 s, CLIENT_ACTIVE 30 s, CLIENT_IDLE 60 s, DEPLOYMENT 15 s | ping cadence by state |
| `ESCALATION_DELAY_EMERGENCY_MS` | **60000** | driver acceptance window (emergency) |
| `ESCALATION_DELAY_MS` | 180000 | non-emergency / default window |
| `ADMIN_ACK_DELAY_EMERGENCY_MS` | **60000** | admin approval (release) window |
| `ADMIN_ACK_DELAY_SCHEDULED_MS` | 300000 | scheduled-booking admin ack window |
| `ESCALATION_MAX_ATTEMPTS` | **8** | cap before zero-units fallback |
| `EMERGENCY_APPROVAL_GATE` | **true** (env) | enables the admin approval gate for emergencies |
| `MAX_RETRIES` (zeroUnits) | 15 | 60 s retry cycles before `failed` + SLA violation |
| Lockout | 5 fails / 30 min | auth lockout |
| Fuel floor | 20 % | dispatch eligibility |

---

## 13. Emergency engine (the core)

### 13.1 Ambulance selection — `services/dispatch/dispatchEngine.js`
`dispatch(requestId)` runs automatically on emergency creation (non-emergency skipped → manual assign).

**Eligible pool (`getActiveAmbulances`)** — ALL must hold:
- active deployment (driver logged in & deployed)
- ambulance `status='available'` (units on a trip excluded)
- `is_active=1`, **fuel ≥ 20 %**, **insurance not expired**
- **no open high/critical incident** on the vehicle
- **not Redis-locked** to another request
- **fresh GPS** in Redis (per-state staleness)

**Ranking (`rankCandidates`)** — haversine nearest → top ~20 → **Google Distance Matrix → re-sort by road travel TIME (ETA)** (falls back to haversine if Maps down). Multi-unit honours `ambulances_needed`. Per-ambulance Redis lock = atomic claim.

### 13.2 Availability — two layers
1. **Dispatch eligibility** (above), real-time per request.
2. **Min-availability floors** (`services/availability/availabilityService.js`, migration 007): per-tenant `min_available_ambulances` / `min_available_admins` (default 1). Enforced on **undeploy** (`deploymentService.assertUndeployAllowed`) and admin **Busy** toggle (`userController` → `assertBusyAllowed`); blocked unless `hospital_sysadmin`/`super_admin` **override**. Traffic-light: RED < floor, ORANGE = floor, GREEN > floor (`getTenantAvailability`).
> Map pin = live Redis GPS; "available" badge = DB `status` (decoupled by design).

**Availability rule (life-cycle):** a deployed unit is unavailable for emergency selection ONLY while it has an **open high/critical incident** OR is on an **active trip** (driver "confirm going to scene" → "delivered"); it **auto-returns to `available` + lock-released on completion** (`updateDriverStatus` 'completed'), cancel restores it too. An incident clears the unit "until **resolved OR redeployed**" — a (re)deployment auto-resolves the unit's open high/critical incidents (`deploymentService.deploy`). Fuel<20% / expired-insurance / maintenance / offline still exclude (operational/legal gates, intentionally kept).

### 13.3 Escalation — tenant-aware, one unit/step (shared `dispatchEngine.escalateToNextNearest`)
- **Single source of truth:** `dispatchEngine.escalateToNextNearest(requestId, level)` does the re-selection. Called by BOTH the 60 s **timeout** (`workers/escalationWorker.js` now just marks `escalated` + releases lock + calls it) AND an admin **Decline** (so Decline escalates **instantly**, no 60 s wait).
- **Approval gate** ON: nearest candidate → assignment `pending_approval` (admin must approve) **or** `notified` (straight to driver if its tenant already approved).
- **No-admin skip:** a candidate whose owning tenant has **0 reachable admins** (all Busy / none active) and isn't already approved is **skipped** — the next-nearest tenant that *can* approve is offered instead (`canOfferToTenant` → `availabilityService.countReachableAdmins`, DB+Redis/process-safe). Never parks a `pending_approval` nobody can action.
- **Windows:** admin approval 60 s, driver accept 60 s (BullMQ timers, one per state).
- **On timeout / decline:** mark `escalated`/`declined` (race-safe conditional update) → release lock → re-rank remaining deployed units by **live GPS distance** → **tenant-first rule**:
  - next-nearest of an **already-approved tenant → straight to that driver** (no re-approval),
  - else next-nearest of a **different tenant → fresh APPROVE RELEASE to that tenant's admins**.
- **Bounded:** `ESCALATION_MAX_ATTEMPTS=8` → zero-units fallback.
- **Zero / no candidates (`zeroUnitsFallback.js`):** notify client once + audit + 60 s retry loop (bounded 15) → finally `failed` + SLA violation. Idempotent (no SMS/FCM storm on retries).

### 13.4 Full workflow
1. Client SOS → request `pending` → `dispatch()` auto-runs.
2. Nearest eligible deployed unit selected (road-time).
3. **Owning tenant admin(s)** get **APPROVE AMBULANCE RELEASE** popup (full-screen + siren, 60 s, live map of client + ambulance). **Approve / Decline only.**
4. Admin approves → that ambulance's **driver** gets **CONFIRM GOING TO SCENE** popup (siren, 60 s, map of patient + own position).
5. Driver confirms → assignment `accepted`→`en_route`; NavigationScreen draws live route to scene; **client tracking** shows the approaching ambulance + **live distance/ETA**.
6. Driver progresses: `en_route → on_scene → on_board (transporting) → completed`.
7. Client **dual-confirm**: admin-approve = step 1, driver-confirm = step 2 (with driver/plate/ETA).

### 13.5 Popups + the prioritized APPROVAL QUEUE (event-driven)
- `emergency_admin_alert` → tenant admins; `emergency_dispatch` → assigned driver. **Requires app foregrounded + WS connected** (no reliable FCM on LAN/ngrok).
- **Approval queue:** every tenant admin sees EVERY pending release in ONE prioritized queue, **oldest-first** (= soonest 60 s deadline = most urgent). One admin can clear several within the window; first-admin-to-approve clears it for all (`approval_closed`); no admin is removed from a request. **Admin approval is NEVER auto-granted** (human decision, by design).
  - Backend feed: `GET /requests/approvals/pending` (`requestService.getPendingApprovals`, oldest-first, priority fields: type/plate/distance/client/waitedSeconds).
  - Web: `components/emergency/EmergencyAlertModal.tsx` (queue model: live WS + 8 s poll, deadline-sorted strip, approve → advances to next).
  - Mobile: `services/approvalQueue.ts` + `App.tsx` (enqueue on alert, drop on `approval_closed`) + `screens/admin/RequestAlertScreen.tsx` ("+N more pending" badge, `advanceOrExit` after each approve/decline/expire).
- Mobile driver: `screens/driver/RequestAlertScreen.tsx`. Client view = tracking screen (`screens/client/RequestTrackingScreen.tsx` / web `pages/client/TrackingPage.tsx`), updated by `request_updated` + `ambulance_moved` **plus a 12 s self-heal poll**.
- **Popup/screen UX (current):** alert popups are a **compact bottom sheet** so the **map stays visible** (info card + Approve/Decline grouped at the bottom, timer chip on top). Admin popup shows **distance + "ETA ~N min to scene"**. Driver popup has **no Decline** (auto-escalates, with caption). **Call buttons:** "📞 Call Patient" (driver NavigationScreen) and "📞 Call Driver" (client tracking, mobile+web). Client tracking shows the **dual-confirm** state "Hospital approved — connecting you with a driver…" between approve and driver-confirm.

### 13.6b Destination hospital (transport phase)
- **Tenants are hospitals.** Migration 008 adds `hospital_lat/lng`, `services` (comma keys: general,emergency,cardiac,trauma,maternity,surgery,pediatric,orthopedic), `is_receiving_hospital`. Seeded for the 5 real tenants.
- **Recommendation** (`services/hospital/hospitalService.js`): maps emergency type → required services and ranks receiving hospitals **can-treat → specialised → nearest**. Endpoints `GET /hospitals` (ranked list) and `GET /hospitals/recommend` (best one).
- **Flow:** driver taps **"Patient On Board"** → NavigationScreen opens a **hospital picker** (recommended highlighted + full list w/ services & distance, or it can be set manually). On select → `PATCH /requests/:id/destination` (`{hospitalTenantId}` or custom `{destinationLat,destinationLng,destinationAddress}`) → persisted on the request → WS **`destination_set`** to client + tenant.
- **Routing switches scene → hospital:** driver NavigationScreen + client tracking (mobile `RequestTrackingScreen`, web `TrackingPage`) re-route the live polyline to the hospital, show a **green hospital marker**, and the label flips to **"Transporting → [Hospital] · X km · ETA"**. Driver then taps **"Arrived at Hospital — Complete"**.
- Hospital is **not auto-forced**: the system recommends, the driver confirms/overrides (incl. a custom map point). Still no auto-selection at dispatch time — destination is chosen at pickup.

### 13.7 Reliability backstops (no stalls / no orphaned state)
Per the failure-mode contract (`ambulink final system status.md` Part 6), every non-terminal state has a timer and every lock has a release path:
- **Reconciler watchdog** (`workers/reconcilerWorker.js`, 30 s sweep):
  - `sweepStuckAssignments` — any emergency assignment stuck `pending_approval`/`notified` past 2× its window → force-escalate (race-safe) → release lock → re-dispatch (so a lost BullMQ timer never idles a request).
  - `sweepOrphanLocks` — releases any `ambulink:dispatch:amb:*` lock with no active assignment.
  - `sweepDisconnectedLeads` — **Lead-Admin failover**: if the Lead Admin's socket is gone > 45 s grace, leadership is handed to the next **connected** approving admin, else cleared (lifts the observer lockout so the incident's admin controls never freeze). Emits `lead_admin_assigned`/`lead_admin_cleared`; audits `LEAD_ADMIN_FAILOVER`.
- **Completion/cancel cleanup** — both a completed and a cancelled emergency delete `request_tenant_approvals` + clear `lead_admin_id` + broadcast `approval_closed` (no orphaned approval cache or stale Lead).
- **External calls never block core flow** — Google Maps (5 s), SMS (8 s `Promise.race`), and **MoMo (`MOMO_TIMEOUT_MS=10000`)** all bounded; FCM/Firebase fire-and-forget. A slow payment gateway can no longer hang a booking/cancel and exhaust the DB pool.
- **Bounded everything** — escalation cap 8, zero-units retry cap 15, BullMQ jobs `removeOnComplete`+`removeOnFail`, idempotency keys on emergency + offline-queue replay.
- **`pending_no_units` recovery** — when a unit later becomes available and the retry re-dispatches, `offerCandidate` resets the request `pending_no_units → pending` after creating the assignment, so the admin can actually APPROVE it (previously `acceptRequest` 404'd → recovered emergency was unapprovable).
- **Client-edge network resilience (mobile):**
  - **Client tracking self-heal** — `RequestTrackingScreen`/`TrackingPage` poll the request every **12 s** until terminal, so a screen that opened during `pending_no_units` (or missed a WS event on reconnect) un-freezes and shows the assigned ambulance + live status.
  - **Driver trip-status offline queue** — a network blip on "Patient On Board"/"Complete" no longer loses the transition: `offlineService.queueStatusUpdate`/`syncStatusQueue` (idempotency key, drop on 4xx/at retry cap) replays on reconnect; UI advances optimistically + amber "saved offline — syncing" banner; `startAutoSync` drains request→status→GPS queues on reconnect.
  - **Admin reconnect reconciliation** — `App.tsx` pulls `GET /requests/approvals/pending` on login + every app-foreground (admins get no FCM), so a `emergency_admin_alert` missed during a blip is recovered and re-surfaced.

### 13.6 Availability readiness indicator (life-safety guard)
- `GET /tenants/availability` returns a snapshot incl. `admins.online` = admins who are **active + not Busy + actually WebSocket-connected** (connection-aware, via `wsServer.isUserConnected`). Verified: the count rises when an admin connects and drops when they leave.
- **RED banner** shown to admins/sysadmins when **no admin is online** (emergencies can't be approved) or **ambulances are below the floor**: web `components/data/AvailabilityBanner.tsx` (on the Dashboard), mobile `screens/admin/AdminDashboardScreen.tsx` (top banner). Polls every 15 s; hidden when all-clear.
- This is the **operational** mitigation for the deliberately-NOT-automated approval gate: if 0 admins are online, the system alerts a sysadmin to get one online / use the on-call rota (it does **not** auto-approve).

---

## 14. GPS & maps logic
- **Driver GPS:** native foreground service (`ForegroundService.java`, FusedLocationProvider) + JS poller → `POST /location/update` → Redis `ambulink:live:amb:<id>` (TTL 400 s) + DB last-position fallback + WS `ambulance_moved` fan-out.
- **Accuracy:** stored/shown up to `GPS_DISPLAY_ACCURACY_MAX_M=2000` (coarse Wi-Fi/desktop fixes still pin; only >2000 rejected). Dispatch stays strict via **staleness**, not accuracy.
- **Fleet-map fallback freshness:** DB last-position surfaced only if `last_gps_at` within 900 s (stops days-old/test positions plotting a unit "far away").
- **Coordinate safety:** all lat/lng coerced via `utils/coords.ts` (`num`/`isValidCoord`) before any map — DECIMALs arrive as strings and crash react-native-maps / @react-google-maps otherwise.
- **Markers:** ambulance = vehicle icon + number-plate pill; client/patient = human figure.
- **Live distance/ETA:** client & driver screens call `GET /location/directions` as the unit moves and show the **updating** road distance + ETA (closes as it approaches).
- **Client location capture:** mobile `getCurrentPosition` (high-accuracy → network fallback); web `utils/geo.ts` + **tap-the-map fallback** in the SOS modal (`onMapClick` on `MapComponent`) so an emergency can be fired even when browser geolocation is blocked/denied. Mobile never sends `0,0` (guarded).

---

## 15. Notification flows
| Trigger | Channel(s) | Recipient |
|---|---|---|
| New emergency (gated) | WS `emergency_admin_alert` + FCM | owning tenant admins (skips Busy) |
| Release approved | WS `emergency_dispatch` + FCM | assigned driver |
| Another admin approved | WS `approval_closed` / `lead_admin_assigned` | sibling admins / tenant |
| Driver confirmed (step 2) | FCM "Driver Accepted" + WS `request_updated` | client |
| Live position | WS `ambulance_moved` / `client_moved` | tracking client / driver / tenant |
| Zero units | FCM + SMS (once) | client |
| Cross-tenant dispatch | FCM | receiving tenant admins |

FCM critical alerts use a dedicated sound/channel + iOS apns block + SMS fallback (`fcmService`). WS is the FCM-independent path that works on LAN/USB.

---

## 16. Migrations
**Schema (`database/migrations/`):** `001 tenants → 002 users → 003 ambulances → 004 dispatch_requests → 005 dispatch_assignments → 006 add_missing_columns → 007 deployments → 008 dispatch_coordination`.
**Feature (`src/migrations/`):** `001 profile/request fields`, `002 lockout/medical/fleet cols`, `003 notifications+incidents`, `004 ambulance last_position`, `005 dispatcher+analyst roles`, `006 final_system_status`, `007 availability_floors`, `008 hospital_destination` (tenants get `hospital_lat/lng`, `services`, `is_receiving_hospital`; seeded for tenants 1–5), **`009 create_payments`** (the `payments` table the MoMo service reads/writes — hold_id escrow; the consolidated schema had only an unused `payment_transactions`, so every hold/release/refund previously threw `ER_NO_SUCH_TABLE` → 500. Now fixed).
Seeds: `backend/seeds/` (`001 tenants, 002 users, 003 ambulances, 004 system_config`).

---

## 17. Recent work

### 17.0 Latest (2026-06-24) — emergency-workflow refinements, network resilience, live on-device verification
1. **Admin Decline → INSTANT escalation (bug fix).** Under the approval gate, `declineRequest` only matched `status='notified'`, so a Decline on a `pending_approval` was a **404 no-op** (request just sat out the 60 s). Now it matches `pending_approval`/`notified`, marks the unit `declined`, cancels its timer, releases the lock, and **immediately re-offers to the next-nearest** via the shared `dispatchEngine.escalateToNextNearest`. `_test_decline_escalate.js`.
2. **Dispatch skips tenants with NO reachable admin.** If the nearest unit's tenant has 0 reachable admins (all Busy / none active) and isn't already approved, dispatch/escalation **skips it** and offers the next-nearest tenant that *can* approve — never parks a `pending_approval` nobody can action. Uses `availabilityService.countReachableAdmins` (DB+Redis, process-safe). New shared `escalateToNextNearest` is the **single source of truth** used by the 60 s timeout AND Decline.
3. **Availability rule — "or REDEPLOY clears incident".** Confirmed a unit is unavailable ONLY for (open high/critical incident) or (active trip confirm→delivered), auto-available after delivery. Added: a **(re)deployment auto-resolves the unit's open high/critical incidents** (`deploymentService.deploy`), so redeploying returns it to service (the missing half of "until resolved **or redeployed**"). Kept fuel/insurance/maintenance gates. `_test_availability_rule.js` 9/9.
4. **`pending_no_units` recovery (silent-bug fix).** An emergency that found no unit → `pending_no_units`; when a unit later appears, the retry created a `pending_approval` assignment but **left the request `pending_no_units`** → admin APPROVE 404'd (`acceptRequest` matches only `pending`/`partially_accepted`) → recovered emergency was **unapprovable**. Fix: `offerCandidate` resets the request to `pending` after `createAssignment`. `_test_pending_no_units_recovery.js` 5/5.
5. **Client tracking screen self-heal.** The tracking screen fetched once on mount + relied on WS, so a request that **started as `pending_no_units`** then recovered stayed frozen on "PENDING NO UNITS". Added a **12 s poll** until terminal (mobile `RequestTrackingScreen` `useGetRequestQuery({pollingInterval})`, web `TrackingPage` `setInterval`) — same self-healing pattern as the fleet map.
6. **Network-interference resilience (emergency workflow).** Backend already fails-safe (escalation timers + reconciler watchdog + bounded retries → no request idles regardless of any device's network). Added on the client edge: (a) **driver trip-status offline queue** — a blip when tapping "Patient On Board"/"Complete" no longer **loses** the transition; it's queued (`offlineService.queueStatusUpdate`/`syncStatusQueue`, idempotency key), the UI advances optimistically, an amber "saved offline — syncing" banner shows, and it replays on reconnect; (b) **admin reconnect reconciliation** — `App.tsx` pulls `GET /requests/approvals/pending` on login + every app-foreground so a **missed** `emergency_admin_alert` (no FCM for admins) is recovered. Web admin already polled this.
7. **Emergency popup/screen UX (mobile + web).** Reworked the alert popups into a **compact bottom sheet** so the **map is clearly visible** (the info card no longer covers the centre); added **"📞 Call Patient"** (driver NavigationScreen) and **"📞 Call Driver"** (client tracking, mobile+web); added **"ETA ~N min to scene"** to the admin approval popup; added the **dual-confirm "Hospital approved — connecting you with a driver…"** status (client tracking, mobile+web); driver emergency popup has **no Decline** (auto-escalates) with an explanatory caption.
8. **Web fleet map responsive.** Desktop map height changed from a fixed `580px` to viewport-adaptive (`lg:h-[calc(100vh-12rem)]`, clamped 420–680px) so it adjusts to any resolution; confirmed the app shell uses natural window scroll (no hidden/clipped content) and the fleet side-panel list scrolls internally.
8c. **Web↔mobile emergency-screen parity (web-only).** Closed three gaps found by auditing the mobile emergency screens: (A) added **View Patient Medical** to the web admin popup (`EmergencyAlertModal`, `GET /requests/:id/client-medical`, audit-logged, admin-only); (B) added the **destination-hospital picker** to the web driver console (`DriverConsolePage` — on "Patient On Board" it loads `/hospitals/recommend` + `/hospitals`, `PATCH /requests/:id/destination`, draws the hospital marker, shows "Transporting → [hospital]") so the web driver completes the transport phase like mobile; (C) upgraded the web driver "Call Patient" tel-link to a button. tsc 0; `_test_hospital` 8/8 + `_test_emergency_e2e` 33/33. No backend/mobile change.
8d. **Web fleet map fit-to-markers.** The fleet map centred on the *average* of markers at fixed zoom 13 → with a wide spread (a unit stuck at a stale Kampala coord) the average was empty bush and all markers fell off-screen (side panel listed them, map showed none). Added a `fitToMarkers` mode to `MapComponent` (LatLngBounds `fitBounds`, zoom-capped) used by `LiveMapPage` — mirrors mobile `fitToCoordinates`. NOTE: backend `/location/fleet` was REVERTED to original (no plate/model) per "web must work with the same backend mobile uses"; web gets the plate label from the camelCased `/ambulances` list (`#id` fallback).
8b. **Web fleet markers now render straight from `/location/fleet`** (was: intersection of `/ambulances` ∩ `livePositions`, which could silently hide a live unit not in the `/ambulances` list — mobile already rendered the feed directly). `getFleetLocations` now includes **`plateNumber`/`model`** per entry; `LiveMapPage` builds markers from `livePositions` directly (plate/model from the feed, `/ambulances` only a label fallback). Backend + web (no mobile change). Diagnosed via fleet-manager **Patrick Okot** (`+256771000003`, tenant 1): backend returned 5 units identically for web & mobile — the latent web fragility is now removed.
9. **Data/ops notes from live runs:** FM-prefixed ambulances (`amb111/112/115`) had **NULL `insurance_expiry`** → excluded from dispatch (amb115 set valid; 111/112 still NULL — fix data if needed). Seeded (non-real-device) units go stale fast because the dispatch **GPS staleness window is 120 s**; a real deployed driver phone keeps it fresh (posts every 15 s).

**Tests this round (all green standalone):** `_test_decline_escalate` 8/8 · `_test_availability_rule` 9/9 · `_test_pending_no_units_recovery` 5/5 · regression: `_test_emergency_e2e` 33/33 · `_test_approval_gate` 13/13 · `_test_approval_queue` 6/6 · `_test_completion_cleanup` 13/13 · `_test_lead_failover` 14/14 · `_test_reliability` 7/7 · `_test_momo_timeout` 3/3. **LIVE 60 s timeout** proved escalation fires (no idle). mobile+web `tsc` 0.

### 17.1 (2026-06-23) — reliability hardening + 100% actor use-case verification
1. **Lead-Admin failover (F5★)** — `reconcilerWorker.sweepDisconnectedLeads`: a dropped Lead Admin no longer freezes an emergency's admin controls; leadership transfers to the next connected approver (or clears) after a 45 s grace. `_test_lead_failover` 14/14.
2. **Completion cleanup (F5)** — a *completed* emergency now clears `request_tenant_approvals` + `lead_admin_id` (previously only *cancel* did), preventing orphaned approvals / stale Lead + unbounded table growth. `_test_completion_cleanup` 13/13.
3. **MoMo timeout (system-failure guard)** — all MoMo calls bounded by `MOMO_TIMEOUT_MS=10000`; a slow/unreachable gateway can no longer hang a booking/cancel → DB-pool exhaustion → API-wide stall. `_test_momo_timeout` 3/3.
4. **`payments` table created (migration 009)** — the schema shipped an unused `payment_transactions`; the code uses `payments` (hold_id escrow), which never existed → every hold/release/refund threw `ER_NO_SUCH_TABLE` → 500. Now fixed (UC-HA20 / UC-HS3 work).
5. **BullMQ hygiene (F8)** — `bookingReminderQueue.add` now sets `removeOnFail` (no lingering failed jobs).
6. **Full actor use-case verification — every actor, 100%, live-tested:** Super Admin 15/15 (UC-SA1–11), Hospital Sysadmin 8/8 (UC-HS1–3 + AV), Hospital Admin 24/24 (UC-HA1–24), Fleet Manager 19/19 (UC-FM1–18), Dispatcher 11/11 (UC-DP1–5), Report Analyst 12/12 (UC-RA1–6), Driver 14/14 (UC-D1–16), Client 20/20 (UC-C1–20) = **123/123** (one suite per actor: `backend/_test_uc_<actor>.js`).
7. **Emergency "approve release failing" (web) — fixed.** Backend was 100% correct (new `_test_emergency_e2e.js` 33/33 — full workflow incl. gate ordering, alert/queue contents, Lead+observer lockout, dual-confirm, live `ambulance_moved`/`client_moved`, distance/ETA, destination re-route, completion cleanup). The web/mobile modals (a) **masked the real error** (read `e.response.data.message` but apiClient puts the real reason on `e.message`) → only ever showed "Failed to approve", and (b) left an **escalated/stale request in the queue** so every click 404'd. Fixed in `EmergencyAlertModal.tsx` (reconcile queue vs the server's authoritative `approvals/pending`, surface the real error, 404 → drop+advance) and mobile `RequestAlertScreen.tsx`. The admin must still approve within the 60 s window (by design) — but a missed/escalated one is now shown clearly and removed, never left "failing".
8. **Fleet map: deployed ambulances vanishing — fixed.** `getFleetLocations` had a flat 900 s freshness cap (session 54) that dropped an **actively-deployed** unit once its live ping lapsed → "deployed & available but not on the map" (web + mobile). Now the fallback LEFT JOINs `deployments`: a unit with an **active deployment is always shown** at its last-known position (flagged `stale:true, deployed:true`) regardless of age, while undeployed units still respect the 900 s cap (keeps the anti-"far away leftover coord" protection). **Backend-only — no client rebuild**; web/mobile re-pull `/location/fleet` every 15 s. `_test_fleet_deployed_visible.js` 4/4. (Emergency tracking maps — client+ambulance markers, distance/ETA, details — verified by `_test_emergency_e2e.js` 33/33.)
9. **Full regression — NO workflow/logic regressions.** Every emergency/maps/location feature re-verified from a clean slate (hospital 8/8, web_emergency 12/12 — with a test-only fix to make its driver-alert assertion gate-aware, coarse_fleet 9/9, approval_gate 13/13, etc.). The only product change this round = migration 009; everything else was test-only.

### 17.2 Prior session (2026-06-21)
1. **Fleet map "far away" units** → `FLEET_FALLBACK_MAX_AGE_S=900` freshness cap + cleaned stale/test coordinates (the `0.347,32.582` Kampala test coord injected by test scripts).
2. **Coarse-GPS dropped** → `GPS_DISPLAY_ACCURACY_MAX_M=2000` at all gates (validator, service, mobile, **web driver console**) so deployed units pin even on weak/desktop GPS.
3. **Multi-tenant credentials** seeded + verified (46 accounts).
4. **Client live distance/ETA** added to mobile + web tracking (was discarded from the directions response).
5. **Emergency = no manual assignment** → removed "Assign Driver" from emergency admin popups (mobile + web); confirmed auto-dispatch + tenant-aware escalation already correct.
6. **Client couldn't fire emergency from web** → tap-the-map fallback in SOS modal; mobile `0,0` ocean-dispatch guard.
7. Escalation window kept **60 s** (6 s rejected as too short for humans).
8. **Prioritized approval queue** (web + mobile + `GET /requests/approvals/pending`) so admins clear concurrent releases within 60 s — replaces stacked sirens; keeps full fan-out + first-wins; **approval stays human (no auto-release — an earlier auto-release attempt was reverted)**.
9. **Connection-aware availability + RED "no admin online" banner** (web Dashboard + mobile admin dashboard) fed by `admins.online` on `GET /tenants/availability` — operational guard for the no-admin case.
10. **Availability improvement (effective capacity):** the coarse-GPS fix (#2) means deployed units on weak/indoor/desktop GPS now actually become **dispatch-eligible** (previously they streamed no position → invisible to dispatch). Cross-tenant dispatch + tenant-first escalation + min-floor + zero-units fallback confirmed working (not changed). **Not added:** auto-deploy / reserve units.
11. **Destination hospital (transport phase):** migration 008 (hospitals get location + services) + `hospitalService` recommend/list + `GET /hospitals[/recommend]` + `PATCH /requests/:id/destination` + WS `destination_set`. Driver gets a hospital picker at pickup (auto-recommended by emergency type, or manual/custom pin); driver + client maps re-route scene → hospital with a green hospital marker + "Transporting → [Hospital] · ETA". See §13.6b. Tests `_test_hospital` 8/8.

**Tests (all green):** actor 67/67 · usecases 86/86 · coverage 35/35 · availability_floors 24/24 · admin_then_driver 6/6 · cross_tenant_escalation 5/5 · fleet_map_visibility 4/4 · approval_queue 6/6 · availability_online 5/5 · **hospital 8/8**. Web+mobile `tsc` 0. Web rebuilt; **APK rebuilt + installed on device `1327637499001990`** (clean uninstall+install → re-login required).

---

## 18. Build / run / deploy
| Action | Command |
|---|---|
| Backend run | `node src/server.js` in `backend/` (port 3000) |
| Backend restart | kill PID on :3000 → relaunch `node src/server.js` (hidden process; logs `_srv_out.log`/`_srv_err.log`) |
| Web build | `npm run build` in `web/` (= `tsc && vite build`) → `web/dist` |
| Web dev | `npm run dev` (HTTPS :5173) |
| **Mobile build (RELEASE — standard)** | `./gradlew assembleRelease` in `mobile/android/` → `C:\ambulink-build\app\outputs\apk\release\app-release.apk`. **Always build release** — the Google Maps key is restricted to the release keystore SHA-1 `48:E5:…`; a *debug* build (different SHA-1) renders a **blank map**. |
| Mobile build (debug) | `./gradlew assembleDebug` → `…\debug\app-debug.apk`. Avoid for normal use (breaks maps); only for JS-bundle debugging. |
| Mobile APK output dir | `C:\ambulink-build\app\outputs\apk\…` (build dir is overridden to `C:/ambulink-build/app`, NOT `mobile/android/.../build`) |
| **Mobile install** | release-over-release: **`adb install -r <release-apk>`** — same signature, so **no uninstall and the login/session is preserved**. A **clean** install (`adb uninstall com.ambulink` then `adb install`) is only needed when switching from a *debug* build (signature change) or after `INSUFFICIENT_STORAGE` (free space first). |
| Launch on device | `adb shell monkey -p com.ambulink -c android.intent.category.LAUNCHER 1` |
| System scripts | root `startsystem.bat` / `refreshsystem.bat` / `checksystemstatus.bat` |
| adb | `~/AppData/Local/Android/Sdk/platform-tools/adb.exe` · device `1327637499001990` |

---

## 19. Test suites (`backend/`, server must be on :3000)
**Actor use-case suites (one per actor, 123/123):** `_test_uc_superadmin.js` (15), `_test_uc_hospital_sysadmin.js` (8), `_test_uc_hospital_admin.js` (24), `_test_uc_fleet_manager.js` (19), `_test_uc_dispatcher.js` (11), `_test_uc_report_analyst.js` (12), `_test_uc_driver.js` (14), `_test_uc_client.js` (20).
**Workflow / reliability suites:** `_test_emergency_e2e.js` (**33, full emergency workflow E2E — the core**), `_test_approval_gate.js` (13), `_test_approval_queue.js` (6), `_test_completion_cleanup.js` (13), `_test_lead_failover.js` (14), `_test_decline_escalate.js` (8, admin Decline → instant escalate + no-admin skip), `_test_availability_rule.js` (9, trip/incident availability + redeploy-clears-incident), `_test_pending_no_units_recovery.js` (5, recovered request stays approvable), `_test_momo_timeout.js` (3), `_test_hospital.js` (8, destination hospital), `_test_web_emergency.js` (12, web modal + gate WS flow), `_test_optional_location.js` (6), `_test_reliability.js` (7), `_test_availability.js` (8), `_test_billing_policy.js` (13), `_test_coarse_fleet.js` (9), `_test_more.js` (25), `_test_web_flows.js` (8), `_test_tenant_crud.js` (13), `_test_superadmin.js` (9). Run `node backend/<suite>.js`.

> **Test isolation gotchas (important):** emergency-creating suites leave orphaned `pending`/`pending_approval` requests holding `ambulink:dispatch:amb:*` locks and drivers in `deployments.status='active'` — run them from a clean slate or they cascade-fail (e.g. all units locked → next SOS = `pending_no_units`). **Reset between heavy runs:** `UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'` + cancel open `dispatch_requests` + SCAN-del `ambulink:dispatch:amb:*`. Do NOT pre-deploy Kampala units before `_test_hospital` (Gulu, picks first-available) or `_test_web_emergency` (uses driver 5). Auth: seed accounts pwd `Ambulink@123`; the `+25677100000x` accounts (used by some suites) are pwd `Password123!`. `/deployment/undeploy` needs `{deploymentId}` (from the managed-deploy response), not driverId/ambulanceId.

---

## 20. Known caveats / deferred
- Ranking degrades to **straight-line** distance if Distance Matrix API is unavailable.
- Availability floors: **core enforced**; tiered partner/network dispatch, reserve units, zones, predictive = **not implemented**.
- Emergency popups need the app **foregrounded + WS connected** (FCM unreliable on LAN/ngrok). ngrok flaps on campus net → prefer **USB**. Mitigation added: **admin reconnect reconciliation** (App.tsx re-pulls pending approvals on foreground) recovers a missed admin alert; the backend escalates regardless so no incident stalls.
- **FM-prefixed ambulances** (`amb111/112/115`, fleet-manager-created) shipped with **NULL `insurance_expiry`** → excluded from dispatch until insurance is set (amb115 fixed; 111/112 still NULL). Set a valid `insurance_expiry` to make them dispatch-eligible.
- **Demo gotcha:** the dispatch **GPS staleness window is 120 s** — a *seeded* (non-real-device) ambulance position goes stale fast, so a scripted demo must re-seed just before firing OR rely on the recovery path. A real deployed driver phone keeps GPS fresh (posts every 15 s).
- Web geolocation needs a **secure context** (HTTPS/localhost); SOS tap-the-map covers insecure/denied cases.
- Non-emergency bookings are **manually assigned** by admin/fleet (never auto-dispatched).
- Authoritative spec docs in repo root: `ambulinklogic.md`, `AMBULINK_USE_CASES_AND_WORKFLOW.md`, `AMBULINK AVAILABILITY.docx`, `AMBULINK_Workflow_Revised.docx`, `ambulink final system status.md`.

---

## 21. File map
```
backend/src/
  app.js / server.js                       # express app + boot (port 3000)
  routes/index.js                          # mounts all /api/v1 routers (incl. /hospitals)
  controllers/{request,location,deployment,user,tenant,ambulance,incident,report,auth,client,payment,ussd,hospital}Controller.js
  services/dispatch/
    dispatchEngine.js                       # selection + ranking + offerCandidate + approval gate
    escalationManager.js                    # BullMQ escalation scheduling
    zeroUnitsFallback.js                    # no-units handling
    collisionGuard.js / haversine.js / directions.js / distanceMatrix.js
  workers/escalationWorker.js               # timeout → tenant-aware re-dispatch
  workers/{retry,reconciler,delayMonitor,bookingReminder,healthCheck,cleanup,report}Worker.js
  services/availability/availabilityService.js   # min floors + countOnlineAdmins (connection-aware)
  services/hospital/hospitalService.js      # destination hospital recommend/list (services + distance)
  services/request/requestService.js        # incl. getPendingApprovals (queue) + setDestination
  services/location/locationService.js      # GPS store + fleet locations
  services/location/gpsValidator.js         # accuracy/speed/coord gates
  services/notification/{fcmService,smsService}.js
  websocket/wsServer.js                     # pushToUser / pushToTenant / broadcast / isUserConnected
  config/constants.js                       # all thresholds/timers (§12)
  migrations/008_hospital_destination.sql   # hospitals get location + services
  utils/usbBridge.js                        # auto adb reverse
mobile/src/
  App.tsx                                   # WS emergency interrupt → popups/queue + deployment GPS poster
  screens/admin/RequestAlertScreen.tsx      # approval popup + "N more" queue badge + advance
  screens/driver/{RequestAlertScreen,NavigationScreen,TripCompleteScreen}.tsx  # confirm / nav + hospital picker / complete
  screens/client/RequestTrackingScreen.tsx  # live tracking + scene→hospital route
  screens/admin/AdminDashboardScreen.tsx    # RED "no admin online" banner
  services/approvalQueue.ts                 # mobile admin approval queue store
  services/gpsService.ts, websocketService.ts, api.ts, offlineService.ts, fcmService.ts
  config/serverConfig.ts                    # transport auto-detect
  utils/coords.ts, utils/constants.ts
  android/app/src/main/java/com/ambulink/ForegroundService.java   # native GPS
web/src/
  pages/client/{MyRequestsPage,TrackingPage}.tsx   # SOS (tap-map) + tracking (scene→hospital)
  pages/driver/DriverConsolePage.tsx        # web driver deploy + GPS stream
  pages/dashboard/{DashboardPage,LiveMapPage}.tsx  # dashboard (+AvailabilityBanner) / fleet map
  components/data/MapComponent.tsx          # Google Maps JS wrapper (onMapClick + hospital marker)
  components/data/AvailabilityBanner.tsx    # RED "no admin online" banner
  components/emergency/EmergencyAlertModal.tsx     # prioritized approval QUEUE
  stores/fleetStore.ts, services/websocketService.ts
  utils/geo.ts, utils/coords.ts
```
```
root/
  LATTESTSYSTEM_STATUS.md   ← this file
  WORKING_CREDENTIALS.md
  startsystem.bat / refreshsystem.bat / checksystemstatus.bat
```
