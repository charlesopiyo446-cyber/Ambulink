# AMBULINK — Availability Logic Findings & Minimum-Floor Policy Proposal

**Author:** System audit
**Date:** 2026-06-20
**Status:** FINDINGS + PROPOSAL ONLY — no code changed yet (fixes to follow)
**Scope:** Ambulance choice logic · Driver availability logic · Tenant-admin availability logic
**Goal:** Identify how the system can reach a state of **zero available drivers/ambulances**
or **zero reachable admins**, and propose per-tenant **minimum-availability floors** that the
**tenant system admin owns** (with **super-admin** oversight) so the system *never* allows the
last driver to undeploy or the last admin to go Busy.

---

## 1. Executive summary

The three logics are well-built for the *happy path* and degrade *gracefully* when supply runs
out (escalation → bounded retry → hotline fallback). **But nothing prevents supply from running
out in the first place.** There is currently **no floor** anywhere:

| Logic | Can it reach zero? | Why |
|---|---|---|
| **Ambulances/drivers available** | **YES** | A driver can self-undeploy at any time with no check; the *last* deployed unit in a tenant can go offline. Units also silently drain via maintenance, high/critical incidents, and being on-trip. |
| **Tenant admins reachable** | **YES** | Every admin can toggle "Busy" independently; if *all* admins of a tenant are Busy/offline, the approval alert reaches **nobody** and (with the approval gate ON, the default) an available ambulance can never be released. |

The concern in the request is **confirmed and real.** Section 4 proposes a minimal, policy-driven
fix; Section 5 gives the full use-case set for tenant-sysadmin and super-admin.

---

## 2. Current logic — as built today

### 2.1 Ambulance choice logic (the dispatch eligibility & ranking engine)

**Where:** `backend/src/services/dispatch/dispatchEngine.js` → `getActiveAmbulances()` (lines ~147–204)
and `rankCandidates()` (206–238); escalation re-selection in `backend/src/workers/escalationWorker.js` (78–141).

An ambulance is **eligible** for emergency dispatch only if **ALL** hold (SQL at `dispatchEngine.js:157–173`):

1. It has an **active deployment** (`deployments.status='active'`) — i.e. a driver is on shift on it.
2. `ambulances.status = 'available'` — a unit that is `en_route` / `transporting` (on a trip) is **excluded** until the driver completes.
3. `ambulances.is_active = 1`.
4. Fuel level `>= 20%` (or NULL).
5. Insurance not expired (or NULL).
6. **No OPEN high/critical incident** reported against it (`incident_reports`).
7. Not currently **Redis-locked** to another request (`collisionGuard.isAmbulanceLocked`).
8. **GPS is fresh** — state-dependent staleness (`GPS_STALENESS_BY_STATE`, default 120 s).

**Ranking:** Haversine pre-filter → Google Distance Matrix road duration → nearest by road time.

**Cross-tenant by design (important):** `getActiveAmbulances()` has **no tenant filter** — it
queries **every tenant's** eligible units. So a client of Tenant A can be served by Tenant B's
ambulance (subject to Tenant B's admin approving release under the gate). This is a *mitigation*
for a single tenant running dry, but it is **not a guarantee** — it only helps if another tenant
has an eligible unit *near enough* and that tenant's admin approves.

**When nothing is eligible anywhere:** `zeroUnitsFallback` → request `pending_no_units` →
bounded 60 s retries (max 15) → `failed` + SLA violation + client hotline SMS. **Graceful, but
this is failure-handling, not prevention.**

### 2.2 Driver availability logic (deploy / undeploy)

**Where:** `backend/src/services/deployment/deploymentService.js` (`deploy` 16–125, `undeploy` 131–194);
`backend/src/controllers/deploymentController.js` (`undeployDriver` 62–91);
`backend/src/routes/deploymentRoutes.js` (line 26).

- A parked ambulance is **invisible** to dispatch until a driver **deploys** to it (`deploy/self`
  for drivers, `deploy/managed` for fleet managers/admins). Deploy sets `ambulances.status='available'`
  and starts GPS — *this is what "available" means in this system.*
- **Undeploy** ends the shift: ambulance → `offline`, `current_driver_id = NULL`, GPS cleared.
- **Who can undeploy:** `driver` (self), `fleet_manager`, `hospital_admin`, `hospital_sysadmin`, `super_admin`.

**GAP — no minimum-availability check on undeploy.**
`undeploy()` checks only that an active deployment exists (`deploymentService.js:131–136`). There is
**no check** of how many available units remain in the tenant. A driver can self-undeploy even when
they are the **last available ambulance** in the tenant → tenant availability drops to **zero**.

**Secondary drains (also unfloored):** units leave the available pool via `maintenance` status, an
open high/critical incident, being on an active trip, or stale GPS. Several of these can stack and
empty a small fleet without anyone "undeploying."

### 2.3 Tenant-admin availability logic (the "Busy" toggle)

**Where:** `backend/src/controllers/userController.js` (`setAvailability` 257–276, `getAvailability` 247–253);
consumed in `backend/src/services/dispatch/dispatchEngine.js` → `notifyTenantAdmins()` (396–436, skip at line 411).

- An admin marks themselves **Busy** via `PATCH /users/me/availability {available:false}`, which sets a
  Redis flag `ambulink:admin:busy:<userId>` (TTL 12 h auto-clear).
- During an emergency under the **approval gate** (default **ON**, `env.js:57`), the release-approval
  alert is fanned out to the owning tenant's admins **individually**, and **Busy admins are skipped**
  (`dispatchEngine.js:411 → continue`). The intent: a busy admin's colleagues cover for them.

**GAP — no floor on how many admins may be Busy at once.**
Each admin toggles independently. If **all** admins of the tenant are Busy (or simply offline), the
fan-out loop pushes to **no one**. Consequences under the approval gate:

- The reserved ambulance sits in `pending_approval`; the 60 s admin-ack timer fires; the engine
  re-searches. If that tenant owned the only/nearest eligible unit, the incident cycles through
  escalation until the cap (now 8) → `MANUAL_DISPATCH`/`failed`.
- **Net effect:** a physically available ambulance is never released because there was nobody to
  authorise it. This is exactly the "no admin to authorise ambulance release" state described.

(With the gate **OFF**, driver and admins are notified together, so this specific stall is softer —
but the gate is ON by default, which is the configuration that matters.)

---

## 3. The failure states (confirmed reachable)

| # | Failure state | How it is reached today | Current consequence |
|---|---|---|---|
| **F-1** | **Zero available ambulances in a tenant** | Last deployed driver self-undeploys; or remaining units all hit maintenance / open incident / on-trip / stale GPS | Relies entirely on cross-tenant coverage; if none nearby → `pending_no_units` → `failed` + hotline |
| **F-2** | **Zero reachable admins in a tenant** | All admins toggle Busy (or are offline) under approval gate | Reserved unit can't be released → escalation churn → `MANUAL_DISPATCH`/`failed` |
| **F-3** | **Both at once** | Combination of F-1 and F-2 | Tenant is fully dark for emergencies |
| **F-4** | **Silent slide** | No alerting as a tenant approaches zero; sysadmin finds out only when an emergency fails | No early warning today |

**Root cause:** availability is managed **per-individual** (one driver, one admin) with **no
tenant-level floor** and **no policy** describing the minimum the tenant must keep online.

---

## 4. Proposed model — per-tenant minimum-availability floors (to implement later)

Design principles drawn from the request:
- The **tenant system admin** owns their tenant's floors (it is their operational responsibility).
- The **super admin** sets **system-wide defaults** and may **override** any tenant.
- Below the floor, the system **refuses** the action that would breach it (driver undeploy, admin Busy).
- Floors are **policy data on the tenant**, not hard-coded constants.

### 4.1 Data model (additive — proposed migration `007_availability_floors.sql`)

Add to `tenants` (currently has no availability fields — `migrations/001_create_tenants.sql`):

| Column | Type | Default | Meaning |
|---|---|---|---|
| `min_available_ambulances` | `INT UNSIGNED` | `1` | Minimum eligible (deployed+available) units the tenant must keep online |
| `min_available_admins` | `INT UNSIGNED` | `1` | Minimum reachable (not-Busy, active) admins the tenant must keep |
| `availability_policy_enabled` | `TINYINT(1)` | `1` | Master switch so a tenant/SA can disable enforcement |
| `availability_warn_threshold` | `INT UNSIGNED` | `2` | Warn the sysadmin when availability falls to this level |

A `system_settings` row (or env defaults) holds the **super-admin global defaults** applied to new
tenants and used when a tenant leaves a floor unset.

> Note: "available ambulances" is counted using the **same eligibility query** as dispatch
> (Section 2.1) scoped to the tenant, so the floor reflects *truly dispatchable* units, not just
> rows in a table.

### 4.2 Enforcement points (where the floor is checked)

1. **Driver self-undeploy** (`deploymentController.undeployDriver`, role `driver`):
   before undeploy, count the tenant's remaining eligible units **excluding this one**. If
   `remaining < min_available_ambulances` → **block** with a clear message ("You are the last
   available ambulance — contact your administrator to be released."). *Exception:* a driver on an
   **active trip** is handled by trip rules, not the floor.
2. **Manager/admin undeploy** (roles `fleet_manager`/`hospital_admin`): same check, but allow an
   explicit **override flag** (`force:true`) that is **audit-logged** and (optionally) requires
   `hospital_sysadmin`+. This lets staff handle genuine cases (vehicle truly broken) while making
   the breach deliberate and traceable.
3. **Admin Busy toggle** (`userController.setAvailability`, `available:false`):
   before setting Busy, count the tenant's remaining **reachable** admins excluding this one. If
   `remaining < min_available_admins` → **block** ("You are the last reachable admin — another admin
   must be available before you can go Busy.").
4. **Super-admin override:** super admin can always act and can toggle a tenant's
   `availability_policy_enabled` or floors.

### 4.3 Proactive safeguards (recommended, low-cost)

- **Warning alerts:** when eligible units or reachable admins reach `availability_warn_threshold`,
  push an alert to the tenant sysadmin/fleet manager (reuse `notifyTenantAdmins` + FCM).
- **Busy auto-expiry already exists** (12 h TTL) — keep it; consider shortening per policy.
- **Compliance view:** a read endpoint returning each tenant's `{availableUnits, minUnits,
  availableAdmins, minAdmins, compliant}` for dashboards.

### 4.4 Important nuance to decide before coding

Because dispatch is **cross-tenant**, a strict per-tenant floor is conservative: a tenant could be
below its own floor yet still be covered by neighbours. Recommended stance: keep the floor
**per-tenant** (simpler, matches "tenant responsibility"), and treat cross-tenant coverage as a
bonus, not a reason to allow a tenant to go dark. The super-admin global view handles the
system-wide picture.

---

## 5. Use cases to implement

Following the project's existing UC numbering (`UC-HS*` = Hospital System Admin, `UC-SA*` =
Super Admin, `UC-D*` = Driver, `UC-HA*` = Hospital Admin, `UC-FM*` = Fleet Manager).

### 5.1 Tenant System Admin (owns the tenant's policy)

| ID | Use case | Description / acceptance |
|---|---|---|
| **UC-HS-AV1** | **Set minimum available ambulances** | Configure `min_available_ambulances` for the tenant. Saved value is enforced at every driver/manager undeploy. Validation: `0 ≤ value ≤ tenant fleet size`. Audit-logged. |
| **UC-HS-AV2** | **Set minimum available admins** | Configure `min_available_admins`. Enforced at every Busy toggle. Validation: `0 ≤ value ≤ active admin count`. Audit-logged. |
| **UC-HS-AV3** | **Enable/disable availability policy** | Toggle `availability_policy_enabled` for the tenant (e.g. temporary maintenance window). Audit-logged; disabling raises a warning banner. |
| **UC-HS-AV4** | **Set warning threshold** | Configure `availability_warn_threshold` to receive early alerts before hitting the floor. |
| **UC-HS-AV5** | **View tenant availability status** | See live `{deployed/available units vs floor, reachable admins vs floor, compliant?}` and the list of who is deployed / who is Busy. |
| **UC-HS-AV6** | **Authorise an override (release last unit/admin)** | Approve a deliberate breach (e.g. the last ambulance must go to the workshop) — produces an audit record and an alert; required before a manager `force` undeploy succeeds. |

### 5.2 Super Admin (system-wide oversight & override)

| ID | Use case | Description / acceptance |
|---|---|---|
| **UC-SA-AV1** | **Set global default floors** | Define system-wide default `min_available_ambulances` / `min_available_admins` applied to new tenants and to any tenant that has not set its own. |
| **UC-SA-AV2** | **Override a specific tenant's floors** | View and edit any tenant's floors and `availability_policy_enabled`. Audit-logged with actor = super admin. |
| **UC-SA-AV3** | **System-wide availability dashboard** | See per-tenant compliance across all tenants (available units/admins vs floors), highlighting non-compliant or near-threshold tenants. |
| **UC-SA-AV4** | **Emergency override** | Force an undeploy / Busy action that the floor would block, with mandatory reason + audit (for genuine emergencies). |
| **UC-SA-AV5** | **Receive critical availability alerts** | Be notified when any tenant reaches zero available units or zero reachable admins despite the policy (e.g. via incidents/maintenance drain that the floor can't prevent). |

### 5.3 Driver / Admin / Fleet Manager (the enforced actors)

| ID | Use case | Description / acceptance |
|---|---|---|
| **UC-D-AV1** | **Undeploy blocked below floor** | When a driver tries to undeploy and they are the last unit keeping the tenant at/above floor, the request is **rejected** with a clear, actionable message (contact admin). No state change. |
| **UC-HA-AV1** | **Busy blocked below floor** | When an admin tries to go Busy and they are the last reachable admin at/above floor, the toggle is **rejected** with guidance. They remain Available. |
| **UC-FM-AV1** | **Force-undeploy with override** | A fleet manager/admin may undeploy below floor only with an explicit, audit-logged `force` (subject to UC-HS-AV6 / UC-SA-AV4), so genuine cases are possible but never silent. |
| **UC-SYS-AV1** | **Approaching-floor warning** | When availability reaches `availability_warn_threshold`, the system proactively alerts the tenant sysadmin/fleet manager so they can deploy more before a breach. |

---

## 6. Files that will change when we implement (preview, not yet done)

- **DB:** new `backend/src/migrations/007_availability_floors.sql` (+ `tenants` columns / `system_settings`).
- **Eligibility counting helper:** small reusable "count eligible units for tenant" / "count reachable admins for tenant" (factor out of `dispatchEngine.getActiveAmbulances`).
- **Enforcement:** `deploymentService.undeploy` / `deploymentController.undeployDriver` (units floor);
  `userController.setAvailability` (admins floor).
- **Policy CRUD:** `tenantController` / `tenantService` (+ routes) for UC-HS-AV* and UC-SA-AV*.
- **Mobile:** driver undeploy + admin Busy screens surface the block reason; sysadmin settings screen for floors.
- **Web:** tenant settings page (floors) + super-admin tenant editor + compliance dashboard.
- **Tests:** floor-enforcement unit/integration tests (block at floor, allow above, super-admin override, warning alert).

---

## 7. Recommendation

Proceed in this order when we move to fixing:
1. Migration + tenant policy fields + global defaults.
2. Two reusable count helpers (units / admins) using the real eligibility rules.
3. Enforcement at the two action points (undeploy, Busy) — the core safety property.
4. Policy CRUD + RBAC (tenant sysadmin owns; super admin overrides).
5. Warning alerts + compliance views.
6. Mobile/web UI to set policy and to display the block reason.
7. Tests.

This keeps the change **minimal and policy-driven**: the dispatch and approval engines are left
intact; we simply refuse the two actions that can drive a tenant to zero, according to limits the
tenant sysadmin controls and the super admin can override.
