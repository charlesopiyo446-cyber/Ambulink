# AMBULINK — Final System Status & Validation Specification

**Document type:** Authoritative system specification — the single source of truth against which the AMBULINK system is **built, validated, and tested**.
**Version:** 1.0 (Final)
**Date:** 2026-06-18
**Supersedes/extends:** `ambulinklogic.md` (v2.3), `EMERGENCY_WORKFLOW_1_IMPLEMENTATION.md`, `emergency workflow (1).md`

---

## Part 0 — How to use this document

This document defines (a) **what the system already does and must continue to do** (regression baseline), and (b) the **three change sets** that bring it to final state:

- **Change Set A — Emergency Approval-Gate Workflow** (from `emergency workflow (1).md`)
- **Change Set B — Tenant-Policy-Driven Payment** (payment shown only when the tenant charges)
- **Change Set C — Optional Location for Normal (non-emergency) Requests**
- **Change Set D — Additional minimal improvements** (from system analysis)

Every change is **additive and minimal**, gated behind a feature flag where it alters existing behavior, and traceable to an acceptance test in **Part 7 (Validation Matrix)**. **Part 6** is a dedicated analysis of probable causes of bugs, stalling, idle processes, and system failure (existing and change-introduced), each with a required mitigation and a reliability test.

---

## Part 1 — System Overview (Baseline)

### 1.1 What AMBULINK is
A multi-tenant emergency ambulance dispatch platform for Northern Uganda. Clients (patients) request ambulances; tenant organizations (hospitals, independents, government) own ambulances and staff. The system selects the nearest suitable ambulance across **all** tenants, coordinates dispatch, and tracks the trip live to completion.

### 1.2 Architecture
- **Backend:** Node.js/Express, MySQL (write + read replica via `db.query`/`db.readQuery`), Redis (GPS state, locks, admin-busy flags), BullMQ (escalation, reminders, delay monitor, cleanup, reporting), Firebase RTDB (secondary realtime mirror — fire-and-forget), WebSocket (`wsServer`, primary realtime), FCM (push), MoMo (mobile-money holds).
- **Mobile:** React Native (client, driver, admin, fleet, dispatcher, report-analyst, sysadmin, super-admin role navigators).
- **Web:** React + Vite (full actor parity; HTTPS via basic-ssl; WS proxied through `/ws`).
- **Transport autodiscovery:** mobile connects over USB / LAN / ngrok / localhost automatically.

### 1.3 Actors & roles
`client`, `driver`, `hospital_admin`, `hospital_sysadmin`, `fleet_manager`, `dispatcher`, `report_analyst`, `super_admin`. RBAC enforced in middleware; roles are first-class (DB enum migration 005).

### 1.4 Core entities
- `tenants` — organizations; `type ∈ {hospital, independent, government}`; `rate_card` JSON.
- `users` — all actors, scoped by `tenant_id` (clients may be tenant-less / self-registered).
- `ambulances` — owned by a tenant; `status ∈ {available, en_route, busy, …}`; fuel/insurance/health fields.
- `deployments` — active driver↔ambulance pairing (a unit is only dispatchable when actively deployed with fresh GPS).
- `dispatch_requests` — a client's request (emergency or non_emergency).
- `dispatch_assignments` — ambulance↔request offers with a status state machine.
- `incident_reports`, `notifications`, `feedback_ratings`, `sla_violations`, `audit_logs`.

### 1.5 Request lifecycle (baseline, emergency)
`pending → (assignment notified) → in_progress → transporting → completed` with assignment states `notified → accepted → en_route → on_scene → transporting → completed`. Escalation (BullMQ, 60s emergency / 3min default) re-dispatches on driver no-response; zero-units fallback handles no-availability.

---

## Part 2 — Change Set A: Emergency Approval-Gate Workflow

> Full engineering detail in `EMERGENCY_WORKFLOW_1_IMPLEMENTATION.md`. This section is the **validation-level** summary and is authoritative for testing.

### 2.1 Principle
A client owns the request. Ambulances belong to tenants. **A tenant admin must APPROVE the release of their ambulance before the driver is dispatched.** Approval is cached per-(request, tenant): once granted, every ambulance of that tenant is covered for that incident, so driver-level retries inside the tenant need no re-approval. Only escalation to a **new tenant** re-triggers approval. The system never idles — every stage has a timeout → escalation → fallback.

### 2.2 Required behavior (the gate)
| # | Rule | Acceptance |
|---|---|---|
| A1 | Selection searches **all tenants** for the globally nearest eligible unit (available, online, GPS-fresh, driver logged in, not on an emergency, no open high/critical incident). | `getActiveAmbulances` baseline |
| A2 | After selection, the unit's tenant admins receive an **APPROVE AMBULANCE RELEASE** popup (full-screen, 60 s siren). The **driver is NOT notified yet**. | A-test-1 |
| A3 | **First admin approval wins.** Others' popups auto-cancel with **"Incident already approved by another admin."** | A-test-2 |
| A4 | First approver becomes **Lead Admin**; all other tenant admins become **Observers** (read-only: cannot re-approve, change ambulance, or cancel dispatch). | A-test-6 |
| A5 | On approval, the assignment is released to the driver → **CONFIRM GOING TO SCENE** popup (60 s siren). | A-test-1 |
| A6 | **Driver no-response (same tenant has more units):** next driver in the **same tenant** is alerted **with no new approval**. | A-test-3 |
| A7 | **Driver no-response (tenant exhausted):** next nearest unit from **another tenant** → **new approval cycle**. | A-test-4 |
| A8 | **Admin no-response within 60 s:** that ambulance is auto-excluded; next nearest selected; new tenant ⇒ new approval. | A-test-5 |
| A9 | Trip progression (en_route → on_scene → on_board/transporting → completed), client live tracking, ambulance release, completion + rating — unchanged from baseline. | A-test-7 |

### 2.3 Data model (additive)
- `dispatch_assignments.status` gains **`pending_approval`** (precedes `notified`).
- `dispatch_requests.lead_admin_id` (FK users) — the Lead Admin.
- New table `request_tenant_approvals (request_id, tenant_id, approved_by, approved_at, UNIQUE(request_id,tenant_id))` — the approval cache (first-wins via `INSERT IGNORE`).

### 2.4 Control changes (minimal)
- `dispatchEngine.dispatch()` / `dispatchToSpecificAmbulances()` check the approval cache: approved ⇒ create `notified` + driver alert; not approved ⇒ create `pending_approval` + admin approval alert (reuses `notifyTenantAdmins`).
- Admin **approve** reuses `PATCH /requests/:id/accept` → first-wins insert, set `lead_admin_id`, promote to `notified` + driver `sendNotification`, broadcast `approval_closed` + `lead_admin_assigned`.
- `escalationWorker` carries `phase ∈ {admin_ack, driver_ack}`; driver re-dispatch is **tenant-first**.
- Observer guard: non-lead admin mutations on an in-progress emergency → `403`.
- Constants: `ADMIN_ACK_DELAY_EMERGENCY_MS = 60000`. Feature flag `EMERGENCY_APPROVAL_GATE` (default `true`; `false` restores baseline simultaneous-notify).

### 2.5 Frontend (label/handler only)
- Admin alert screens (mobile `admin/RequestAlertScreen.tsx`, web `EmergencyAlertModal.tsx`): button **"APPROVE AMBULANCE RELEASE"**; handle `approval_closed` (dismiss + toast) and Observer read-only mode.
- Driver alert (`driver/RequestAlertScreen.tsx`): unchanged — now simply fires post-approval; button reads **"CONFIRM GOING TO SCENE"**.
- Client: status label **"Ambulance approved"** between "Searching…" and "En route".

---

## Part 3 — Change Set B: Tenant-Policy-Driven Payment

### 3.1 Requirement
> Normal (non-emergency) ambulance booking must show **payment options only if the tenant's policy demands payment**. Some tenants provide the service **free of charge**. Payment behavior is therefore **per-tenant policy**, not global.

### 3.2 Current state (gap)
- `requestValidator.nonEmergency` **requires** `payment_method ∈ {momo, cash}` for every booking.
- `fareCalculator` already returns **fare 0 for `type='government'`** tenants, but there is **no explicit, admin-controlled "this tenant does not charge" policy** for hospital/independent tenants, and the client UI always shows payment options.
- Mobile `BookingScreen` and web `BookingPage` always render "Payment Method *".

### 3.3 Design (minimal, additive)
**Add an explicit tenant billing policy** so any tenant (not just government) can be free, and surface it to clients.

**Data model** — `tenants` gains:
```sql
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS service_billing_policy ENUM('free','paid') NOT NULL DEFAULT 'paid'
    COMMENT 'free = tenant provides ambulance service at no charge; paid = client pays'
    AFTER rate_card;
-- Backfill: government tenants default to free.
UPDATE tenants SET service_billing_policy = 'free' WHERE type = 'government';
```
> `service_billing_policy` is the authoritative switch. `rate_card` still defines *how much* a `paid` tenant charges. `government`-type free behavior is preserved and now generalized.

**Backend**
1. `tenantValidator` (create/update): accept `service_billing_policy ∈ {free,paid}` (optional).
2. `tenantService` create/update + `tenantController`: persist the field; expose it on `GET /tenants/:id` and `GET /tenants` so the client app can decide whether to show payment UI.
3. `fareCalculator.calculateFare`: return `{ fare_ugx: 0, free: true }` when the tenant's `service_billing_policy = 'free'` (in addition to the existing `government` rule).
4. `requestValidator.nonEmergency`: make `payment_method` **optional**; when present must be `momo|cash`; **allow `'none'`**. (`emergency` requests never carry payment — unchanged.)
5. `createNonEmergencyRequest`:
   - Resolve the effective tenant (`preferred_tenant_id`, else client's tenant).
   - If tenant policy is `free` → force `payment_status='none'`, `payment_method='none'`, `fare_estimate_ugx=0`, `agreed_amount_ugx=0`, skip MoMo hold entirely.
   - If `paid` → existing behavior (fare estimate, optional MoMo hold).

**Frontend (mobile `BookingScreen.tsx`, web `BookingPage.tsx`)**
- After the client selects a `preferred_tenant_id`, read that tenant's `service_billing_policy`.
- `free` ⇒ **hide the Payment Method block and fare/agreed-amount fields**; show a "Free service (provided by <tenant>)" note; submit with `payment_method: 'none'`.
- `paid` ⇒ existing payment UI; `payment_method` required client-side.
- When no tenant is pre-selected, default to showing payment (safe), and re-evaluate once a tenant is chosen.

### 3.4 Acceptance (see B-tests)
- Booking to a `free` tenant succeeds with no payment, `payment_status='none'`, `fare=0`, no MoMo call.
- Booking to a `paid` tenant behaves exactly as today.
- Government tenants remain free without explicit configuration.

---

## Part 4 — Change Set C: Optional Location for Normal Requests

### 4.1 Requirement
> Location must be **optional** for normal (non-emergency) ambulance requests. (Emergency requests still require a precise GPS scene location — that is safety-critical and unchanged.)

### 4.2 Current state (gap)
`requestValidator.nonEmergency` **requires** `scene_lat`/`scene_lng`; `createNonEmergencyRequest` assumes they exist (distance calc, dispatch).

### 4.3 Design (minimal, additive)
**Validator** — `requestValidator.nonEmergency`: make `scene_lat`/`scene_lng` **optional** (validate range only when present). At least one of {`scene_lat`+`scene_lng`, `destination_address`, `notes`, `pickup_at`} should be present (a booking must carry *some* locating/intent info — soft guard, returns `400` only if the request is entirely empty).

**Service** — `createNonEmergencyRequest`:
- Accept `null` scene coordinates. Store `NULL` (column already nullable for non-emergency? — verify; if `NOT NULL`, relax via migration for `non_emergency` rows).
- Distance/fare: if no `scene_lat/lng` and no destination, fall back to the existing default distance (10 km) for the estimate, or `0` for `free` tenants.
- Non-emergency requests are **manually assigned by an admin/fleet manager** (baseline: `dispatch()` early-returns for `non_emergency`), so the missing GPS does not break auto-dispatch. The coordination panel must tolerate `NULL` scene coordinates (show "Location: not provided / by phone").

**Migration (only if needed)**
```sql
-- Allow NULL scene coordinates for non-emergency bookings (no-op if already nullable).
ALTER TABLE dispatch_requests
  MODIFY COLUMN scene_lat DECIMAL(10,7) NULL,
  MODIFY COLUMN scene_lng DECIMAL(10,7) NULL;
```
> **Guard:** application logic must keep requiring `scene_lat/lng` for `request_type='emergency'` (enforced in `requestValidator.emergency`, unchanged). Only the non-emergency path relaxes.

**Frontend** — mobile/web booking: mark location field **"(optional)"**; allow submit without it; if omitted, prompt for a `destination_address`/`notes` text so the crew knows where to go.

### 4.4 Acceptance (see C-tests)
- Non-emergency booking with **no** `scene_lat/lng` returns `201`, stores `NULL`, coordination panel renders it.
- Emergency booking with no location still returns `400` (unchanged).

---

## Part 5 — Change Set D: Additional Minimal Improvements (from analysis)

These are low-risk, high-value gaps found while studying the system. Each is independently optional and additive.

| # | Improvement | Rationale | Minimal change |
|---|---|---|---|
| D1 | **Idempotency for non-emergency bookings** | Emergency requests already de-dupe via `idempotencyKey`; double-tap on the Book button can create duplicate bookings. | Accept optional `idempotencyKey` on `non-emergency`; reuse the existing emergency de-dup guard. |
| D2 | **Surface `payment_status` consistently to client** | `none/hold/paid` exists but is not always shown; with free tenants this matters. | Include `payment_status` + `service_billing_policy` in request detail responses; render a chip in client UI. |
| D3 | **Booking requires a contactable phone when location is omitted** | If location is optional (Change C), the crew needs a callback number. | Default to the client's stored phone; allow an override `contact_phone` on the booking (optional, validated). |
| D4 | **Observer/Lead audit trail** | Approval gate introduces lead/observer; record who approved/observed for accountability (DPA 2019). | `auditService.log` entries on approve / observer-blocked actions (reuse existing audit pipeline). |
| D5 | **Cancel-safety on `pending_approval`** | A client cancelling while awaiting approval must release the held unit + cancel admin alerts. | `cancelRequest` already releases assignments; extend to delete `request_tenant_approvals` and broadcast `approval_closed`. |
| D6 | **Tenant policy on emergencies is N/A** | Emergencies are never billed in-app (life-safety); ensure no payment field leaks into the emergency path. | Assert `emergency` validator carries no payment fields (already true) — add a regression test. |

> Anything beyond this list is deliberately **out of scope** to honor the "minimal change" constraint.

---

## Part 6 — Failure-Mode, Stalling & Idle-Process Analysis

This section catalogs the **probable causes of bugs, stalling, idle processes, and system failure** — in the existing system and (especially) those **introduced or amplified by the new change sets**. Each has a concrete mitigation that is part of the implementation contract. Items marked **★** are *new risks created by Change Set A's approval gate* and must be implemented, not just noted.

### 6.1 Stalling / stuck-state risks (request or ambulance never progresses)

| # | Failure mode | Root cause (grounded in code) | Mitigation (required) |
|---|---|---|---|
| F1 ★ | **Ambulance stuck unavailable for up to 2 h** | `collisionGuard.lockAmbulance` uses `AMBULANCE_LOCK_TTL_S = 7200`. The new `pending_approval` step takes the lock at *selection*. If no admin ever approves **and** the admin-ack escalation job is lost (Redis/BullMQ hiccup), the unit stays locked ~2 h while showing "available" in DB → invisible stall. | The admin-ack BullMQ job **must** release the lock + exclude the unit on timeout (Part 2.4 `phase:'admin_ack'`). Add a **reconciler sweep** (D-worker) that releases ambulance locks whose assignment is `pending_approval`/`escalated`/terminal. Set lock TTL on `pending_approval` to the admin-ack window (≤120 s), re-acquired on release-to-driver. |
| F2 ★ | **Request stalls in `pending` with no live timer** | Approval gate adds a state (`pending_approval`) whose only forward driver is the BullMQ admin-ack job. If that job fails to schedule (the `escalationManager.scheduleEscalation` try/catch *throws* — and `dispatch()` would surface it), or Redis is down at enqueue, the request idles forever. | Treat enqueue failure as fatal for that candidate → immediately fall through to next-nearest or `zeroUnitsFallback`. Never leave a `pending_approval` assignment without a scheduled job. Add a **watchdog**: any assignment `pending_approval` older than `2 × ADMIN_ACK_DELAY` with no live job → force-escalate. |
| F3 | **`pending_no_units` request never resolves** | `zeroUnitsFallback` caps at `MAX_RETRIES=15` (~15 min) then `retryWorker` marks it failed. Correct today — but the approval gate must **not** bypass this: a request that exhausts all tenants (all `pending_approval` timeouts) must land in the same bounded fallback, not loop. | Escalation worker's "no candidates" path already calls `zeroUnitsFallback.handle`. Ensure the admin-ack-timeout path also feeds the **same** bounded counter (don't start a fresh uncapped loop). |
| F4 | **Lock leak across crashes / heavy test runs** | Locks are Redis keys with TTL but are released explicitly in many paths; an exception between `lockAmbulance` and `createAssignment` can orphan a lock (mitigated by try/catch+release today). Known operationally: *"Clear `ambulink:dispatch:amb:*` Redis locks between heavy suites."* | Keep the existing try/catch-release. Add the **reconciler sweep** (F1) as the safety net. Document the manual `DEL ambulink:dispatch:amb:*` recovery. |
| F5 ★ | **Orphaned `request_tenant_approvals` / `lead_admin_id`** | On client cancel or completion while `pending_approval`, a stale approval row could let a *future* re-selection of that tenant skip approval incorrectly, or a disconnected Lead Admin blocks all observer actions forever (Part 4 "Lead Admin can be replaced if disconnected" is in the source workflow but easy to omit). | `cancelRequest`/completion must delete `request_tenant_approvals` for the request + broadcast `approval_closed` (Change D5). Implement **Lead-Admin reassignment**: if the Lead's socket is gone > N s, promote the next approving/observing admin (or unblock observer actions). |

### 6.2 Idle-process / runaway-loop risks (resource exhaustion)

| # | Failure mode | Root cause | Mitigation |
|---|---|---|---|
| F6 | **Notification storm / wedged event loop** | Historically the zero-units retry loop never incremented its counter → **8,783 SMS/FCM sends** wedged the loop (fixed). The new approval fan-out re-broadcasts to *all* tenant admins each escalation; a flapping selection could re-alert repeatedly. | De-dup admin alerts per (request, tenant) using the `request_tenant_approvals` existence check **before** fanning out. Keep all FCM/SMS fire-and-forget. Re-assert the bounded retry counter invariant in tests (F-test-2). |
| F7 | **Offline-queue poison message** | Mobile offline queue previously re-posted a failed emergency on every reconnect forever (fixed: drop on 4xx + retry cap + idempotency key). | Unchanged — but the new optional-`idempotencyKey` for non-emergency (Change D1) must reuse the **same** de-dup guard so a retried booking can't double-create. |
| F8 | **BullMQ jobs accumulate / never cleaned** | Escalation/retry/reminder queues; jobs use `removeOnComplete`. A job that throws without `removeOnFail` lingers. | Ensure all `.add()` calls set `removeOnComplete` **and** `removeOnFail` (zeroUnitsFallback does; verify escalation/admin-ack jobs do too). |

### 6.3 Blocking / latency risks (request appears to "hang")

| # | Failure mode | Root cause | Mitigation |
|---|---|---|---|
| F9 | **Accept/approve hangs after a restart** | Known: awaited Firebase RTDB mirror writes froze admin-accept/trip-status when Firebase creds were invalid (clock skew). Fixed by fire-and-forget. The new **approve-release** path adds DB work + driver notify — must not re-introduce an awaited external call. | Keep every Firebase/FCM/SMS call fire-and-forget in the approve path. The only awaited work is the local transaction (first-wins insert + promote-to-notified). |
| F10 | **Google Maps Distance/Directions latency stalls dispatch** | `rankCandidates` awaits Distance Matrix; a slow/denied Maps API delays selection. Today it falls back to haversine ordering if `distances` is null. | Preserve the haversine fallback and a bounded timeout on the Maps call so selection never blocks on an external API. |
| F11 | **Transaction deadlock under concurrent approvals** | `acceptRequest` and `driverAccept` both `SELECT … FOR UPDATE` the request row. Adding the approval first-wins insert inside the same row-lock is correct, but two admins + a driver racing could deadlock if lock order differs. | Keep a **single consistent lock order**: always lock `dispatch_requests` row first, then touch `dispatch_assignments`/`request_tenant_approvals`. First-wins uses `INSERT IGNORE` (no extra row lock). Add the concurrent-approval test (F-test-1). |

### 6.4 Data-integrity / correctness risks (Change Sets B & C)

| # | Failure mode | Root cause | Mitigation |
|---|---|---|---|
| F12 | **Free-tenant booking still charges (or paid-tenant booking is free)** | If `service_billing_policy` is read inconsistently (client UI vs. backend), a free tenant could place a MoMo hold or a paid tenant skip it. | **Backend is authoritative**: `createNonEmergencyRequest` re-checks the tenant policy server-side and ignores client-sent payment fields when policy = `free`. UI is advisory only. |
| F13 | **Null-location crash in dispatch/coordination/maps** | Making `scene_lat/lng` optional (Change C) can crash distance calc, coordination panel, or `react-native-maps`/`@react-google-maps` (known string/null coord crash class — `utils/coords.ts`). | Guard every coordinate read with the existing `num()/isValidCoord` coercion. Coordination panel + maps must render "location not provided" when null. `fareCalculator` must accept null distance. Emergency path still rejects null GPS (validator). |
| F14 | **`rate_card` double-stringify regression** | Known: validator sends JSON string, service re-stringified → custom rates ignored. The new `service_billing_policy` write must not re-break this. | Persist `service_billing_policy` as a plain column (not inside `rate_card` JSON); leave the existing rate_card handling untouched. |

### 6.5 Cross-cutting reliability invariants (must hold after all changes)

1. **No state without a timer.** Every non-terminal request/assignment state has exactly one live BullMQ job advancing it; losing the job triggers a watchdog, not an indefinite idle.
2. **Every lock has an owner and a release path.** Acquired only with a matching release on success, failure, cancel, complete, and timeout; the reconciler sweep is the backstop.
3. **External calls never block core flow.** Firebase, FCM, SMS, MoMo, Google Maps are all fire-and-forget or bounded-timeout with a local fallback.
4. **Bounded everything.** Retries, escalations, and fan-outs are counter-capped; no uncapped loops.
5. **Backend is the source of truth** for billing and required fields; the client UI cannot override policy or skip server validation.
6. **Tenant isolation never leaks** even on the new broadcast events (`approval_closed`, `lead_admin_assigned` scoped to the owning tenant only).

---

## Part 7 — Validation & Test Matrix

The system is considered **valid** when every row passes. New tests follow the existing `backend/_test_*.js` style; the full legacy suite must stay green with feature flags at their defaults.

### 7.1 Regression baseline (must stay green)
- `_test_*`, `coverage_test.js`, integration suites — all currently green per session history (35/67/196/… assertions). Run with `EMERGENCY_APPROVAL_GATE` toggled both ways.

### 7.2 Change Set A — Emergency Approval Gate (`_test_approval_gate.js`)
| ID | Scenario | Expected |
|---|---|---|
| A-test-1 | Client emergency created | Assignment `pending_approval`; **driver receives no `emergency_dispatch`** until approval; admins get approval alert; on approve → driver alerted |
| A-test-2 | Two admins approve same request | 2nd → `409 ALREADY_APPROVED`; `lead_admin_id`=1st; exactly one `request_tenant_approvals` row |
| A-test-3 | Approved tenant, driver times out, same-tenant unit free | Next same-tenant unit `notified` directly; **no** new approval row; **no** admin alert |
| A-test-4 | Same-tenant pool exhausted | Next-nearest other-tenant unit `pending_approval` + admin alert |
| A-test-5 | Admin no-response 60 s | Ambulance excluded; next nearest selected; new tenant ⇒ approval |
| A-test-6 | Non-lead admin mutates in-progress emergency | `403` |
| A-test-7 | Full happy path post-approval | confirm → en_route → on_scene → on_board → completed → ambulance `available` |

### 7.3 Change Set B — Tenant Payment Policy (`_test_billing_policy.js`)
| ID | Scenario | Expected |
|---|---|---|
| B-test-1 | Booking to `free` tenant | `201`; `payment_status='none'`; `fare_estimate_ugx=0`; no MoMo hold |
| B-test-2 | Booking to `paid` tenant (momo) | `201`; MoMo hold placed; `payment_status='hold'` (baseline behavior) |
| B-test-3 | Government tenant | Free without explicit config |
| B-test-4 | `GET /tenants/:id` | Returns `service_billing_policy` |
| B-test-5 | Update tenant policy paid→free | Subsequent bookings become free |

### 7.4 Change Set C — Optional Location (`_test_optional_location.js`)
| ID | Scenario | Expected |
|---|---|---|
| C-test-1 | Non-emergency, no `scene_lat/lng` | `201`; coords stored `NULL`; appears in coordination panel |
| C-test-2 | Non-emergency, fully empty body | `400` (soft guard) |
| C-test-3 | Emergency, no location | `400` (unchanged) |
| C-test-4 | Non-emergency with destination only | `201`; fare uses default/destination distance |

### 7.5 Change Set D — Improvements
| ID | Scenario | Expected |
|---|---|---|
| D-test-1 | Duplicate non-emergency with same `idempotencyKey` | Single request created |
| D-test-5 | Cancel while `pending_approval` | Unit released; `request_tenant_approvals` cleared; `approval_closed` broadcast |
| D-test-6 | Emergency payload with payment fields | Ignored/rejected; no payment row |

### 7.6 Failure-Mode & Reliability tests (`_test_reliability.js`) — maps to Part 6
| ID | Scenario | Expected |
|---|---|---|
| F-test-1 | Concurrent: two admins approve + driver accepts same request | Exactly one approval wins, one ambulance dispatched, no deadlock (F11) |
| F-test-2 | Force all units busy, emergency placed | Bounded retries (≤`MAX_RETRIES`), no notification storm, no counter stuck at 0 (F6) |
| F-test-3 ★ | `pending_approval` then admin never approves | Admin-ack job fires → lock released, ambulance excluded, next nearest selected; lock not held 2 h (F1) |
| F-test-4 ★ | Kill/lose the admin-ack job (simulate Redis drop), run reconciler sweep | Stuck `pending_approval` lock is reclaimed; ambulance returns to pool (F1/F2) |
| F-test-5 | Client cancels while `pending_approval` | `request_tenant_approvals` cleared, lock released, `approval_closed` broadcast (F5/D5) |
| F-test-6 ★ | Lead Admin disconnects mid-incident | Observer actions unblock / Lead reassigned; incident not frozen (F5) |
| F-test-7 | Approve path with Firebase/FCM unavailable | Approve returns promptly; no hang; trip proceeds (F9) |
| F-test-8 | All tenants exhaust approval timeouts | Lands in bounded `zeroUnitsFallback` → `failed` + SLA violation; no uncapped loop (F3) |
| F-test-9 | Non-emergency booking with NULL location through coordination + map render | No crash; "location not provided" shown (F13) |
| F-test-10 | Free tenant booking attempts client-sent momo payment field | Backend ignores it; no MoMo hold (F12) |

---

## Part 8 — Implementation Order (single, sequenced)

1. **Migrations** (one file `006_final_system_status.sql`): assignment `pending_approval` enum, `dispatch_requests.lead_admin_id`, `request_tenant_approvals` table, `tenants.service_billing_policy`, nullable non-emergency `scene_lat/lng`. All `IF NOT EXISTS`/additive.
2. **Constants/env:** `ADMIN_ACK_DELAY_EMERGENCY_MS=60000`, flag `EMERGENCY_APPROVAL_GATE`.
3. **Validators:** relax `nonEmergency` (payment + location optional); extend `tenantValidator` (policy).
4. **Services:** `dispatchEngine` (approval cache + gate), `requestService.acceptRequest` (approve-release + lead/observer), `requestService.createNonEmergencyRequest` (free-policy + optional location), `fareCalculator` (free policy), `tenantService` (policy field).
5. **Worker:** `escalationWorker` phase discriminator + tenant-first re-dispatch.
6. **Controllers/guards:** observer `403`; expose policy in tenant responses; `cancelRequest` approval cleanup.
7. **Reliability backstops (Part 6):** lock-reconciler sweep worker; `pending_approval` watchdog; short lock TTL during approval; ensure all BullMQ `.add()` set `removeOnComplete`+`removeOnFail`; Lead-Admin reassignment on disconnect.
8. **Frontend:** admin approval label + observer mode; client booking payment-by-policy + optional location; driver label.
9. **Tests (Part 7, incl. 7.6 reliability)** + full regression.

Each step is independently testable; flags keep the system shippable at every step.

---

## Part 9 — Files Touched (complete)

**Backend**
- `src/migrations/006_final_system_status.sql` *(new)*
- `src/config/constants.js`, `src/config/env.js`
- `src/validators/requestValidator.js`, `src/validators/tenantValidator.js`
- `src/services/dispatch/dispatchEngine.js`, `src/workers/escalationWorker.js`
- `src/services/request/requestService.js`, `src/controllers/requestController.js`
- `src/services/payment/fareCalculator.js`
- `src/services/tenant/tenantService.js`, `src/controllers/tenantController.js`
- `src/workers/reconcilerWorker.js` *(new — lock/approval reconciler sweep + `pending_approval` watchdog, Part 6)*
- `src/services/dispatch/collisionGuard.js` *(short TTL during `pending_approval`)*
- `backend/_test_approval_gate.js`, `_test_billing_policy.js`, `_test_optional_location.js`, `_test_reliability.js` *(new)*

**Mobile** — `screens/admin/RequestAlertScreen.tsx`, `screens/driver/RequestAlertScreen.tsx`, `screens/client/BookingScreen.tsx`, `App.tsx`, client tracking labels.

**Web** — `components/emergency/EmergencyAlertModal.tsx`, `pages/client/BookingPage.tsx`, `services/websocketService.ts`, tenant settings page (policy toggle).

**Net new endpoints:** 0 (approve reuses `PATCH /requests/:id/accept`; policy reuses tenant CRUD).
**Net new DB objects:** 1 table + 3 columns + 1 enum value + 2 column relaxations — all additive.

---

## Part 10 — Guarantees & Non-Goals

**Guarantees**
- No deadlocks or indefinite idle: every dispatch stage has a BullMQ timeout → escalation → fallback (zero-units handled), backed by the reliability invariants and reconciler sweep in **Part 6**.
- Tenant data isolation preserved (alerts/approvals scoped to owning tenant; super-admin god-mode via `X-Act-As-Tenant`).
- Backward compatible: all changes flag-gated or additive; legacy suites stay green.
- Life-safety first: emergencies are never gated by payment and always require precise location.

**Non-Goals (explicitly out of scope)**
- No new payment providers; MoMo flow unchanged for paid tenants.
- No redesign of the trip state machine, maps, or transport autodiscovery.
- No removal of the existing dual-confirmation client notifications (re-flavored, not removed).

---

*End of specification. This document is the authoritative basis for validation and testing of the AMBULINK final system.*
