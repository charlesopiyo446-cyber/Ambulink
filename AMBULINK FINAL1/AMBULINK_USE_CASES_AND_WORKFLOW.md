# AMBULINK — Complete System Use Cases, Workflows, Data Fields & Access Control

**Version 2.3 — Revised June 2026**
IoT-Based Ambulance Dispatch System for Northern Uganda
Group 15 — Gulu University Capstone Project
Supervisor: Mr. Patrick Okot
Team: Opiyo Charles Watmon | Bonga Ricky Erick | Samuel (23/U/3568/GIM)

> **Revision note (v2.2):** This update adds comprehensive real-time mapping logic, GPS frequency specification, tenant-scoped fleet visibility, dual-confirmation client notifications, distance display on all dispatch screens, and fleet manager deployment workflows.
>
> **Revision note (v2.3) — reconciled with implementation:** Adds the two first-class staff roles **Dispatcher** and **Report Analyst**; the **emergency approval-release gate** (admin APPROVES release → Lead Admin / Observers → driver confirms) with the corrected **60-second** per-driver / per-admin emergency escalation window (replacing the legacy 3-minute timer for emergencies; 3 minutes still applies to non-emergency); **cross-tenant re-approval** on escalation; **minimum-availability floors** (per-tenant min ambulances/admins, owned by the Tenant System Admin); **admin Busy/Available** reachability toggle; **super-admin tenant context** switching; the **client GPS session** endpoints; the **post-pickup cancellation rule**; and the corrected **150 m** GPS-accuracy gate.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Actors (Roles)](#2-actors-roles)
3. [Actors, Their Role & Use Cases](#3-actors-their-role--use-cases)
4. [System Workflows](#4-system-workflows)
5. [Data and Fields Required](#5-data-and-fields-required)
6. [Access Control Matrix](#6-access-control-matrix)
7. [Background System Workers](#7-background-system-workers)
8. [System Security Mechanisms](#8-system-security-mechanisms)
9. [Mobile App Screen Map](#9-mobile-app-screen-map)
10. [Key System States and Transitions](#10-key-system-states-and-transitions)

---

## 1. System Overview

AMBULINK is a multi-tenant emergency ambulance dispatch platform for Northern Uganda. It connects clients needing ambulances, drivers operating ambulances, hospital administrators managing dispatch, fleet managers overseeing vehicles, and a super administrator controlling the entire platform.

### 1.1 Technology Stack

| Layer | Technology |
|---|---|
| Mobile App | React Native CLI (iOS / Android) |
| Backend API | Node.js + Express |
| Database | MySQL (ambulink schema) |
| Real-time Comms | Firebase Realtime Database + WebSockets |
| Caching & Location Store | Redis (GPS positions, deployment locks, session tokens) |
| Background Jobs | BullMQ queue workers |
| Push Notifications | Firebase Cloud Messaging (FCM) + SMS (Africa's Talking) |
| Payments | MTN Mobile Money (MoMo) |
| **Mapping & Routing** | **Google Maps SDK (React Native) — embedded live maps on all dispatch and navigation screens** |
| **Distance Engine** | **Google Maps Directions API — road distance + ETA computation at dispatch time; Haversine for initial ranking** |

### 1.2 Core Design Principles

- **Multi-tenant isolation:** every data query is scoped to the acting user's `tenant_id`. Fleet managers, hospital admins, and drivers can only see data belonging to their own tenant.
- **Real-time first:** ambulance GPS positions are continuously streamed to Redis and pushed via WebSockets to all screens that display live maps.
- **State-driven GPS intervals:** the GPS ping frequency depends on the ambulance's operational state to balance battery, data cost, and situational awareness. See [Section 4.5](#45-gps-location-tracking--state-based-intervals).
- **Dual-confirmation dispatch:** a dispatch request is only fully confirmed when both the Hospital Admin (or system auto-accept) AND the assigned Driver have accepted. The client receives a system notification at each confirmation stage.
- **Distance transparency:** Haversine straight-line distances and Google Maps road distances/ETAs are surfaced on every dispatch decision screen so that admins and drivers can make informed decisions.

---

## 2. Actors (Roles)

| Role | Description |
|---|---|
| **Client** | Member of the public who requests ambulance services via mobile app or USSD |
| **Driver** | Ambulance driver who self-deploys at shift start and responds to dispatch assignments |
| **Hospital Admin** | Manages dispatch operations within one hospital/tenant; sees live map of all tenant ambulances |
| **Hospital Sysadmin** | Full technical admin within one tenant; has all Hospital Admin powers plus audit log access and availability-floor policy control |
| **Fleet Manager** | Manages vehicles and driver deployments within one tenant; sees real-time fleet map scoped to their tenant |
| **Dispatcher** | Tenant call-centre operator who raises requests on behalf of callers (emergency or scheduled) and tracks them; scoped to their own raised requests. No fleet/dispatch-approval powers |
| **Report Analyst** | Read-only analytics role within one tenant: dashboards, dispatch metrics, driver performance, SLA, fleet utilisation, and audit log. No operational powers (cannot create/accept/dispatch) |
| **Super Admin** | Platform-wide administrator; manages all tenants, sets global availability defaults, and has unrestricted access |

---

## 3. Actors, Their Role & Use Cases

### 3.1 Client

**Role in the Workflow:**
The client is the initiator of all ambulance service requests. They submit emergency or non-emergency requests, provide their GPS location, track the responding ambulance in real time on a live Google Map, and rate the service after completion. The client receives system notifications at every key milestone — including when the hospital admin confirms dispatch and again when the assigned driver accepts the assignment.

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-C1 | Register Account | Self-register with phone, password, medical profile, and privacy consent |
| UC-C2 | Verify Phone (OTP) | Verify phone number with 6-digit OTP sent via SMS |
| UC-C3 | Login | Authenticate using phone and password; receive JWT tokens |
| UC-C4 | Request Emergency Ambulance (SOS) | One-tap emergency dispatch — GPS captured automatically |
| UC-C5 | Book Non-Emergency Ambulance | Schedule a non-emergency transport with preferred provider, pickup time, and destination |
| UC-C6 | Track Ambulance in Real Time | View live ambulance position on embedded Google Map during active trip; map refreshes every GPS ping |
| UC-C7 | Cancel Request | Cancel a request **up to AT_SCENE**. Once the patient is on board (`transporting`), cancel is blocked — the client is directed to call the dispatcher instead (the patient is never silently abandoned). Admin/staff may still stand a unit down |
| UC-C8 | View Request History | Browse all past requests and their final statuses |
| UC-C9 | View Request Details | See full details of a specific request including driver info and trip timeline |
| UC-C10 | Submit Trip Feedback & Rating | Rate driver and service (1–5 stars) after trip completion |
| UC-C11 | Manage Profile | Update personal and medical information |
| UC-C12 | Change Password | Update account password securely |
| UC-C13 | Export Personal Data | Download all personal data in compliance with Uganda DPA 2019 |
| UC-C14 | Delete Account | Request permanent account deletion |
| UC-C15 | Request via USSD | Trigger emergency without smartphone using \*XXX# dial code |
| UC-C16 | View Notifications | Read push notifications including dispatch confirmations, driver acceptance, arrival alerts |
| UC-C17 | Provide Privacy Consent | Accept data processing terms before account activation |
| **UC-C18** | **Receive Admin Confirmation Notification** | **Receive FCM/SMS notification when the Hospital Admin accepts and confirms the dispatch request (dual-confirm Step 1)** |
| **UC-C19** | **Receive Driver Acceptance Notification** | **Receive FCM/SMS notification when the assigned driver accepts the assignment, including driver name and ETA (dual-confirm Step 2)** |
| **UC-C20** | **Stream Live Location (GPS Session)** | **Start a GPS session and stream the client's own live position so the driver/admin can see the patient move on the map during an active request** |

---

### 3.2 Driver

**Role in the Workflow:**
The driver receives dispatch notifications, accepts or declines assignments, navigates to the scene using the in-app Google Maps turn-by-turn navigation screen, updates trip status at each stage, and reports incidents. A driver **must self-deploy** to an ambulance at the start of each shift to become eligible for dispatch. Once deployed, their GPS position is continuously pinged to Redis and they appear as an available unit on all fleet maps and in the dispatch engine.

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-D1 | Login | Authenticate with phone and password |
| UC-D2 | Deploy Self to Ambulance | Bind their mobile device to an ambulance plate number; ambulance status changes to `available` and the vehicle appears on fleet maps immediately |
| UC-D3 | Undeploy (End Shift) | Release the ambulance at end of shift; GPS pinging stops and vehicle reverts to `offline` on all fleet maps |
| UC-D4 | Receive Dispatch Notification | Get FCM push notification and in-app alert when assigned to a request |
| UC-D5 | Accept Assignment | Confirm willingness to respond; triggers client notification and route display on driver map |
| UC-D6 | Decline Assignment | Decline with reason; triggers escalation to next closest available driver |
| UC-D7 | Navigate to Scene | Use in-app Google Maps navigation screen with live route from ambulance location to client scene |
| UC-D8 | Update Trip Status | Progress through: `en_route` → `on_scene` → `transporting` → `completed` |
| UC-D9 | Complete Trip | Mark trip done; triggers payment release and client feedback prompt |
| UC-D10 | Report Incident | File an incident report (accident, breakdown, other) |
| UC-D11 | View Earnings | See trip earnings and performance statistics |
| UC-D12 | View Active Trip | Monitor current assignment details including client scene location on map |
| UC-D13 | Update GPS Location | Continuously ping location to Redis at state-dependent intervals (see Section 4.5) |
| UC-D14 | View Profile | See own profile and document status |
| UC-D15 | Change Password | Update account password |
| **UC-D16** | **View Distance & ETA to Scene** | **On the RequestAlert screen, see road distance (km) and estimated travel time (minutes) to the client's scene — to aid the accept/decline decision** |

---

### 3.3 Hospital Admin

**Role in the Workflow:**
The hospital admin monitors the incoming request queue, accepts or declines dispatch requests on behalf of their hospital, force-dispatches specific ambulances, accesses client medical data for active emergencies (audit-logged), manages staff accounts, and oversees fleet operations. On the fleet map screen, the Hospital Admin sees the real-time GPS positions, status, and distance-to-scene of all deployed ambulances belonging to their tenant. When they accept a request, the client is notified immediately.

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-HA1 | Login | Authenticate and access admin dashboard |
| UC-HA2 | View Dashboard | Real-time KPIs: pending requests, fleet status, SLA metrics |
| UC-HA3 | View Request Queue | See all incoming and active dispatch requests for their tenant |
| UC-HA4 | Accept Dispatch Request | Assign ambulance and confirm the request; triggers immediate FCM notification to client |
| UC-HA5 | Decline Dispatch Request | Decline with reason; triggers escalation to the next available unit |
| UC-HA6 | Force-Dispatch Ambulance | Manually assign a specific ambulance, overriding auto-dispatch selection |
| UC-HA7 | View Client Medical Data | Access patient medical profile for active emergencies (audit-logged per access) |
| UC-HA8 | View Fleet Map (Tenant-Scoped) | See live Google Map with real-time positions, status badges, and distance-to-scene overlays for all deployed ambulances in their tenant only |
| UC-HA9 | View Active Deployments | Monitor which drivers are currently deployed, their ambulance plate, and operational status |
| UC-HA10 | Create Staff Accounts | Register drivers, fleet managers, other admins within their tenant |
| UC-HA11 | Reset Staff Passwords | Admin-triggered password reset for staff within tenant |
| UC-HA12 | Update Staff Accounts | Edit staff user records |
| UC-HA13 | View User List | Browse all users within the tenant |
| UC-HA14 | Manage Ambulances | Add, update, or deactivate ambulances for their tenant |
| UC-HA15 | Assign Driver to Ambulance | Link a driver to a vehicle record |
| UC-HA16 | Deploy Driver Remotely | Remotely start a deployment for a driver-ambulance pair |
| UC-HA17 | View Coordination Panel | See requests that still need additional ambulance slots filled |
| UC-HA18 | View Reports & Metrics | Access dispatch metrics, driver performance, fleet utilization |
| UC-HA19 | Export Reports | Download CSV or PDF reports |
| UC-HA20 | Manage Payments | Hold and release mobile money payments |
| UC-HA21 | Manage Incidents | Review and resolve driver-submitted incident reports |
| **UC-HA22** | **View Distance-to-Scene Overlay** | **On the request-review screen, see road distance and ETA from each candidate ambulance to the client scene, side-by-side with the live fleet map** |
| **UC-HA23** | **Set Reachability (Busy / Available)** | **Toggle own availability for emergency approval alerts. "Busy" skips this admin on the approval fan-out so colleagues cover (subject to the tenant's minimum-admin floor, UC-HA-AV1); auto-clears after 12 h** |
| **UC-HA24** | **Approve Ambulance Release (Gate) / Become Lead Admin** | **Under the emergency approval gate, the alert is an APPROVE AMBULANCE RELEASE request; the first admin to approve becomes Lead Admin (atomic first-wins), other admins become read-only Observers, and only then is the driver dispatched** |

---

### 3.4 Hospital Sysadmin

**Role in the Workflow:**
The hospital sysadmin has all Hospital Admin powers plus full audit log visibility within their tenant. They ensure system integrity, review security events, and have technical oversight including the ability to issue refunds.

**Use Cases:** All of Hospital Admin (UC-HA1 through UC-HA22), plus:

| # | Use Case | Description |
|---|---|---|
| UC-HS1 | View Audit Log | Full audit trail of all actions within the tenant, including medical data accesses |
| UC-HS2 | View Tenant Details | View the hospital's tenant configuration and rate card |
| UC-HS3 | Issue Payment Refunds | Refund client payments where applicable |

---

### 3.5 Fleet Manager

**Role in the Workflow:**
The fleet manager is responsible for the physical ambulance fleet within their own tenant. They manage vehicle records, deployments, driver assignments, maintenance scheduling, and fleet-level reporting. The fleet manager can both initiate managed deployments (deploying a driver-ambulance pair remotely) and undeploy ambulances. Once deployed, all ambulances under their tenant appear on the fleet manager's real-time Google Map with live GPS positions and status badges. The fleet manager cannot manage dispatch requests directly.

> **Multi-tenant note:** Fleet Manager visibility is strictly tenant-scoped. In a multi-tenant environment (e.g. Gulu Regional Referral + St. Mary's Hospital Lacor both running AMBULINK), the Fleet Manager at Gulu Regional sees **only** Gulu Regional ambulances. The `tenantScope` middleware enforces this on every API call.

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-FM1 | Login | Authenticate and access fleet dashboard |
| UC-FM2 | View Fleet Map (Real-Time, Tenant-Scoped) | Live Google Map showing GPS positions, status badges, and last-seen timestamps for all ambulances in their tenant; map auto-refreshes on every GPS ping from Redis |
| UC-FM3 | View Vehicle List | Browse and filter all ambulances registered under their tenant |
| UC-FM4 | View Vehicle Details | See specs, current driver, GPS status, maintenance history, insurance expiry |
| UC-FM5 | Add / Update Ambulance | Register new ambulance or update existing record for their tenant |
| UC-FM6 | Assign Driver to Ambulance | Link a driver user to a vehicle record |
| UC-FM7 | Deploy Driver Remotely (Managed Deploy) | Start a deployment for a driver-ambulance pair; ambulance immediately appears as `available` on the fleet map and becomes eligible for dispatch |
| UC-FM8 | Undeploy Driver | End a driver's shift; ambulance status changes to `offline` and disappears from the active-units overlay on the fleet map |
| UC-FM9 | View Active Deployments | Monitor all currently deployed drivers and their linked ambulances within the tenant |
| UC-FM10 | View Deployment History | Browse past deployment records with timestamps and deployment source |
| UC-FM11 | View Driver List | Browse drivers registered within the tenant |
| UC-FM12 | View Driver Performance | Review driver stats: acceptance rate, average trip duration, trips completed vs declined |
| UC-FM13 | View Fleet Reports | Fleet utilisation, earnings, performance analytics for their tenant |
| UC-FM14 | View Fleet Health Alerts | Low fuel (<20%), expired/expiring insurance, offline vehicles, overdue maintenance |
| UC-FM15 | Manage Incidents | Review and resolve driver incident reports within the tenant |
| UC-FM16 | View Coordination Panel | Monitor requests that still need ambulance assignments within the tenant |
| UC-FM17 | View User List | Browse users within their tenant |
| **UC-FM18** | **View Ambulance Distance & ETA on Map** | **Tap any deployed ambulance to see its current road distance and ETA to any active scene — to support real-time redeployment decisions** |

---

### 3.6 Super Admin

**Role in the Workflow:**
The super admin has platform-wide authority. They onboard hospitals/service providers as tenants, create all initial admin accounts, monitor cross-tenant operations, and have unrestricted access to every system function and every tenant's data.

**Use Cases:** All Hospital Admin + Hospital Sysadmin use cases, plus:

| # | Use Case | Description |
|---|---|---|
| UC-SA1 | Create Tenant | Register a new hospital or service provider as a tenant |
| UC-SA2 | Update Tenant | Edit tenant details: name, coverage radius, rate card |
| UC-SA3 | Deactivate Tenant | Disable a tenant and suspend all its users and ambulances |
| UC-SA4 | View All Tenants | List all registered organisations on the platform |
| UC-SA5 | View Cross-Tenant Fleet Overview | See all ambulances across all tenants on a single consolidated map |
| UC-SA6 | View Platform-Wide Audit Log | Full audit trail across all tenants |
| UC-SA7 | Create Any Staff Account | Register accounts of any role for any tenant |
| UC-SA8 | Reset Any User's Password | Admin password reset for any user on the platform |
| UC-SA9 | Delete Any Ambulance | Remove vehicles from any tenant |
| **UC-SA10** | **Switch Tenant Context** | **Pick a tenant to "act as" (X-Act-As-Tenant header / `watch_tenant` WebSocket room) → god-mode access + that tenant's real-time deployment map** |
| **UC-SA11** | **Set Global Availability Defaults / Override Any Tenant Floor** | **Define system-wide default minimum-availability floors and override any tenant's floor policy (see UC-SA-AV*)** |

---

### 3.7 Dispatcher

**Role in the Workflow:**
The dispatcher is a tenant call-centre operator who raises requests on behalf of callers who phone in (e.g. a bystander with no app). They create emergency or scheduled requests under their own user id, then track and (if needed) cancel them. They have **no** fleet, deployment, approval, or report powers — they are a request-origination and tracking role, scoped to their own raised requests (like a client).

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-DP1 | Login | Authenticate and access the dispatcher console |
| UC-DP2 | Raise Request on Behalf of Caller | Create an emergency or non-emergency request for a caller (`on_behalf_of` details) |
| UC-DP3 | Track Raised Requests | View status/details of requests they raised |
| UC-DP4 | Cancel a Raised Request | Cancel a request they raised (same pre-pickup rules as UC-C7) |
| UC-DP5 | Manage Profile / Change Password | Standard self-service account management |

---

### 3.8 Report Analyst

**Role in the Workflow:**
The report analyst is a read-only analytics role within one tenant. They consume dashboards and reports for planning and oversight but hold **no** operational power — they cannot create, accept, dispatch, or modify anything.

**Use Cases:**

| # | Use Case | Description |
|---|---|---|
| UC-RA1 | Login | Authenticate and access the analytics views |
| UC-RA2 | View Dashboard & Dispatch Metrics | Read KPIs and dispatch-metric reports for their tenant |
| UC-RA3 | View Driver Performance & Earnings | Read driver analytics |
| UC-RA4 | View SLA Violations & Fleet Utilisation | Read SLA and utilisation reports |
| UC-RA5 | View Audit Log | Read the tenant audit trail |
| UC-RA6 | (Negative) Cannot Perform Operations | Attempts to create/accept/dispatch requests are correctly rejected (403) |

---

### 3.9 Minimum-Availability Floor Use Cases (Cross-Actor)

**Role in the Workflow:**
To guarantee a tenant can never accidentally fall to **zero dispatchable ambulances** or **zero reachable admins**, every tenant carries minimum-availability floors. The **Tenant System Admin** owns these values; the **Super Admin** sets global defaults and can override any tenant. Enforcement happens at the two actions that can drain a tenant: a driver/manager **undeploy** and an admin going **Busy**.

| # | Use Case | Owner | Description |
|---|---|---|---|
| UC-HS-AV1 | Set Minimum Available Ambulances | Hospital Sysadmin | Configure `min_available_ambulances`; enforced at every undeploy |
| UC-HS-AV2 | Set Minimum Reachable Admins | Hospital Sysadmin | Configure `min_available_admins`; enforced at every Busy toggle |
| UC-HS-AV3 | Enable/Disable Floor Policy | Hospital Sysadmin | Master switch `availability_policy_enabled` for the tenant |
| UC-HS-AV4 | View Tenant Availability Status | Hospital Sysadmin / Fleet Mgr / Admin | Live counts vs floors + GREEN/YELLOW/ORANGE/RED level |
| UC-SA-AV1 | Set Global Default Floors | Super Admin | Defaults applied to tenants |
| UC-SA-AV2 | Override Any Tenant's Floor | Super Admin | Edit any tenant's floor policy (also via UC-SA2) |
| UC-D-AV1 | Undeploy Blocked Below Floor | Driver | A driver's self-undeploy that would breach the floor is rejected with guidance |
| UC-HA-AV1 | Busy Blocked Below Floor | Hospital Admin | Going Busy that would leave too few reachable admins is rejected; Sysadmin/Super Admin may override (audit-logged) |

---

## 4. System Workflows

### 4.1 Authentication Workflow

```
User Opens App
      │
      ▼
  Welcome Screen
      │
  ┌───┴───┐
  │ Login │  ←── Registered User
  └───┬───┘
      │  Phone + Password
      ▼
  Backend validates credentials
      │
  ┌───┴─────────────────┐
  Not verified?          Verified?
  │                      │
  ▼                      ▼
OTP Screen          JWT Issued
  │            (access 15min + refresh 7d)
  │  Enter OTP          │
  ▼                     ▼
Phone Verified    Role-Based Navigator
  │               (Client / Driver / Admin / Fleet)
  ▼
JWT Issued

[New User Flow]
Welcome → Register Screen
  │  Phone + Password + Privacy Consent
  ▼
Backend creates user (unverified)
  │
OTP sent via SMS
  │
OTP Screen → Enter 6-digit code
  │
Account verified → Login → JWT → Role Navigator
```

**Data required for Registration:**

- `full_name` (required)
- `phone` (required, unique, E.164 format)
- `password` (min 8 chars, upper + lower + digit)
- `privacy_consent = true` (required; stored with timestamp for DPA 2019 compliance)
- `role = client` (only clients self-register; all other roles are created by admins)
- Optional: `age`, `sex`, `location`, `national_id`, `blood_group`, `allergies`, `chronic_conditions`, `emergency_contact_name`, `emergency_contact_phone`

---

### 4.2 Emergency Dispatch Workflow (Core Flow)

> **Improvement:** This workflow explicitly captures: (a) real-time Google Map display for client, driver, and admin; (b) distance and ETA surfacing at every decision point; (c) dual-confirmation client notifications; and (d) route overlay on the driver navigation screen.

```
CLIENT                    BACKEND                    DRIVER / HOSPITAL ADMIN
  │                          │                               │
  │  1. Tap SOS Button        │                               │
  │  GPS captured             │                               │
  │──POST /requests/emergency─►                               │
  │  { scene_lat, scene_lng,  │                               │
  │    emergency_type,        │                               │
  │    ambulances_needed }    │                               │
  │                          │                               │
  │                    2. Dispatch Engine runs:               │
  │                    - Queries Redis for all deployed        │
  │                      ambulances with GPS fresher          │
  │                      than 120 s staleness threshold       │
  │                    - Filters: status=available,           │
  │                      fuel ≥ 20%, insurance valid          │
  │                    - Ranks by Haversine distance          │
  │                      (initial quick ranking)              │
  │                    - Top N refined via Google Maps        │
  │                      Directions API → road_distance_km    │
  │                      and eta_minutes stored on            │
  │                      dispatch_assignment record           │
  │                    - Acquires per-ambulance Redis lock     │
  │                      (collision guard)                    │
  │                    - Creates dispatch_assignment          │
  │                    - APPROVAL GATE (default ON, emergency):│
  │                      the owning tenant's admins are first  │
  │                      asked to APPROVE AMBULANCE RELEASE    │
  │                      (assignment = pending_approval); the  │
  │                      driver is NOT contacted until an admin│
  │                      approves. First approver = Lead Admin │
  │                      (atomic first-wins); others = Observers│
  │                    - Schedules escalation timer:           │
  │                      60 s emergency / 3 min non-emergency  │
  │                          │                               │
  │                          │──FCM Push ──────────────────►  │
  │                          │  "Emergency Dispatch"          │
  │                          │  + client_lat, client_lng      │
  │                          │  + road_distance_km            │
  │                          │  + eta_minutes                 │
  │                          │  (Driver RequestAlert Screen)  │
  │                          │                               │
  │                          │──FCM Push ──────────────────►  │
  │                          │  "New Request Incoming"        │
  │                          │  + scene location + fleet map  │
  │                          │  (Hospital Admin dashboard)    │
  │                          │                               │
  │◄──201 Created─────────────│                               │
  │  { requestId,             │                               │
  │    status: pending }      │                               │
  │                          │                               │
  │  3. Client sees:          │   4a. HOSPITAL ADMIN reviews:  │
  │  TrackingScreen opens     │   - RequestAlert Screen        │
  │  Google Map shows:        │   - Fleet Map tab shows:       │
  │    • Client marker (self) │     · All tenant ambulances    │
  │    • Nearest ambulance    │       on Google Map (live)     │
  │      (pulsing indicator)  │     · road_distance_km + ETA   │
  │    • Status: "Locating    │       alongside map for each   │
  │      your ambulance..."   │       candidate ambulance      │
  │                          │   - PATCH /requests/:id/accept │
  │                          │     { ambulance_id }           │
  │                          │                               │
  │◄──FCM: "Request Confirmed"│                               │
  │  "Your ambulance has been │                               │
  │   confirmed by the        │                               │
  │   hospital. Awaiting      │                               │
  │   driver confirmation."   │                               │
  │  ── ADMIN CONFIRMATION ── │                               │
  │       (Step 1)            │                               │
  │                          │                               │
  │                          │   4b. DRIVER views:            │
  │                          │   RequestAlert Screen shows:   │
  │                          │   - Client location pin        │
  │                          │     on mini Google Map         │
  │                          │   - road_distance_km label     │
  │                          │   - eta_minutes label          │
  │                          │   - Emergency type             │
  │                          │   - [ACCEPT] / [DECLINE]       │
  │                          │                               │
  │                          │   Driver taps ACCEPT:          │
  │                          │   PATCH /requests/:id/         │
  │                          │   driver-accept                │
  │                          │                               │
  │                          │   Backend:                    │
  │                          │   - assignment.status accepted │
  │                          │   - Cancels escalation job     │
  │                          │   - driver.status → en_route   │
  │                          │   - ambulance.status → en_route│
  │                          │                               │
  │◄──WebSocket: accepted─────│                               │
  │◄──FCM: "Driver Accepted"──│                               │
  │  "Driver [Name] is on     │                               │
  │   their way. ETA ~X min." │                               │
  │  + driver_name, phone,    │                               │
  │    plate_number, eta_min  │                               │
  │  ── DRIVER CONFIRMATION ──│                               │
  │       (Step 2)            │                               │
  │                          │                               │
  │  Client Tracking Screen   │   5. Driver Navigation        │
  │  now shows:               │   Screen opens showing:       │
  │  - Live ambulance marker  │   - Google Maps turn-by-turn   │
  │    on Google Map          │     route: ambulance GPS       │
  │  - Status: "En Route"     │     → client scene             │
  │  - Driver name + phone    │   - Distance remaining (km)    │
  │  - ETA countdown          │   - ETA countdown              │
  │                          │   - Client location marker     │
  │                          │   - Status update buttons      │
  │                          │                               │
  │◄──Real-time GPS updates───│◄─GPS ping every 5 s (en_route)─│
  │  Ambulance moves on map   │                               │
  │                          │   6. Driver arrives at scene   │
  │                          │   status = on_scene            │
  │◄──FCM: "Ambulance Arrived"│                               │
  │                          │   7. Patient on board          │
  │                          │   status = transporting        │
  │                          │   8. Trip complete             │
  │                          │   status = completed           │
  │◄──FCM: "Trip Complete"────│                               │
  │                          │   Payment released             │
  │  9. Feedback Screen       │   Driver stats updated        │
  │  POST /requests/:id/feedback                              │
```

#### Escalation Sub-Flow (no response within the per-step window)

```
Escalation timer expires
  (60 s emergency per-driver / per-admin-approval; 3 min non-emergency)
      │
      ▼
assignment.status → escalated
      │
      ▼
Next closest available ambulance selected
  - SAME tenant (already approved) → driver notified directly, NO re-approval
  - DIFFERENT tenant → its admins asked for a fresh APPROVE AMBULANCE RELEASE
    (cross-tenant re-approval)
road_distance_km and eta_minutes re-computed for the new candidate
      │
      ▼
New escalation timer started (bounded: max 8 attempts → human/call-centre fallback)
      │
  (continues until accepted, pool exhausted, or 10-min SLA exceeded)
      │
      ▼
Pool empty / cap hit → NO_AMBULANCE / MANUAL_DISPATCH → client hotline
SLA exceeded → sla_violations record created → hospital_admin alerted (FCM + WebSocket)
```

#### Dual Confirmation — Client Notification Summary

| Trigger Event | Notification Sent to Client | Content |
|---|---|---|
| Hospital Admin accepts request | FCM push + in-app alert | "Your request has been confirmed by the hospital. An ambulance is being dispatched. Awaiting driver confirmation." |
| Driver accepts assignment | FCM push + in-app alert | "Driver [Name] is on the way. Plate: [XXX]. ETA: ~X minutes. Call driver: [phone]." |
| Driver arrives at scene | FCM push + in-app alert | "Your ambulance has arrived at your location." |
| Trip completed | FCM push + in-app alert | "Your trip is complete. Please rate your experience." |
| Request declined / escalated | FCM push | "Your request is being reassigned to the next available ambulance." |
| SLA violation | FCM push + SMS | "We are experiencing delays. Our team has been alerted and is working urgently." |

---

### 4.3 Non-Emergency Booking Workflow

```
Client taps "Book Ambulance"
      │
      ▼
Booking Screen:
  - Select provider (tenant)
  - Preferred ambulance plate (optional)
  - Pickup location (GPS or manual entry)
  - Destination address
  - Scheduled time (pickup_at — must be future)
  - Notes
      │
      ▼
Fare estimate displayed (base_fare + per_km rate from tenant rate_card)
      │
Client agrees → Payment hold placed via MTN MoMo
POST /requests/non-emergency  +  POST /payments/hold
      │
      ▼
Hospital Admin receives FCM notification + sees request in queue
Admin reviews → PATCH /requests/:id/accept { ambulance_id }
      │
Client receives ADMIN CONFIRMATION notification (Step 1)
      │
      ▼
At scheduled pickup time, backend triggers dispatch engine:
  - Finds deployed driver linked to assigned ambulance
  - Sends FCM assignment notification to driver with distance + ETA
  - Driver accepts → DRIVER CONFIRMATION notification to client (Step 2)
      │
      ▼
Same status progression as emergency:
  en_route → on_scene → transporting → completed
      │
Trip completed → Payment released to provider
      │
Client rates trip
```

---

### 4.4 Driver Deployment Workflow (Self-Deploy)

> **Improvement:** Driver self-deployment is the primary way drivers enter the dispatch pool. Once self-deployed, the driver's ambulance appears immediately on the Fleet Manager's real-time map and becomes eligible for the dispatch engine.

```
Driver opens app → Deploy tab
      │
      ▼
Driver selects ambulance plate number from dropdown
(plate numbers are pre-registered by Fleet Manager / Hospital Admin)
      │
POST /deployment/deploy/self
{ ambulance_id, device_id, device_model, device_os }
      │
      ▼
Backend:
  1. Checks no existing active deployment for this driver
  2. Checks ambulance is not already deployed by another driver
  3. Sets ambulances.status = 'available'
  4. Sets ambulances.current_driver_id = driver_id
  5. Stores Redis key: ambulink:deploy:driver:{driver_id}
     { ambulance_id, tenant_id, deployed_at }
  6. Creates deployments record
     { deployment_source: 'self', status: 'active' }
  7. Pushes WebSocket event to Fleet Map subscribers:
     { event: 'ambulance_deployed', ambulance_id, status: 'available',
       driver_id, plate_number, tenant_id }
      │
      ▼
Driver now eligible for dispatch engine selection
Ambulance marker appears on Fleet Manager's real-time Google Map
Ambulance marker appears on Hospital Admin's fleet map
GPS pinging begins: every 15 s (available state)
      │
      ▼
[End of Shift] POST /deployment/undeploy
  - ambulance.status = 'offline'
  - current_driver_id = null
  - Redis deployment key removed
  - deployments.status = 'inactive'
  - GPS pinging stops
  - WebSocket event: { event: 'ambulance_offline', ambulance_id, tenant_id }
  - Ambulance marker removed from all fleet maps
```

#### Alternative: Fleet Manager Deploys Driver Remotely (Managed Deploy)

```
Fleet Manager selects driver + ambulance pair in Drivers tab
      │
POST /deployment/deploy/managed
{ driver_id, ambulance_id, notes }
      │
Same backend state-change chain as self-deploy above,
except deployment_source = 'fleet_manager'
      │
Driver receives FCM: "You have been deployed to [Plate]. Shift started."
Ambulance immediately appears as 'available' on fleet maps
```

#### Fleet Manager Undeploy

```
Fleet Manager selects active deployment in Deployments tab
      │
POST /deployment/undeploy { deployment_id }
      │
Same backend cleanup as driver self-undeploy
Driver receives FCM: "Your shift has been ended by the Fleet Manager."
Ambulance marker removed from fleet maps
```

---

### 4.5 GPS Location Tracking — State-Based Intervals

> **Improvement:** This section formalises the GPS ping frequency by ambulance operational state. The system uses state-dependent intervals to balance real-time accuracy, battery drain, and mobile data costs.

| Ambulance / Driver State | GPS Ping Interval | Sent To | Staleness Threshold | Rationale |
|---|---|---|---|---|
| `available` (deployed, awaiting dispatch) | Every **15 seconds** | Redis → Fleet Map WebSocket | 120 seconds | Sufficient for fleet awareness; ambulance is stationary or moving slowly |
| `en_route` (driving to scene) | Every **5 seconds** | Redis → Fleet Map + Client Tracking WebSocket | 30 seconds | High-frequency for accurate client ETA countdown and admin situational awareness |
| `on_scene` (at client location) | Every **15 seconds** | Redis → Fleet Map WebSocket | 120 seconds | Ambulance is stationary; client map shows "Arrived" state |
| `transporting` (patient on board) | Every **5 seconds** | Redis → Fleet Map WebSocket | 30 seconds | High-frequency for hospital arrival preparation |
| `completed` (trip done, between assignments) | Every **30 seconds** | Redis → Fleet Map WebSocket | 180 seconds | Reduced frequency; driver wrapping up; not in active dispatch pool until re-available |
| `offline` (undeployed) | **No pinging** | — | — | GPS service paused; last known position stored but marked stale |

> **Note:** The dispatch engine queries Redis for GPS keys and rejects any position with a timestamp older than its state threshold. An ambulance with a stale GPS key is treated as **unavailable** for dispatch, regardless of its status flag, until a fresh ping is received.

---

### 4.6 Real-Time Map Behaviour by Role

> **Improvement:** This section defines exactly what each role sees on their Google Map screen, what data overlays are present, and how the map data is delivered.

#### 4.6.1 Client — RequestTrackingScreen

| Map Element | Description |
|---|---|
| Client location marker | Static pin at the `scene_lat` / `scene_lng` provided in the SOS request |
| Ambulance marker | Live moving marker for the assigned ambulance, updated on every GPS ping (every 5 s en route) |
| Route polyline | Google Maps Directions API route drawn from ambulance current position to client scene; re-drawn on each GPS update |
| ETA label | Dynamically decreasing countdown ("ETA: ~8 min") based on real-time position vs route |
| Status banner | Text banner: Locating... / En Route / On Scene / Transporting / Completed |
| Driver info card | Driver name, plate number, and tap-to-call phone number — shown after driver accepts |

#### 4.6.2 Driver — RequestAlertScreen (before accept)

| Map / Info Element | Description |
|---|---|
| Mini Google Map | Centred on client scene location; client marker shown; driver's current position shown |
| Road distance label | Exact road distance in km as computed by Google Maps Directions API (e.g. "4.2 km") |
| ETA label | Estimated driving time (e.g. "~9 min") at current traffic conditions |
| Emergency type badge | accident / cardiac / obstetric / trauma / general / other |
| ACCEPT / DECLINE buttons | Driver action buttons; DECLINE requires a reason selection |

#### 4.6.3 Driver — NavigationScreen (after accept)

| Map / Info Element | Description |
|---|---|
| Full-screen Google Maps navigation | Turn-by-turn driving directions from ambulance GPS position to client scene; route recalculated if driver deviates |
| Client location marker | Pinned destination marker at `scene_lat` / `scene_lng` |
| Distance remaining label | Decreasing km counter as driver approaches scene |
| ETA countdown | Minutes remaining, updated in real time |
| Status update panel | Buttons: ON SCENE / TRANSPORTING / COMPLETE — driver taps at each milestone |
| Incident Report button | Quick-access button to file incident if breakdown or emergency occurs mid-trip |

#### 4.6.4 Hospital Admin — Fleet Map Screen

| Map / Info Element | Description |
|---|---|
| **Scope** | **All deployed ambulances belonging to this admin's tenant ONLY (tenantScope enforced)** |
| Ambulance markers | Colour-coded by status: green = available, amber = en_route, red = on_scene/transporting, grey = offline |
| Ambulance info popup | Tap any marker: plate number, driver name, current status, last GPS timestamp, road_distance_km to active scene |
| Client scene marker | Red SOS pin shown for each pending/active request |
| Distance overlay panel | Sidebar listing each available ambulance with its `road_distance_km` and `eta_minutes` to the active scene — displayed alongside the map to inform accept/force-dispatch decisions |
| Route lines | For each assigned ambulance in `en_route` state, a route polyline drawn from ambulance to its assigned scene |
| Live update mechanism | WebSocket connection; map auto-updates on every ambulance GPS ping without page refresh |

#### 4.6.5 Fleet Manager — FleetMapScreen

| Map / Info Element | Description |
|---|---|
| **Scope** | **All deployed ambulances belonging to this fleet manager's tenant ONLY (same tenantScope middleware)** |
| Ambulance markers | Same colour-coded status markers as Hospital Admin fleet map |
| Ambulance info popup | Plate number, driver name, current status, fuel level, insurance expiry, last GPS timestamp |
| Distance to scene (on demand) | Tap any active scene marker to see road distance and ETA for each available ambulance |
| Deploy / Undeploy action | Long-press or context menu on any ambulance marker to initiate a managed deploy or undeploy action directly from the map |
| Fleet health badge | Ambulances with low fuel or expiring insurance show a warning icon on their map marker |
| Live update mechanism | WebSocket subscription; map updates in real time on every GPS ping for the tenant's ambulances |
| Newly deployed ambulances | Appear on the map immediately when deployment is confirmed (self or managed); no map refresh required |

---

### 4.7 Admin Dispatch Management Workflow

```
Hospital Admin opens app → Dashboard
      │
      ▼
Incoming request notification (FCM)
OR Requests tab shows new pending request
      │
      ▼
Admin taps request → RequestAlert Screen
  Views:
  - Client scene location (pin on embedded Google Map)
  - Emergency type and ambulances_needed
  - Fleet Map tab: live ambulance positions (tenant-scoped)
  - Distance overlay panel: road_distance_km + eta_minutes
    for each available ambulance
  - Client medical data (audit-logged)
      │
   ┌──┴─────────────────────────────────────────────┐
   │ Auto-dispatched by engine?    │ Needs manual?   │
   │                               │                 │
   ▼                               ▼                 │
Review only                 PATCH /requests/:id/accept
Confirm or override           { ambulance_id }       │
                             OR                      │
                         POST /requests/:id/          │
                         force-dispatch              │
                         { ambulance_id }            │
      │
      ▼
Client receives FCM: "Request confirmed by hospital" (Admin Confirmation — Step 1)
Driver receives FCM assignment notification with distance + ETA
```

**Coordination Panel** (multi-ambulance requests):

```
GET /requests/coordination/pending
  → Lists requests where slots_filled < ambulances_needed
      │
      ▼
Admin assigns additional ambulances to fill remaining slots
```

---

### 4.8 Fleet Management Workflow

```
Fleet Manager logs in → Map tab
      │
      ▼
FleetMapScreen loads:
  - Google Map centred on tenant's operational area
  - All deployed ambulances appear as colour-coded markers
  - GPS positions pulled from Redis via WebSocket subscription
  - Markers update in real time on every GPS ping
  - Newly deployed ambulances appear instantly on WebSocket event
  - Undeployed ambulances removed instantly on WebSocket event
      │
      ▼
Vehicles tab:
  - List all ambulances with status, driver, fuel, insurance expiry
  - Tap vehicle → VehicleDetailsScreen
    (specs, maintenance history, insurance expiry, last GPS position)
      │
      ▼
GET /ambulances/fleet-health
  Returns: low fuel (<20%) alerts, expired/expiring insurance,
           offline vehicles, overdue maintenance flags
      │
      ▼
Fleet Manager actions:
  Add ambulance:          POST   /ambulances
  Update ambulance:       PATCH  /ambulances/:id
  Assign driver:          PATCH  /ambulances/:id/assign-driver
  Update status:          PATCH  /ambulances/:id/status
  Managed deploy driver:  POST   /deployment/deploy/managed
    → Ambulance appears on map immediately as 'available'
  Undeploy driver:        POST   /deployment/undeploy
    → Ambulance marker removed from map; status = offline
      │
      ▼
Drivers tab:
  - View driver list (tenant-scoped)
  - View individual driver performance
  - GET /reports/driver-performance/:driverId
```

---

### 4.9 USSD Emergency Workflow (Feature Phone Users)

```
User dials *XXX#
      │
      ▼
USSD Gateway → POST /ussd
{ sessionId, serviceCode, phoneNumber, text }
      │
      ▼
Main Menu:
  1. Request Ambulance
  2. Check Status
  3. Cancel Request
      │  User presses 1
      ▼
Location capture:
  1. Use registered address
  2. Enter location manually
      │
      ▼
Emergency type:
  1. Accident   2. Cardiac   3. Obstetric   4. Other
      │
      ▼
Request created → dispatch_engine runs (same engine as app SOS)
      │
      ▼
SMS confirmation sent to user:
"Ambulance dispatched. Ref: #12345. ETA: ~8 min. Driver: [Name]. Call: [phone]."
      │
      ▼
Subsequent SMS updates sent at each status milestone:
  - Admin confirms: "Ambulance confirmed by hospital."
  - Driver accepts: "Driver [Name] accepted. ETA ~X min."
  - Driver on scene: "Ambulance arrived at your location."
```

---

### 4.10 Incident Reporting Workflow

```
Driver encounters problem during trip
      │
      ▼
IncidentReport screen
  - incident_type (accident / breakdown / medical / other)
  - severity (low / medium / high / critical)
  - description (free text)
  - request_id (auto-linked to active trip)
      │
POST /incidents
      │
      ▼
Fleet Manager and Hospital Admin alerted via FCM
      │
GET /incidents (list, filtered by tenant)
      │
      ▼
Admin reviews incident
PATCH /incidents/:id/status
{ status: 'under_review' | 'resolved' }
```

---

### 4.11 Reporting & Analytics Workflow

```
Admin / Fleet Manager → Reports tab
      │
      ▼
Available reports:

1. Dashboard Metrics         GET /reports/dashboard
   - Active requests, available ambulances
   - Average response time today
   - SLA compliance rate

2. Dispatch Metrics          GET /reports/dispatch-metrics
   - Total requests by type, status
   - Average response times by period

3. Driver Performance        GET /reports/driver-performance/:id
   - Acceptance rate, avg trip duration
   - Trips completed vs declined
   - Earnings summary

4. SLA Violations            GET /reports/sla-violations
   - Breaches with severity level
   - Response time vs 10-min threshold

5. Driver Earnings           GET /reports/driver-earnings
   - Individual or all drivers (tenant-scoped)

6. Fleet Utilisation         GET /reports/fleet-utilization
   - Vehicle availability vs busy time

7. Audit Log                 GET /reports/audit-log  [sysadmin only]
   - All system actions: actor, role, action, entity, IP, timestamp

8. Export                    GET /reports/export
   - CSV or PDF download
```

---

## 5. Data and Fields Required

### 5.1 User Registration (Client Self-Registration)

| Field | Type | Required | Validation |
|---|---|---|---|
| full_name | string | Yes | Non-empty, max 150 chars |
| phone | string | Yes | E.164 format, unique across platform |
| password | string | Yes | Min 8 chars, upper + lower + digit |
| privacy_consent | boolean | Yes | Must be true; stored with timestamp |
| age | integer | No | 1–120 |
| sex | enum | No | male / female / other |
| location | string | No | Max 255 chars |
| national_id | string | No | Max 20 chars |
| blood_group | enum | No | A+ / A- / B+ / B- / AB+ / AB- / O+ / O- |
| allergies | string | No | Max 1000 chars |
| chronic_conditions | string | No | Max 1000 chars |
| emergency_contact_name | string | No | Max 150 chars |
| emergency_contact_phone | string | No | E.164 format |

---

### 5.2 Emergency Request (SOS)

| Field | Type | Required | Description |
|---|---|---|---|
| scene_lat | decimal(10,7) | Yes | Latitude of client scene |
| scene_lng | decimal(10,7) | Yes | Longitude of client scene |
| scene_accuracy_m | decimal | No | GPS accuracy in metres |
| emergency_type | enum | No | accident / cardiac / obstetric / trauma / general / other |
| ambulances_needed | integer | No | 1–10; defaults to 1 |
| notes | text | No | Additional client notes |
| offline_submitted | boolean | No | true if queued offline and submitted on reconnect |

---

### 5.3 Non-Emergency Booking

| Field | Type | Required | Description |
|---|---|---|---|
| scene_lat | decimal | Yes | Pickup latitude |
| scene_lng | decimal | Yes | Pickup longitude |
| scene_address | string | No | Human-readable pickup address (max 255 chars) |
| destination_lat | decimal | No | Hospital / destination latitude |
| destination_lng | decimal | No | Hospital / destination longitude |
| destination_address | string | No | Human-readable destination (max 255 chars) |
| pickup_at | timestamp | Yes | Must be a future datetime |
| preferred_tenant_id | integer | No | Client's preferred service provider |
| preferred_plate_number | string | No | Preferred ambulance plate (max 20 chars) |
| agreed_amount_ugx | decimal | No | Fare agreed at booking; used for payment hold |
| notes | text | No | Any additional instructions |

---

### 5.4 GPS Location Update (Driver → Redis)

| Field | Type | Required | Validation |
|---|---|---|---|
| lat | decimal(10,7) | Yes | Valid latitude (-90 to 90) |
| lng | decimal(10,7) | Yes | Valid longitude (-180 to 180) |
| accuracy_m | decimal | No | Rejected if > 150 m (env `GPS_ACCURACY_THRESHOLD_M`, default 150) |
| speed_kmh | decimal | No | Flagged if > 180 km/h |
| heading | integer | No | 0–360 degrees; used for map marker rotation |
| **timestamp** | **ISO-8601** | **Yes** | **Mandatory; backend checks age against staleness threshold** |
| **driver_state** | **enum** | **Yes** | **available / en_route / on_scene / transporting; determines ping interval enforcement** |

---

### 5.5 Dispatch Assignment — Distance Fields

> **Improvement:** These fields are computed by the dispatch engine and stored on the `dispatch_assignment` record. They are surfaced on the Driver RequestAlert screen and the Hospital Admin distance-to-scene overlay panel.

| Field | Type | Description |
|---|---|---|
| haversine_distance_km | decimal(6,3) | Straight-line distance (km) from ambulance GPS to scene; used for initial ranking |
| road_distance_km | decimal(6,3) | Actual road distance (km) from Google Maps Directions API |
| eta_minutes | integer | Estimated driving time (minutes) to scene at time of dispatch |
| directions_computed_at | timestamp | When Google Maps API call was made |
| status | enum | notified / accepted / declined / escalated / en_route / on_scene / transporting / completed / failed |
| vehicle_failure | boolean | Set to true if driver reports a breakdown during the assignment |

---

### 5.6 Ambulance Record

| Field | Type | Required | Description |
|---|---|---|---|
| tenant_id | integer | Yes | Owning hospital / provider — enforces tenant isolation |
| plate_number | string | Yes | Unique vehicle registration plate |
| model | string | No | Vehicle model name |
| year | year | No | Manufacturing year |
| capacity | integer | No | Patient capacity (default 1) |
| equipment_notes | text | No | Medical equipment and supplies on board |
| fuel_level | decimal | No | Percentage fuel (0–100); dispatch filter: ≥ 20% |
| insurance_expiry | date | No | Dispatch filter: must be today or future |
| last_service_date | date | No | For maintenance scheduling |
| **current_driver_id** | **integer** | **Auto** | **Set on deployment; null when undeployed** |
| **status** | **enum** | **Auto** | **offline / available / en_route / on_scene / transporting / maintenance** |

---

### 5.7 Tenant (Hospital / Provider) Record

| Field | Type | Required | Description |
|---|---|---|---|
| name | string | Yes | Organisation name |
| type | enum | Yes | hospital / independent / government |
| district | string | Yes | District location |
| region | string | No | Default: Northern Uganda |
| coverage_radius_km | decimal | No | Dispatch eligibility radius |
| contact_phone | string | Yes | Primary contact number |
| contact_email | string | No | Administrative email |
| dpo_email | string | No | Data Protection Officer email (DPA 2019) |
| rate_card | JSON | No | `{ base_fare_ugx, per_km_ugx, waiting_charge_per_min_ugx }` |

---

### 5.8 Feedback / Rating

| Field | Type | Required | Validation |
|---|---|---|---|
| rating | integer | Yes | Overall rating 1–5 stars |
| comment | text | No | Free-text comments |
| response_time_rating | integer | No | 1–5 stars |
| driver_conduct_rating | integer | No | 1–5 stars |
| vehicle_condition_rating | integer | No | 1–5 stars |

---

### 5.9 Incident Report

| Field | Type | Required | Description |
|---|---|---|---|
| incident_type | string | Yes | accident / breakdown / medical / other |
| description | text | Yes | Detailed incident description |
| request_id | integer | No | Linked dispatch request (auto-populated from active trip) |
| severity | enum | No | low / medium / high / critical |

---

### 5.10 Deployment Record

| Field | Type | Required | Description |
|---|---|---|---|
| ambulance_id | integer | Yes | Vehicle being deployed |
| driver_id | integer | Yes | Driver being deployed |
| deployment_source | enum | Yes | `self` / `fleet_manager` |
| device_id | string | No | Mobile device identifier (self-deploys) |
| device_model | string | No | Device model |
| device_os | string | No | iOS / Android |
| notes | text | No | Shift notes (managed deploy) |
| status | enum | Yes | active / inactive |
| deployed_at | timestamp | Auto | Deployment start time |
| undeployed_at | timestamp | Auto | Deployment end time; null while active |

---

## 6. Access Control Matrix

**Legend:** ✅ Full access | 🔒 Own records only | 👁 Read only | ❌ No access

> All data access is additionally scoped by the `tenantScope` middleware — users can only access data belonging to their own tenant, regardless of permission shown below. The Super Admin is exempt from tenant scoping.

| System Function | Client | Driver | Hosp. Admin | Hosp. Sysadmin | Fleet Mgr | Super Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **AUTH** | | | | | | |
| Register (self) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Login | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| OTP Verify | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Refresh Token | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Logout | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **USER MANAGEMENT** | | | | | | |
| View own profile | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Update own profile | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Change own password | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Update FCM token | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Export own data | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Delete own account | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create staff accounts | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| View any user | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Update any user | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Reset staff password | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| **REQUESTS** | | | | | | |
| Create emergency request | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Create non-emergency booking | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Cancel own request | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Cancel any request (admin) | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| View own requests | 🔒 | 🔒 | ✅ | ✅ | ❌ | ✅ |
| View all requests (tenant) | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Accept / Decline request (admin) | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Driver accept assignment | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Driver decline assignment | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Update driver trip status | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Force dispatch ambulance | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View coordination panel | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View client medical data | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Submit trip feedback | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View request history | 🔒 | ❌ | ✅ | ✅ | ❌ | ✅ |
| **LOCATION** | | | | | | |
| Update driver GPS | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Update client GPS | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View ambulance location (own request only) | 🔒* | ✅ | ✅ | ✅ | ✅ | ✅ |
| View fleet locations (tenant-scoped) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **View distance / ETA to scene** | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **AMBULANCES** | | | | | | |
| Add ambulance | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View ambulances | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Update ambulance | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Delete ambulance | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Update ambulance status | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Assign driver to ambulance | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View fleet health alerts | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **DEPLOYMENTS** | | | | | | |
| Self-deploy (driver) | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Managed deploy (remote) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Undeploy driver | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ |
| View own deployment | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| View all active deployments | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View deployment history | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| View fleet overview (map) | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **PAYMENTS** | | | | | | |
| Hold payment | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ |
| Release payment | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| Refund payment | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| View payment record | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ |
| **INCIDENTS** | | | | | | |
| Create incident report | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ |
| View incidents (tenant) | ❌ | 🔒 | ✅ | ✅ | ✅ | ✅ |
| Update incident status | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **REPORTS** | | | | | | |
| Dashboard metrics | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Dispatch metrics | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Driver performance | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| SLA violations | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Driver earnings | ❌ | 🔒 | ✅ | ✅ | ✅ | ✅ |
| Fleet utilisation | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Audit log | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| Export reports | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| **TENANTS** | | | | | | |
| List tenants (for booking) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| View tenant details | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| Create tenant | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Update tenant | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Deactivate tenant | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| **NOTIFICATIONS** | | | | | | |
| View own notifications | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Mark notification read | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **USSD** | | | | | | |
| Use USSD interface | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

*\* Client can only view ambulance location for their own active request.*

### 6.1 Dispatcher & Report Analyst Access (added v2.3)

The 6-column matrix above predates these two roles. Their access:

| System Function | Dispatcher | Report Analyst |
|---|:---:|:---:|
| Login / own profile / change password / data export / delete own | ✅ | ✅ |
| Create emergency / non-emergency request | ✅ | ❌ |
| View / cancel **own raised** requests | 🔒 | ❌ |
| Accept / decline / force-dispatch / driver actions | ❌ | ❌ |
| Reports (dashboard, dispatch, driver perf, SLA, fleet util) | ❌ | 👁 |
| Audit log | ❌ | 👁 |
| Fleet/ambulance/deployment management | ❌ | ❌ |
| Tenant availability status / policy | ❌ | ❌ |

### 6.2 Availability, Reachability & Tenant-Context Access (added v2.3)

| System Function | Client | Driver | Hosp. Admin | Hosp. Sysadmin | Fleet Mgr | Super Admin |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Set own reachability (Busy/Available) | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| View tenant availability status | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Set tenant availability floor policy | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ (any tenant) |
| Override availability floor (force undeploy/Busy) | ❌ | ❌ | ❌ | ✅ | ❌ | ✅ |
| Switch acting-tenant context | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Stream own live GPS (client session) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## 7. Background System Workers

| Worker | Trigger | Function |
|---|---|---|
| **Escalation Worker** | BullMQ job after per-step timer (60 s emergency / 3 min non-emergency) | If the driver has not accepted (or no admin approved the release), marks the assignment escalated and selects the next closest available unit — same-tenant units go straight to the driver (no re-approval); a different tenant triggers a fresh approval. Bounded at 8 attempts → human/call-centre fallback |
| **Delay Monitor Worker** | Periodic cron | Detects en_route trips taking significantly longer than the `eta_minutes` computed at dispatch; alerts hospital admin |
| **Booking Reminder Worker** | Scheduled (before pickup_at) | Sends FCM/SMS reminders to client and driver before non-emergency pickup time |
| **Health Check Worker** | Periodic cron | Monitors fleet for low fuel (<20%), expired insurance, offline ambulances, overdue maintenance; pushes fleet health alerts |
| **GPS Staleness Worker** | Periodic (every 60 s) | Scans Redis GPS keys; flags any key older than its state-threshold as stale; removes stale ambulances from the dispatch engine's eligible pool and updates their map marker to show "Last seen X min ago" |
| **Retry Worker** | On notification failure | Retries failed FCM or SMS notifications with exponential back-off |
| **Cleanup Worker** | Daily cron | Archives expired OTPs, stale Redis keys, and completed session tokens |
| **Report Worker** | Scheduled | Pre-aggregates driver stats into `driver_stats_cache` table for fast report queries |
| **Escalation Manager** | Per assignment | Schedules BullMQ escalation job when assignment is created; cancels it immediately when driver accepts |
| **WebSocket Fan-out Worker** | On GPS ping receipt | Broadcasts ambulance position update to all active WebSocket subscribers (Fleet Map, Client Tracking, Admin Dashboard) for the ambulance's `tenant_id` |

---

## 8. System Security Mechanisms

| Mechanism | Implementation |
|---|---|
| Authentication | JWT: access token valid 15 min; refresh token valid 7 days; stored securely on device |
| Password hashing | bcrypt cost factor 12 |
| OTP verification | 6-digit code; 10-minute expiry; delivered via SMS; invalidated after first use |
| Role-based access | RBAC middleware on every protected endpoint; role verified from JWT payload |
| Tenant isolation | `tenantScope` middleware appends `WHERE tenant_id = ?` to every data query; Super Admin exempt |
| FCM token encryption | AES-256-CBC encryption at rest |
| Rate limiting | Auth endpoints: strict limiter; SOS endpoint: dedicated limiter; authenticated API: standard limiter |
| False alarm protection | 3 false alarms within 24 hours → SOS suspended for 24 hours with admin notification |
| Privacy compliance | DPA 2019: explicit consent required at registration; stored with timestamp; data export and delete endpoints provided |
| Audit logging | Every sensitive action logged: actor `user_id`, role, action, entity type and ID, IP address, timestamp |
| GPS validation | Accuracy threshold: > 150 m rejected (env-tunable); speed threshold: > 180 km/h flagged; staleness thresholds: state-dependent (see Section 4.5) |
| Dispatch collision guard | Redis per-ambulance distributed lock acquired before creating `dispatch_assignment`; prevents double-dispatching |
| Medical data access guard | Accessing client medical data generates an audit log entry including actor, timestamp, and the `request_id` it was accessed for |

---

## 9. Mobile App Screen Map

```
App Launch
│
├── [Not authenticated] AuthNavigator
│   ├── WelcomeScreen
│   ├── LoginScreen
│   ├── RegisterScreen
│   ├── OTPScreen
│   ├── PrivacyConsentScreen
│   └── ServerSettingsScreen
│
└── [Authenticated] RoleNavigator
    │
    ├── CLIENT → ClientNavigator (Bottom Tabs)
    │   ├── Home Tab
    │   │   ├── HomeScreen (SOS button, mini map, quick actions)
    │   │   ├── BookingScreen (non-emergency booking form + fare estimate)
    │   │   └── RequestTrackingScreen
    │   │       ├── Google Map: client marker + live ambulance marker + route polyline
    │   │       ├── ETA countdown + status banner
    │   │       └── Driver info card (name, plate, tap-to-call)
    │   ├── History Tab
    │   │   ├── RequestHistoryScreen (list of past requests)
    │   │   ├── RequestDetailsScreen (full request detail + trip timeline)
    │   │   └── FeedbackScreen (rate trip 1–5 stars, multi-dimension ratings)
    │   ├── Notifications Tab
    │   │   └── NotificationsScreen
    │   │       ├── Admin Confirmation notifications (Step 1 alerts)
    │   │       └── Driver Acceptance notifications (Step 2 alerts)
    │   └── Profile Tab
    │       ├── ProfileScreen
    │       ├── EditProfileScreen
    │       ├── ChangePasswordScreen
    │       └── HelpSupportScreen
    │
    ├── DRIVER → DriverNavigator (Bottom Tabs)
    │   ├── Home Tab
    │   │   ├── DriverHomeScreen (status badge, current assignment summary)
    │   │   ├── RequestAlertScreen (accept/decline modal)
    │   │   │   ├── Mini Google Map: client location pin + driver position
    │   │   │   ├── road_distance_km label + eta_minutes label
    │   │   │   ├── Emergency type + client notes
    │   │   │   └── ACCEPT / DECLINE buttons
    │   │   ├── NavigationScreen (full-screen Google Maps)
    │   │   │   ├── Turn-by-turn route: ambulance GPS → client scene
    │   │   │   ├── Distance remaining + ETA countdown
    │   │   │   ├── Status update panel: ON SCENE / TRANSPORTING / COMPLETE
    │   │   │   └── Incident Report quick-access button
    │   │   ├── TripCompleteScreen (mark trip done, summary)
    │   │   └── IncidentReportScreen (type, severity, description)
    │   ├── Deploy Tab
    │   │   └── DeploymentScreen
    │   │       ├── Select ambulance plate (dropdown of tenant ambulances)
    │   │       ├── DEPLOY SELF button → ambulance appears on fleet maps
    │   │       └── UNDEPLOY / END SHIFT button
    │   ├── Active Trip Tab
    │   │   └── ActiveTripScreen (current trip details, client scene map)
    │   ├── Earnings Tab
    │   │   └── EarningsScreen (earnings history + performance stats)
    │   └── Profile Tab (shared ProfileNavigator)
    │
    ├── HOSPITAL ADMIN / HOSPITAL SYSADMIN / SUPER ADMIN → AdminNavigator (Bottom Tabs)
    │   ├── Dashboard Tab
    │   │   └── AdminDashboardScreen (KPIs, live stats, SLA compliance)
    │   ├── Requests Tab
    │   │   ├── RequestQueueScreen (incoming + active requests list)
    │   │   ├── RequestAlertScreen (review & accept/decline)
    │   │   │   ├── Embedded Google Map: client scene marker
    │   │   │   ├── Distance overlay panel: list of available ambulances
    │   │   │   │   with road_distance_km + eta_minutes for each
    │   │   │   └── ACCEPT / FORCE-DISPATCH / DECLINE buttons
    │   │   └── AssignDriverScreen (manual driver assignment)
    │   ├── Fleet Tab
    │   │   └── FleetMapScreen (tenant-scoped live Google Map)
    │   │       ├── Colour-coded ambulance markers
    │   │       ├── Ambulance info popup (plate, driver, status, distance to scene)
    │   │       └── Active scene markers (SOS pins for pending requests)
    │   ├── Reports Tab
    │   │   └── ReportsScreen (metrics, analytics, exports)
    │   └── Profile Tab (shared ProfileNavigator)
    │
    └── FLEET MANAGER → FleetNavigator (Bottom Tabs)
        ├── Map Tab
        │   └── FleetMapScreen (tenant-scoped real-time Google Map)
        │       ├── All deployed ambulances: colour-coded markers
        │       ├── GPS refreshes on every ping via WebSocket
        │       ├── Newly deployed ambulances appear instantly
        │       ├── Undeployed ambulances disappear instantly
        │       └── Tap marker: plate, driver, fuel, insurance, distance to scene
        ├── Vehicles Tab
        │   ├── VehicleListScreen (all tenant ambulances with status)
        │   └── VehicleDetailsScreen (specs, maintenance, insurance, GPS history)
        ├── Drivers Tab
        │   ├── DriverListScreen (tenant drivers + deployment status)
        │   └── DeploymentScreen (managed deploy / undeploy controls)
        ├── Reports Tab
        │   └── FleetReportsScreen (utilisation, earnings, health alerts)
        └── Profile Tab (shared ProfileNavigator)
```

---

## 10. Key System States and Transitions

### 10.1 Request Status Flow

```
pending ──────────────────────────► cancelled / cancelled_admin
   │
   ├── (no drivers available) ──► pending_no_units ──► (retry) ──► pending
   │
   ├── (some slots filled) ──────► partially_accepted
   │
   ├── (all slots filled, admin accepted) ──► accepted
   │                                              │
   │                              [Driver accepts → client notified Step 2]
   │                                              │
   │                                         in_progress (driver en route)
   │                                              │
   │                                         transporting (patient on board)
   │                                              │
   │                                         completed
   │
   └── (system failure) ──────────► failed
```

### 10.2 Assignment Status Flow (Per Driver Per Request)

```
notified ──► declined ──► escalated ──► (next driver notified with fresh distance/ETA)
    │
    └──► accepted
              │
              ▼
           en_route   ←── GPS every 5 s; route shown on driver nav screen
              │             and ambulance marker moves on client tracking map
              ▼
           on_scene   ←── GPS every 15 s; client receives "Arrived" notification
              │
              ▼
         transporting ←── GPS every 5 s
              │
              ▼
          completed ──► payment released; client feedback prompt
              │
         (or) failed   (vehicle_failure = true → incident report auto-linked)
```

### 10.3 Ambulance Status Flow

```
offline
   │
   ├── Self-deploy (driver) OR Managed deploy (fleet manager)
   │
   ▼
available  ←── GPS every 15 s; marker appears on all fleet maps (tenant-scoped)
   │
   ├──► en_route      (driver accepts assignment)  ── GPS every 5 s
   │        │
   │    transporting  (patient on board)           ── GPS every 5 s
   │        │
   │    available     (trip completed)             ── GPS every 15 s
   │
   ├──► maintenance   (manually set by fleet manager)
   │
   └──► offline       (undeploy — self or fleet manager)
                      GPS pinging stops; marker removed from all fleet maps
```

### 10.4 Multi-Tenant Visibility Summary

> In a multi-tenant deployment (e.g. Gulu Regional Referral Hospital and St. Mary's Hospital Lacor both running AMBULINK), fleet managers, admins, and drivers are completely isolated from each other's data.

| Role | Tenant Scope | Fleet Map Scope | Request Scope | User Scope |
|---|---|---|---|---|
| Client | Selects preferred tenant at booking | Sees only their own assigned ambulance during active trip | Own requests only | Own profile only |
| Driver | Belongs to one tenant | Cannot view fleet map | Assigned requests only | Own profile only |
| Hospital Admin | One tenant | All deployed ambulances in their tenant only | All requests for their tenant only | All users in their tenant |
| Hospital Sysadmin | One tenant (+ audit access) | All deployed ambulances in their tenant only | All requests for their tenant only | All users in their tenant |
| Fleet Manager | One tenant | All deployed ambulances in their tenant only (real-time) | Coordination panel only (no dispatch) | Driver/staff list in their tenant |
| Super Admin | All tenants | Cross-tenant fleet overview (all ambulances) | All requests across all tenants | All users across all tenants |

---

*Document generated from codebase analysis of AMBULINK v2.2 — May 2026*
*Group 15 — Gulu University Capstone Project — Supervisor: Mr. Patrick Okot*
