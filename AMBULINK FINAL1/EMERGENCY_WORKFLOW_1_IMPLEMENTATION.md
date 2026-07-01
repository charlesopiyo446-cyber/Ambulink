# Emergency Workflow (1) — Implementation Specification

**Source spec:** `emergency workflow (1).md`
**Goal:** Implement the revised end-to-end emergency dispatch workflow into AMBULINK with **minimal change**, reusing the existing dispatch engine, escalation queue, assignment table, and alert UIs.
**Date:** 2026-06-18

---

## 1. Executive Summary

The workflow in `emergency workflow (1).md` differs from the **currently implemented** flow in one fundamental way:

> **It inserts a mandatory Tenant-Admin "APPROVE AMBULANCE RELEASE" gate BETWEEN ambulance selection and driver dispatch.** The driver is only notified **after** an admin approves. Approval is then cached for the whole tenant for that incident, so driver-level retries inside the same tenant need no re-approval; only crossing to a new tenant re-triggers approval.

Everything else in the workflow (global nearest search, live maps, driver trip-state progression, client tracking, completion + rating, ambulance release) is **already implemented** and needs only light wiring/labeling changes.

### Current vs. Required (the core gap)

| Aspect | Current system | Workflow (1) requires |
|---|---|---|
| After ambulance selected | Driver **and** admins notified **simultaneously**; either can accept (`dispatchEngine.sendNotification`) | Admins notified **first** (approval gate). Driver notified **only after** approval |
| Admin role | Admin accept is **optional** (`acceptRequest` = Step 1 of dual-confirm) | Admin approval is **mandatory** before any driver dispatch |
| Approval scope | Per-assignment (`cross_tenant_approved` defaults to `1` = always pre-approved) | Per-**tenant-per-incident**: one approval covers all that tenant's ambulances for this request |
| Admin identity | No lead/observer distinction | First approver = **Lead Admin**; others become **Observers** (read-only) |
| Driver timeout (same tenant) | Escalation re-dispatches to next nearest **across all tenants** | Next driver in **same tenant first**, **no new approval** |
| Driver timeout (tenant exhausted) | Same as above | Move to next tenant → **new approval required** |
| Admin no-response 60s | (No admin gate exists, so N/A) | Auto-exclude ambulance, select next nearest; new tenant → new approval |

### What already works (no change or label-only)

- **Phase 1** Client emergency request + "Searching…" tracking screen — implemented (`createEmergencyRequest`, mobile `RequestTrackingScreen`, human icon `ClientMarker`).
- **Phase 2** Global nearest search across **all** tenants — implemented (`dispatchEngine.getActiveAmbulances` + `rankCandidates`; eligibility = active deployment, available, GPS-fresh, driver logged in, no open high/critical incident).
- **Phases 7–14** Driver trip progression (en_route → on_scene → on_board/transporting → completed), client live tracking, road distance/ETA, completion screen + rating, ambulance release — implemented (`updateDriverStatus`, `submitFeedback`, ambulance returns to `available` on completion).
- Live maps with car/human markers + WebSocket fan-out (`ambulance_moved`, `client_moved`) — implemented.

---

## 2. Design Principles for Minimal Change

1. **Reuse `dispatch_assignments` as the state machine.** Add ONE new status, `pending_approval`, that sits *before* `notified`. The whole rest of the pipeline (locks, escalation jobs, accept handlers) stays intact.
2. **Reuse the BullMQ escalation queue** for the admin approval timeout — do not build a second timer system. The 30s/60s admin-ack constants already exist (`ADMIN_ACK_DELAY_EMERGENCY_MS`) and are currently unused — this is the intended hook.
3. **Reuse the existing alert transport.** `notifyTenantAdmins()` (WS `emergency_admin_alert` + FCM) already fans out to a tenant's admins. We re-point it to fire at the *approval* stage and add an approval action to the existing alert screens.
4. **Reuse `acceptRequest` endpoint semantics.** The admin "APPROVE AMBULANCE RELEASE" action maps onto the existing `PATCH /requests/:id/accept`; we change what it does internally (release-to-driver instead of full dual-confirm accept) rather than adding a new endpoint where avoidable.
5. **Gate behind a feature flag** `EMERGENCY_APPROVAL_GATE` (env, default `true`) so the change is reversible and testable against the existing test suite.

---

## 3. Data Model Changes

All additive. New migration `src/migrations/006_emergency_approval_gate.sql`.

```sql
-- 1. New assignment status: 'pending_approval' precedes 'notified'.
ALTER TABLE dispatch_assignments
  MODIFY COLUMN status ENUM(
    'pending_approval',   -- NEW: awaiting tenant-admin release approval
    'notified',           -- driver has been alerted (post-approval)
    'accepted','declined','en_route','on_scene','transporting',
    'completed','failed','escalated','superseded','cancelled'
  ) NOT NULL DEFAULT 'pending_approval';

-- 2. Lead Admin on the request (first approver) — drives lead/observer UI.
ALTER TABLE dispatch_requests
  ADD COLUMN IF NOT EXISTS lead_admin_id BIGINT UNSIGNED DEFAULT NULL
    COMMENT 'First admin to approve release = Lead Admin' AFTER preferred_tenant_id,
  ADD CONSTRAINT IF NOT EXISTS fk_dr_lead_admin
    FOREIGN KEY (lead_admin_id) REFERENCES users(id) ON DELETE SET NULL;

-- 3. Per-(request,tenant) approval cache — "approval covers the whole tenant".
CREATE TABLE IF NOT EXISTS request_tenant_approvals (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  request_id BIGINT UNSIGNED NOT NULL,
  tenant_id  BIGINT UNSIGNED NOT NULL,
  approved_by BIGINT UNSIGNED NOT NULL,
  approved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_request_tenant (request_id, tenant_id),
  FOREIGN KEY (request_id) REFERENCES dispatch_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id)  REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

> The existing `is_cross_tenant` / `cross_tenant_approved` columns (migration `src/migrations/002`) stay; the new `request_tenant_approvals` table is the authoritative per-incident approval cache that `cross_tenant_approved=1` previously short-circuited.

---

## 4. Backend Changes (by phase)

### 4.1 Phase 2→3 — Select, then request approval (NOT dispatch to driver)

**File:** `src/services/dispatch/dispatchEngine.js` — `dispatch()` and `createAssignment()`.

Current `dispatch()` creates each assignment as `'notified'` and calls `sendNotification()` (which alerts the driver). Change to a two-step gated flow:

1. After ranking, take the **single nearest** eligible candidate (workflow selects "Nearest ambulance globally", one at a time — keep the existing multi-slot loop only for the `ambulances_needed > 1` non-emergency-pool case; for emergencies, dispatch one unit at a time as the workflow describes).
2. Identify the candidate's tenant. **Check `request_tenant_approvals`:**
   - **If this tenant is already approved for this request** → create assignment directly as `'notified'` and call `sendNotification()` (driver popup). *(This is the Phase 6-B1 path and the "tenant approval optimization".)*
   - **If NOT approved** → create assignment as `'pending_approval'`, call **`requestTenantApproval()`** (new), and schedule an **admin-ack escalation** with `ADMIN_ACK_DELAY_EMERGENCY_MS` (60s per workflow; constant currently 30s — set to 60000 to match the spec's "Siren ON (60 seconds)").
3. The per-ambulance Redis lock (`collisionGuard.lockAmbulance`) is still taken at selection so the unit cannot be double-selected while awaiting approval.

**New function `requestTenantApproval(tenantId, request, candidate, assignmentId)`** — thin wrapper that calls the existing `notifyTenantAdmins(tenantId, payload)` but with an approval-flavored payload:

```js
// payload additions
{ action: 'approval_request', requiresApproval: true, assignmentId, ambulancePlate, driverName, tenantName }
```

`notifyTenantAdmins` already does WS `emergency_admin_alert` + FCM fan-out skipping Busy admins — reuse as-is.

> **Do NOT call `sendNotification()` (driver alert) until approval.** This single reordering is the heart of the change.

### 4.2 Phase 3 — Admin approval = "APPROVE AMBULANCE RELEASE"

**Files:** `src/controllers/requestController.js` (`acceptRequest`), `src/services/request/requestService.js` (`acceptRequest`).

Repurpose admin accept to mean **"approve release"**. Inside a transaction locking the request row:

1. **First-approval-wins:** `INSERT IGNORE INTO request_tenant_approvals (request_id, tenant_id, approved_by)`. If `affectedRows === 0`, another admin already approved → return `409 ALREADY_APPROVED` with message **"Incident already approved by another admin."** (workflow Phase 3 + Key Rule 1).
2. **Set Lead Admin:** `UPDATE dispatch_requests SET lead_admin_id = ? WHERE id = ? AND lead_admin_id IS NULL` (only first sticks).
3. **Release to driver:** promote the tenant's `pending_approval` assignment(s) for this request to `'notified'`, then call `dispatchEngine.sendNotification()` → driver popup (Phase 5). Reschedule the assignment's escalation as a **driver-acceptance** timer (`ESCALATION_DELAY_EMERGENCY_MS`, 60s).
4. **Cancel sibling admin alerts:** WS broadcast `approval_closed { requestId, tenantId, leadAdminId }` so other admins' popups auto-dismiss and switch to Observer view.

> Keep the old dual-confirmation client notification (UC-C18 Step 1 "hospital admin confirmed") — it now means "ambulance released". The driver-accept Step 2 (UC-C19) is unchanged.

### 4.3 Phase 4 — Lead Admin vs Observers

- `lead_admin_id` set above identifies the Lead. Every other admin in the tenant becomes an Observer.
- **Read-only enforcement (backend):** in `acceptRequest`/`declineRequest`/`forceDispatch`/`cancelRequest`, reject with `403` if `req.user.id !== lead_admin_id` once a Lead exists for an in-progress emergency. (Observers "CANNOT re-approve / change ambulance / cancel dispatch" — workflow Phase 4.)
- WS event `lead_admin_assigned { requestId, leadAdminId }` lets each client render Lead vs Observer chrome.

### 4.4 Phase 6 — Driver timeout escalation (tenant-first)

**File:** `src/workers/escalationWorker.js`.

Current worker re-dispatches to the next nearest across all tenants. Adjust candidate selection ordering:

1. On driver no-response (assignment was `'notified'` → flip to `'escalated'`, release lock — unchanged).
2. **B1 (same tenant first):** query next eligible candidates **filtered to `a.tenant_id = <assignment.tenant_id>`** first. If any exist → `dispatchToSpecificAmbulances` and create the new assignment **directly as `'notified'`** (tenant already in `request_tenant_approvals` → **no admin popup**). This already "just works" if `dispatchToSpecificAmbulances` checks the approval cache (add that check — see 4.5).
3. **B2 (tenant exhausted):** if no same-tenant candidate, pick next nearest from **another tenant** → create as `'pending_approval'` and `requestTenantApproval()` (new approval cycle).
4. Admin-ack timeout (assignment still `'pending_approval'` when its job fires) → exclude that ambulance, release lock, re-run selection for the next nearest (workflow Phase 3 "no admin responds within 60s").

> The escalation job payload should carry a `phase: 'admin_ack' | 'driver_ack'` discriminator so one worker handles both timers.

### 4.5 Make `dispatchToSpecificAmbulances` approval-aware

**File:** `src/services/dispatch/dispatchEngine.js`.

Before inserting each assignment, look up `request_tenant_approvals` for `(requestId, ambulance.tenant_id)`:
- approved → status `'notified'` + `sendNotification()` (driver).
- not approved → status `'pending_approval'` + `requestTenantApproval()` (admin).

This single helper change makes both the escalation worker (4.4) and force-dispatch honor the gate automatically.

### 4.6 Constants

**File:** `src/config/constants.js`
- Set `ADMIN_ACK_DELAY_EMERGENCY_MS: 60000` (spec says 60s siren).
- Add `EMERGENCY_APPROVAL_GATE` read from env in `src/config/env.js` (default `true`).

---

## 5. Frontend Changes

### 5.1 Admin — Approval popup (Phase 3) + Lead/Observer (Phase 4)

**Mobile:** `mobile/src/screens/admin/RequestAlertScreen.tsx` (already a full-screen siren alert with map).
- Relabel primary button to **"APPROVE AMBULANCE RELEASE"**; on press call existing `PATCH /requests/:id/accept`.
- Handle WS `approval_closed` → if not the approver, dismiss + toast **"Incident already approved by another admin."** and route to read-only incident dashboard (reuse existing tracking/map view).
- 60s siren window already matches; ensure siren stops on `approval_closed`.

**Web:** `web/src/components/emergency/EmergencyAlertModal.tsx`
- Same relabel + `approval_closed` handling (web already has Accept/Decline + live map + siren — sessions logged). Observers see live dashboard, buttons hidden.

### 5.2 Driver — Confirm popup fires AFTER approval (Phase 5)

**Mobile:** `mobile/src/screens/driver/RequestAlertScreen.tsx` + `mobile/src/App.tsx` (auto-navigation on `emergency_dispatch`).
- **No structural change** — the driver alert already triggers on the `emergency_dispatch` WS event + FCM `dispatch_request`. Because the backend now only emits `emergency_dispatch` *after* approval, the driver simply starts receiving it post-approval. Button stays **"CONFIRM GOING TO SCENE"** (current label "Accept").

### 5.3 Client — unchanged

"Searching for nearest ambulance…" → "Ambulance approved" → "En route" → "Arriving soon" → "Arrived" → "Transporting" → "Completed" already flows from request/assignment status. Verify the **"Ambulance approved"** status label maps to the new approval event (add a client WS/FCM `ambulance_approved` emit in 4.2 if not already surfaced — minor).

---

## 6. WebSocket / Notification Events (added)

| Event | Direction | Trigger | Payload |
|---|---|---|---|
| `emergency_admin_alert` (existing, re-flavored) | server → tenant admins | Phase 3 approval request | `+ requiresApproval, action:'approval_request', assignmentId` |
| `approval_closed` (new) | server → tenant admins | An admin approved | `{ requestId, tenantId, leadAdminId }` |
| `lead_admin_assigned` (new) | server → tenant admins | First approval | `{ requestId, leadAdminId }` |
| `emergency_dispatch` (existing) | server → driver | **now post-approval** | unchanged |
| `ambulance_approved` (new, optional) | server → client | Phase 3 done | `{ requestId, tenantName, plate }` |

---

## 7. Step-by-Step Implementation Order

1. **Migration** `006_emergency_approval_gate.sql` (Section 3); run via `backend/migrations/run.js`.
2. **Constants/env** — `ADMIN_ACK_DELAY_EMERGENCY_MS=60000`, `EMERGENCY_APPROVAL_GATE` flag.
3. **`dispatchEngine.js`** — approval-cache check in `createAssignment` path + new `requestTenantApproval()`; gate `sendNotification` behind approval; make `dispatchToSpecificAmbulances` approval-aware (Sections 4.1, 4.5).
4. **`requestService.acceptRequest` / `requestController.acceptRequest`** — turn into "approve release": first-wins insert, set `lead_admin_id`, promote to `notified` + driver `sendNotification`, broadcast `approval_closed`/`lead_admin_assigned` (Section 4.2).
5. **Observer guards** — 403 for non-lead admin mutations (Section 4.3).
6. **`escalationWorker.js`** — `phase` discriminator; tenant-first re-dispatch; admin-ack timeout path (Section 4.4).
7. **Mobile + Web alert screens** — relabel, `approval_closed`/observer handling (Section 5).
8. **Tests** (Section 8).

Each step is independently testable; keep the `EMERGENCY_APPROVAL_GATE` flag `false` to fall back to current behavior until step 7 is wired.

---

## 8. Test Plan

Add `backend/_test_approval_gate.js` (follow existing `_test_*` style):

1. **Approval gate** — client emergency → assignment created as `pending_approval`, **driver receives NO `emergency_dispatch`** until an admin approves.
2. **First-approval-wins** — two admins approve same request; 2nd gets `409 ALREADY_APPROVED`; `lead_admin_id` = 1st; one `request_tenant_approvals` row.
3. **Tenant optimization** — after approval, driver declines/times-out → next same-tenant ambulance goes straight to `notified` (no new approval row, no admin alert).
4. **Cross-tenant re-approval** — same-tenant pool exhausted → next-nearest other-tenant assignment is `pending_approval` + admin alert fired.
5. **Admin no-response** — no approval within 60s → ambulance excluded, next nearest selected (new approval if new tenant).
6. **Observer lockout** — non-lead admin `accept/decline/cancel/force-dispatch` → `403`.
7. **Driver flow intact** — post-approval: confirm → en_route → on_scene → on_board → completed → ambulance back to `available`.

Regression: run full existing suites (`_test_*`, `coverage_test.js`, integration) with `EMERGENCY_APPROVAL_GATE=false` (must stay green) and a targeted subset with it `true`.

---

## 9. Risk & Rollback

- **Risk:** The current "driver can accept without admin" dual-confirmation path (sessions 11/47c) is intentionally removed for emergencies by this gate. The `driverAccept` admin-then-driver reconciliation (session 47c) still applies for the post-approval Step-2 confirmation — keep it.
- **Rollback:** `EMERGENCY_APPROVAL_GATE=false` restores the simultaneous-notify behavior; migration is additive (new column/table/enum value are inert when the flag is off).
- **Non-emergency:** unaffected — `dispatch()` already early-returns for `request_type !== 'emergency'` (manual assignment).

---

## 10. Traceability — Workflow Phase → Change

| Workflow phase | Status | Where |
|---|---|---|
| 1 Client request + searching screen | ✅ exists | `createEmergencyRequest`, mobile `RequestTrackingScreen` |
| 2 Global nearest selection | ✅ exists | `getActiveAmbulances`, `rankCandidates` |
| 3 Tenant admin approval popup + 60s siren + first-wins | 🔨 **new gate** | 4.1, 4.2, 5.1 |
| 4 Lead Admin / Observers | 🔨 **new** | 3 (`lead_admin_id`), 4.3, 5.1 |
| 5 Driver dispatch popup (post-approval) | 🔧 reorder | 4.2 → 5.2 |
| 6 Driver timeout: same-tenant no re-approval / cross-tenant re-approval | 🔨 **new logic** | 4.4, 4.5 |
| 7 Driver live navigation | ✅ exists | `updateDriverStatus` (`en_route`), `NavigationScreen` |
| 8 Client live tracking | ✅ exists | `RequestTrackingScreen` + WS |
| 9 Arrival at scene | ✅ exists | `updateDriverStatus` (`on_scene`) |
| 10 Patient pickup | ✅ exists | `updateDriverStatus` (`on_board`→`transporting`) |
| 11 Hospital route | ✅ exists | transporting + directions proxy |
| 12 Hospital delivery | ✅ exists | `updateDriverStatus` (`completed`) |
| 13 Completion + rating | ✅ exists | completion screen + `submitFeedback` |
| 14 Ambulance release | ✅ exists | ambulance → `available` on completion |
| No-deadlock guarantees | 🔧 reinforced | every stage already has a BullMQ timeout; admin-ack adds the one missing timer |

---

## 11. Files Touched (summary)

**Backend (6):**
- `src/migrations/006_emergency_approval_gate.sql` *(new)*
- `src/config/constants.js`, `src/config/env.js`
- `src/services/dispatch/dispatchEngine.js`
- `src/services/request/requestService.js`, `src/controllers/requestController.js`
- `src/workers/escalationWorker.js`
- `backend/_test_approval_gate.js` *(new)*

**Mobile (2):** `src/screens/admin/RequestAlertScreen.tsx`, `src/screens/driver/RequestAlertScreen.tsx` (+ minor `App.tsx`, client tracking label).

**Web (1):** `src/components/emergency/EmergencyAlertModal.tsx` (+ `services/websocketService.ts` for new events).

> Net new endpoints: **none required** (admin approve reuses `PATCH /requests/:id/accept`). Net new DB objects: 1 column + 1 table + 1 enum value. This keeps the change surface minimal while delivering the full workflow.
