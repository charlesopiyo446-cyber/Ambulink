# AMBULINK — Complete System Use Cases, Workflows, Data Fields & Access Control

**Version 2.3 — Revised June 2026**
IoT-Based Ambulance Dispatch System for Northern Uganda
Group 15 — Gulu University Capstone Project
Supervisor: Mr. Patrick Okot
Team: Opiyo Charles Watmon | Bonga Ricky Erick | Samuel (23/U/3568/GIM)

> **Revision note (v2.2):** This update adds comprehensive real-time mapping logic, GPS frequency specification, tenant-scoped fleet visibility, dual-confirmation client notifications, distance display on all dispatch screens, and fleet manager deployment workflows.
>
> **Revision note (v2.3):** Formalises the real-time emergency map experience — the *mobile device as the locator* principle (driver phone = ambulance position, client phone = client position), live client tracking (the client is no longer a static pin), car/human marker iconography with name & phone labels, confirmation gating (driver ACCEPT/DECLINE visible at request time but inactive until the admin accepts), admin-stage escalation on admin decline **or** timeout, a concrete escalation **timing budget** (30 s admin / 60 s driver for emergencies), audible & haptic alerting ([Section 4.12](#412-notification-delivery-audible--haptic-alerting)), web-app location sourcing, and a new [Section 11](#11-identified-gaps--recommended-minimal-change-improvements) capturing weaknesses that can be closed with minimal change to the existing stack.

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
11. [Identified Gaps & Recommended Minimal-Change Improvements](#11-identified-gaps--recommended-minimal-change-improvements)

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
- **Mobile device as the locator:** the system has no separate vehicle GPS hardware — the **driver's mobile phone travels in the ambulance, so the driver-phone GPS *is* the ambulance position** on every map. Likewise, the **client's own phone GPS is the client position**. The real-time distance/ETA at request time is computed between these two live points. The web app never originates positions; it renders the same data relayed from the backend (Redis → WebSocket). This is deliberate: continuous, reliable GPS is far easier to obtain from React Native than from a browser. See [Section 4.6.6](#466-map-marker-iconography-labels--web-parity).

---

## 2. Actors (Roles)

| Role | Description |
|---|---|
| **Client** | Member of the public who requests ambulance services via mobile app or USSD |
| **Driver** | Ambulance driver who self-deploys at shift start and responds to dispatch assignments |
| **Hospital Admin** | Manages dispatch operations within one hospital/tenant; sees live map of all tenant ambulances |
| **Hospital Sysadmin** | Full technical admin within one tenant; has all Hospital Admin powers plus audit log access |
| **Fleet Manager** | Manages vehicles and driver deployments within one tenant; sees real-time fleet map scoped to their tenant |
| **Super Admin** | Platform-wide administrator; manages all tenants and has unrestricted access |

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
| UC-C7 | Cancel Request | Cancel a pending or accepted request before driver reaches scene |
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
| **UC-C18** | **Receive Admin Confirmation Notification** | **Receive FCM/SMS notification when the Hospital Admin accepts and confirms the dispatch request** |
| **UC-C19** | **Receive Driver Acceptance Notification** | **Receive FCM/SMS notification when the assigned driver accepts the assignment, including driver name and ETA** |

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
  │                    - Schedules 3-min escalation job       │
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

#### 4.2.1 Refined Real-Time Emergency Map & Confirmation Gating

> **Improvement (v2.3):** Defines exactly what each live map shows at the instant of an emergency, how the driver's action is gated on the admin decision, and how escalation fires at the admin stage as well as the driver stage.

**The mobile device is the locator.** The ambulance marker on every map (fleet, driver, admin, client) is driven by the **assigned driver's phone GPS** — once a driver self-deploys with a given plate, *that* ambulance's plate, model, and driver details are what appear on all maps, positioned by the driver-phone feed. The client marker on every map is driven by the **client's own phone GPS**, streamed live for the duration of the active request. The real-time distance/ETA shown at request time is computed between these two live points (driver phone ↔ client phone).

**At the instant the emergency is created (t = 0)** — the request fans out to the client, the tenant admin(s), and the system-identified **nearest** driver simultaneously:

| Screen | What appears immediately at t = 0 | Action buttons |
|---|---|---|
| **Client – Tracking** | Live map: own position (human marker) + "Locating your ambulance…" banner | — |
| **Hospital Admin – Request Alert** | Live map: client **human marker + client name & phone label** + all tenant ambulances as **car markers** + per-ambulance road distance/ETA overlay | **ACCEPT / DECLINE — ACTIVE immediately** |
| **Nearest Driver – Request Alert** | Live map: client **human marker + client name & phone label** + own **car marker** + road distance/ETA | **ACCEPT / DECLINE — VISIBLE but INACTIVE (greyed) until the admin accepts** |

**Gating rule.** The nearest driver sees the incoming emergency and the map at t = 0, but **cannot act until the Hospital Admin accepts**. The moment the admin accepts:
1. the client receives **Admin Confirmation (Step 1)**;
2. the driver's **ACCEPT / DECLINE buttons become active**;
3. when the driver then accepts, the client receives **Driver Confirmation (Step 2)** and the live route polyline is drawn (driver phone → client).

**Escalation triggers — whichever occurs first:**

| Stage | Trigger | System action |
|---|---|---|
| **Admin stage** | Admin **declines**, OR does not respond within the **admin acknowledgement window** | Backend re-ranks and routes the request to the next-nearest tenant/unit; the prior candidate is released |
| **Driver stage** | Driver **declines**, OR does not accept within the **3-min driver window** (after the admin accepted) | Backend re-ranks → next-nearest available driver notified with **fresh** `road_distance_km` and `eta_minutes` |
| **Overall SLA** | Total elapsed time exceeds the **10-min SLA** | `sla_violations` record created → hospital admin alerted (FCM + SMS + WebSocket) |

**Recommended timing budget.** All values are configurable; defaults are tuned to fit comfortably inside the 10-minute SLA while leaving room for several escalation hops:

| Timer | Emergency default | Non-emergency default | On expiry |
|---|---|---|---|
| **Admin acknowledgement window** | **30 seconds** | 5 minutes | Admin stage auto-escalates → re-rank to next-nearest tenant/unit |
| **Driver acceptance window** (per driver, after admin accepts) | **60 seconds** | 3 minutes | Driver stage escalates → next-nearest available driver, with fresh distance/ETA |
| **Inter-hop re-rank compute** | immediate (< 2 s) | immediate | Fresh `road_distance_km` / `eta_minutes` computed for the new candidate |
| **Overall SLA ceiling** | **10 minutes** | n/a (scheduled) | `sla_violations` record + admin FCM + SMS alert |

> **Why 30 s / 60 s for emergencies:** a monitored dispatch desk can realistically accept within 30 s; beyond that, every second of a non-responsive admin costs the patient, so the request auto-escalates rather than waiting. A 60 s per-driver window then permits roughly 5–6 escalation hops inside the 10-minute SLA. The audible alarm ([4.12](#412-notification-delivery-audible--haptic-alerting)) loops for the full window so the alert cannot be slept through. Non-emergency (scheduled) requests are not time-critical, so their windows relax to minutes. *(These emergency values supersede the generic "3-minute" escalation references elsewhere in this document, which apply to non-emergency/default flows.)*

> **Implementation note (spec vs. code):** the current `dispatchEngine` notifies the nearest driver *directly* at t = 0 and escalates only on driver non-response — the admin gate is effectively skipped for emergencies. The refined flow above re-introduces the admin gate **with an admin acknowledgement timer**, so a non-responsive admin escalates automatically instead of the request silently auto-dispatching or stalling. See [Gap G2](#11-identified-gaps--recommended-minimal-change-improvements).

#### Escalation Sub-Flow (driver does not respond within 3 minutes)

```
3-min BullMQ timer expires
      │
      ▼
assignment.status → escalated
      │
      ▼
Next closest available ambulance notified
(driver declined/notified for THIS request within the cooldown window are excluded)
road_distance_km and eta_minutes re-computed for new candidate
      │
      ▼
New 3-min escalation timer started
      │
  (continues until accepted or 10-min SLA exceeded)
      │
      ▼
SLA exceeded → sla_violations record created
              → hospital_admin alerted (FCM + WebSocket)
```

#### Admin-Stage Escalation Sub-Flow (admin declines or does not acknowledge in time)

```
Admin Acknowledgement Timer expires  (no accept/decline from any tenant admin)
   OR  admin explicitly declines
      │
      ▼
Admin stage marked timed-out / declined
      │
      ▼
Backend re-ranks remaining eligible units
(next-nearest tenant/ambulance) and re-issues the request
      │
      ▼
New admin acknowledgement timer started for the new candidate tenant
      │
  (continues until an admin accepts or 10-min SLA exceeded)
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

#### 4.5.1 Client Live Location Tracking (During Active Request)

> **Improvement (v2.3):** The client is **not** a static pin. From the moment an emergency is created until the trip is completed or cancelled, the client's mobile streams its GPS so the driver and admin always see the client's *current* position — the client may be walking toward the road, moving indoors, or in a moving vehicle.

| Client State | GPS Ping Interval | Sent To | Staleness Threshold | Notes |
|---|---|---|---|---|
| Active emergency / awaiting pickup | Every **10 seconds** | Redis → `client_moved` WebSocket fan-out → Driver + Admin maps | 60 s | Human marker + client name/phone label on driver & admin maps |
| In transit (patient on board) | **No client-phone ping needed** | — | — | Client position = the ambulance (driver phone) |
| Completed / cancelled | **Pinging stops** | — | — | Live client location purged; only the `scene_lat/lng` snapshot is retained on the trip record |

**Fallback chain** when the client's live GPS is unavailable (permission denied, indoors, no fix):
1. Last known client GPS (if still within the staleness window)
2. `scene_lat / scene_lng` captured at request submission
3. Registered `location` address (geocoded)
4. USSD / manual location-entry path

**Privacy (DPA 2019):** live client location is visible **only** to the assigned driver and the tenant hospital admin/sysadmin, **only** while the request is active, and is **not** retained after completion (only the original scene snapshot is kept for the trip record). See [Section 8](#8-system-security-mechanisms) and [Gap G7](#11-identified-gaps--recommended-minimal-change-improvements).

---

### 4.6 Real-Time Map Behaviour by Role

> **Improvement:** This section defines exactly what each role sees on their Google Map screen, what data overlays are present, and how the map data is delivered.

#### 4.6.1 Client — RequestTrackingScreen

| Map Element | Description |
|---|---|
| Client location marker | **Human marker at the client's live position**, streamed from the client's own phone (every 10 s while active); falls back to the `scene_lat`/`scene_lng` snapshot if the live fix is unavailable (see [4.5.1](#451-client-live-location-tracking-during-active-request)) |
| Ambulance marker | Live moving **car marker** for the assigned ambulance (= the driver's phone GPS), updated on every GPS ping (every 5 s en route), rotated to its `heading` |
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

#### 4.6.6 Map Marker Iconography, Labels & Web Parity

> **Improvement (v2.3):** Defines one consistent visual marker language across mobile and web, and clarifies how the web app sources location.

| Entity | Marker | Rotation | Info label / popup |
|---|---|---|---|
| **Ambulance** (= assigned driver's phone) | **Vehicle / car (ambulance) icon** | Rotates to the GPS `heading` (0–360°) to show direction of travel | Plate number; driver name; status colour (green = available, amber = en_route, red = on_scene/transporting, grey = offline); last-seen timestamp |
| **Client** (= client's phone) | **Human / person icon** | — | **Client name + phone number** (shown to the assigned driver & tenant admin at request time); tap-to-call |
| **Scene** (snapshot) | Red SOS pin | — | Emergency type; `ambulances_needed` |

**Web-app parity & location sourcing.** The web app offers the same role screens as mobile (client, driver, hospital admin, fleet manager, super admin) and renders the **same car/human markers**. However, the **authoritative GPS source is always the mobile device**:

- The web app does **not** originate ambulance or client positions; it **consumes** them from the backend (Redis → WebSocket `ambulance_moved` / `client_moved`), which in turn receives them from the mobile apps.
- A web-based client's browser geolocation may seed their *own* position, but the canonical client position used for dispatch and shown to the driver is the **client mobile feed relayed by the backend**.
- This split is intentional — see the *mobile device as the locator* principle in [Section 1.2](#12-core-design-principles). Continuous, reliable GPS is far easier from React Native than from a browser (which additionally requires a secure HTTPS context to expose geolocation at all).

> All driver, client, admin, fleet, and super-admin roles function on **both** web and mobile; only the *origin* of GPS differs (mobile = source, web = backend-relayed consumer).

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

### 4.12 Notification Delivery, Audible & Haptic Alerting

> **Improvement (v2.3):** Emergencies must alarm *audibly*, not just visually. A silent push is easily missed by a driver in a noisy ambulance or an admin away from the screen — and silence directly costs response time. This section defines the multi-layer alerting design and how sound and vibration are delivered on each platform.

**Delivery layers — every emergency event uses all that apply:**

| Layer | Driver | Admin | Client | Sound behaviour |
|---|:---:|:---:|:---:|---|
| FCM push (app backgrounded / quit) | ✅ | ✅ | ✅ | High-importance channel alarm sound |
| In-app real-time (WebSocket, app open) | ✅ | ✅ | ✅ | **Looping** in-app alarm until acknowledged |
| SMS fallback (push failed / USSD user) | ✅ | ✅ | ✅ | Device SMS tone |

**Audible / haptic design:**

- **Android:** a dedicated high-importance notification channel `ambulink_emergency` is **created at app startup** with a bundled alarm sound (`emergency.mp3` in `android/app/src/main/res/raw`), `IMPORTANCE_HIGH`/MAX, an urgent vibration pattern, and — for emergencies — DND-bypass and a **full-screen intent** so the alert appears over the lock screen.
- **iOS:** the backend FCM payload includes an `apns` block carrying a custom `aps.sound`. For true life-critical alerts, Apple **Critical Alerts** entitlement can be requested so the alarm sounds even on Silent/Do-Not-Disturb (requires Apple approval).
- **Foreground (app open):** the OS does not display FCM notifications in the foreground, so the app itself plays a **looping alarm + vibration** on receipt of an emergency (via FCM `onMessage` **or** a WebSocket dispatch event). The alarm loops until the user taps **ACCEPT / DECLINE** (driver) or opens the request (admin), or until the acknowledgement window ([4.2.1](#421-refined-real-time-emergency-map--confirmation-gating)) expires.
- **Web (admin dashboard / driver console):** a looping alarm plays via the Web Audio API on a new-emergency WebSocket event and stops on acknowledge. Because browsers block autoplay until a user gesture, the operator clicks an **"Enable sound alerts"** toggle once per session to arm audio.
- **Client:** a distinct, gentler tone marks status milestones (admin confirmed / driver accepted / arrived) — not the urgent alarm pattern used for dispatch.

**Implementation & dependency impact (minimal change, existing stack).** "Sound" is really five separate jobs; only **one** of them genuinely needs a new dependency:

| Piece | New dependency? | What it uses |
|---|---|---|
| Web dashboards (admin/driver console alarm) | ❌ None | Browser-native Web Audio / `<audio loop>` |
| Backend iOS sound (`apns` block) | ❌ None | Payload field + a sound file bundled in the iOS app (Xcode) |
| Android background-push channel sound | ⚠️ Optional | The `ambulink_emergency` channel can be created in **native Android code** (~15 lines of Kotlin in `MainApplication`) with no npm dependency, or via a library |
| Vibration / haptics (in-app) | ❌ None | React Native's built-in `Vibration` API |
| **Looping alarm sound while the app is OPEN** (foreground + WebSocket events) | ✅ **Yes** | React Native has no built-in audio playback — needs a library **or** hand-written native code |

So the truly minimal path adds **exactly one mobile dependency**, recommended **`@notifee/react-native`** (alongside the existing `@react-native-firebase/messaging`), because it covers four pieces at once: Android channel creation, custom sound, looping, full-screen-over-lock-screen intent, and foreground display-with-sound. A lighter alternative is `react-native-sound` (playback only — you would then still hand-write the Android channel native code).

**Zero-new-dependency alternative:** every piece except the in-app foreground/WebSocket sound can already be done with no new package. The foreground alarm can also avoid the dependency by writing ~30–50 lines of native code (Android channel in Kotlin + a small native sound module in Kotlin and Swift/Obj-C) — no npm package, but more custom native code to maintain.

**Backend & web are unaffected by the dependency question:** the `apns` block + `sound`/`criticality` field on the FCM payload and the Web Audio helper on the dashboards require **no new infrastructure and no new package** on their side.

> **Current state:** the backend already requests `sound: 'default'` on the `ambulink_emergency` Android channel, but the mobile app never *creates* that channel (so on Android 8+ the payload sound is unreliable), sends no `apns` sound for iOS, and plays nothing in the foreground, on WebSocket events, or on the web dashboards. See [Gap G13](#11-identified-gaps--recommended-minimal-change-improvements).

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
| accuracy_m | decimal | No | Rejected if > 50 m |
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

### 5.11 Client Live Location Update (Client → Redis, during active request)

> **Improvement (v2.3):** Mirrors the driver GPS update ([5.4](#54-gps-location-update-driver--redis)) but is sourced from the **client's** phone and only streamed while the client's request is active. Fanned out via the `client_moved` WebSocket event to the assigned driver and tenant admin maps.

| Field | Type | Required | Validation / Notes |
|---|---|---|---|
| request_id | integer | Yes | The active request this position belongs to |
| lat | decimal(10,7) | Yes | Valid latitude (-90 to 90) |
| lng | decimal(10,7) | Yes | Valid longitude (-180 to 180) |
| accuracy_m | decimal | No | Coarse fixes accepted (client may be indoors); used to show an accuracy halo |
| timestamp | ISO-8601 | Yes | Checked against the 60 s client staleness threshold |
| heading | integer | No | 0–360; optional, for moving clients |

> **Retention:** purged on request completion/cancellation; only the original `scene_lat`/`scene_lng` snapshot is kept (see [4.5.1](#451-client-live-location-tracking-during-active-request) and [Gap G7](#11-identified-gaps--recommended-minimal-change-improvements)).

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
| View client live location (active request only) | 🔒 | 🔒† | ✅ | ✅ | ❌ | ✅ |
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
*† Driver can only view the client's live location for the request currently assigned to them, and only while it is active; it is purged on completion (see [4.5.1](#451-client-live-location-tracking-during-active-request)).*

---

## 7. Background System Workers

| Worker | Trigger | Function |
|---|---|---|
| **Escalation Worker** | BullMQ job after 3-min timer | If driver has not accepted, marks assignment as escalated and notifies next closest available driver with fresh `road_distance_km` and `eta_minutes` |
| **Delay Monitor Worker** | Periodic cron | Detects en_route trips taking significantly longer than the `eta_minutes` computed at dispatch; alerts hospital admin |
| **Booking Reminder Worker** | Scheduled (before pickup_at) | Sends FCM/SMS reminders to client and driver before non-emergency pickup time |
| **Health Check Worker** | Periodic cron | Monitors fleet for low fuel (<20%), expired insurance, offline ambulances, overdue maintenance; pushes fleet health alerts |
| **GPS Staleness Worker** | Periodic (every 60 s) | Scans Redis GPS keys; flags any key older than its state-threshold as stale; removes stale ambulances from the dispatch engine's eligible pool and updates their map marker to show "Last seen X min ago" |
| **Retry Worker** | On notification failure | Retries failed FCM or SMS notifications with exponential back-off |
| **Cleanup Worker** | Daily cron | Archives expired OTPs, stale Redis keys, and completed session tokens |
| **Report Worker** | Scheduled | Pre-aggregates driver stats into `driver_stats_cache` table for fast report queries |
| **Escalation Manager** | Per assignment | Schedules BullMQ escalation job when assignment is created; cancels it immediately when driver accepts |
| **Admin Acknowledgement Timer** | BullMQ job at request creation | If no tenant admin accepts/declines within the **admin acknowledgement window** (default **30 s** emergency, 5 min scheduled), marks the admin stage as timed-out and triggers a re-rank to the next-nearest tenant/unit; cancelled the instant an admin acts. Mirrors the driver-stage escalation timer ([4.2.1](#421-refined-real-time-emergency-map--confirmation-gating), [Gap G2](#11-identified-gaps--recommended-minimal-change-improvements)) |
| **WebSocket Fan-out Worker** | On GPS ping receipt | Broadcasts position updates to all active WebSocket subscribers for the relevant `tenant_id`: **`ambulance_moved`** (driver phone → Fleet Map, Client Tracking, Admin Dashboard) and **`client_moved`** (client phone → assigned driver + tenant admin maps, while the request is active) |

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
| GPS validation | Accuracy threshold: > 50 m rejected; speed threshold: > 180 km/h flagged; staleness thresholds: state-dependent (see Section 4.5) |
| Dispatch collision guard | Redis per-ambulance distributed lock acquired before creating `dispatch_assignment`; prevents double-dispatching |
| Medical data access guard | Accessing client medical data generates an audit log entry including actor, timestamp, and the `request_id` it was accessed for |
| Live location minimisation | The client's continuously-streamed live GPS ([4.5.1](#451-client-live-location-tracking-during-active-request)) is visible **only** to the assigned driver and the tenant hospital admin/sysadmin, **only** while the request is active, and is **purged** at completion/cancellation — only the original `scene_lat`/`scene_lng` snapshot is retained (DPA 2019 data-minimisation) |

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

## 11. Identified Gaps & Recommended Minimal-Change Improvements

> This section records weaknesses found in the v2.3 review that can be closed **without any major technology change** — i.e. by reusing the existing Node.js + Express + MySQL + Redis + WebSocket + FCM stack with additive logic, configuration thresholds, reused real-time events (`ambulance_moved`, `client_moved`), and front-end changes only. Each gap is cross-referenced from the relevant section above.

| ID | Weakness | Why it matters | Minimal-change fix (same stack) |
|---|---|---|---|
| **G1** | **Client was modelled as a static pin** ([4.6.1](#461-client--requesttrackingscreen) originally fixed the marker at the request-time `scene_lat/lng`). | A client may walk to the road, move indoors, or be in a moving vehicle; the driver navigates to a stale point. | Stream the client's phone GPS during the active request over the **already-existing `client_moved` WebSocket** + `updateClientPosition` store. Added as [4.5.1](#451-client-live-location-tracking-during-active-request) / [5.11](#511-client-live-location-update-client--redis-during-active-request). |
| **G2** | **Admin gate is ambiguous and contradicts the code.** Spec said admin-first; `dispatchEngine` auto-notifies the driver at t=0; neither defines an *admin-response timeout*. | A non-responsive admin either silently blocks dispatch or is bypassed entirely, with no defined recovery. | Add an **Admin Acknowledgement Timer** (BullMQ, like the 3-min driver timer). Gate driver buttons inactive until admin accepts; escalate on admin decline **or** timeout. See [4.2.1](#421-refined-real-time-emergency-map--confirmation-gating) + [Section 7](#7-background-system-workers). |
| **G3** | **No request prioritisation / "one at a time" handling.** The queue ([4.7](#47-admin-dispatch-management-workflow)) has no ordering rule. | With concurrent emergencies, FIFO can serve a minor case ahead of a cardiac arrest. | Order the queue by `emergency_type` severity, then wait time; surface one "active review" at a time. Query + UI change only. |
| **G4** | **ETA refresh strategy undefined.** [4.6.1](#461-client--requesttrackingscreen) re-draws the route "on each GPS update" (every 5 s). | Calling the Directions API every 5 s per active trip burns API quota and cost. | Recompute road ETA only every ~30 s or every ~300 m moved; **interpolate** the countdown between calls. Config values, no new tech. |
| **G5** | **No driver-fairness / decline cooldown.** Re-rank can immediately re-notify a driver who just declined. | Annoys drivers and wastes escalation cycles. | Maintain a per-request Redis set of declined/recently-notified drivers and exclude them during re-rank (now noted in the escalation sub-flow). |
| **G6** | **Client-side stale-GPS state missing.** Staleness is handled for the ambulance on the fleet map but not on the client tracking screen. | The client sees a frozen ambulance with no explanation; trust erodes. | Reuse the staleness threshold; show an "Updating location… / Last seen Xs ago" banner on the client tracking map. Front-end only. |
| **G7** | **Live client location had no privacy scope.** DPA 2019 covered medical data, but continuous client GPS was ungoverned. | New continuous-tracking personal data with no visibility/retention rule. | Scope visibility to assigned driver + tenant admin, only while active, **purge** at completion. Added to [Section 8](#8-system-security-mechanisms) + [4.5.1](#451-client-live-location-tracking-during-active-request). |
| **G8** | **GPS/permission fallback for app SOS undefined.** USSD has manual entry; app SOS assumed a clean fix. | Indoor / permission-denied clients cannot be located. | Define a fallback chain: last-known → scene snapshot → registered address (geocoded) → manual pin-drop. Logic only — added to [4.5.1](#451-client-live-location-tracking-during-active-request). |
| **G9** | **Web location sourcing was undocumented.** [Section 9](#9-mobile-app-screen-map) is mobile-only; nothing stated that the web consumes backend-relayed location. | Confusion over where positions originate (and why browser geolocation behaves differently). | Documented the *mobile = source, web = consumer* split in [1.2](#12-core-design-principles) and [4.6.6](#466-map-marker-iconography-labels--web-parity). |
| **G10** | **Marker iconography was unspecified** ("colour-coded markers" only). | The car/human-icon + name/phone-label requirement was not captured anywhere. | Specified vehicle icon (rotates by `heading`) for ambulance and person icon for client, with name/phone label + tap-to-call. See [4.6.6](#466-map-marker-iconography-labels--web-parity). |
| **G11** | **Missed-FCM stall.** If the driver's phone misses the push, the assignment waits for the timer. | Slower dispatch when a notification is dropped. | On app foreground/reconnect, pull any pending assignment (`GET /requests/mine/pending`). Reuses existing reconnect logic. |
| **G12** | **Multi-unit (`ambulances_needed > 1`) map behaviour is light.** The coordination panel exists, but per-unit map/distance for a multi-ambulance scene is not defined. | Coordinators cannot clearly see all assigned units alongside the one client. | Render N car markers + 1 human marker; list distance/ETA per assigned unit. Front-end + existing data. |
| **G13** | **No reliable audible / haptic alarm.** The backend requests an Android sound, but the app never creates the `ambulink_emergency` channel (Android 8+ ignores the payload sound), there is no iOS `apns` sound, and nothing sounds in the foreground, on WebSocket events, or on the web dashboards. | A silent emergency alert is easily missed by a driver in a noisy ambulance or an admin away from the desk — directly costing response time. | Add `@notifee/react-native` to create a high-importance channel with a bundled **looping** alarm + vibration + full-screen intent; add an `apns` sound block to the backend payload; play a looping in-app alarm on foreground/WebSocket emergencies (stops on accept/decline); arm a Web Audio alarm on the web dashboards. **Dependency impact:** only the in-app foreground/WebSocket sound needs a new package (one mobile dependency); web, iOS payload, vibration, and the Android channel need none — see the dependency table in [4.12](#412-notification-delivery-audible--haptic-alerting). |

> **Scope statement:** none of G1–G12 requires new infrastructure. They are additive backend logic, configurable thresholds, reuse of existing WebSocket events, and UI work on the stack AMBULINK already runs (React Native, Node/Express, MySQL, Redis, WebSockets, FCM, Google Maps).

---

*Document generated from codebase analysis of AMBULINK — updated to v2.3, June 2026*
*Group 15 — Gulu University Capstone Project — Supervisor: Mr. Patrick Okot*
