# AMBULINK — IoT-Based Intelligent Ambulance Dispatch & Coordination System
## System Development Document v2.3

| Field | Details |
|---|---|
| **Version** | 2.3 (Improved Edition) |
| **Document Type** | System Development Document & Project Proposal |
| **Prepared By** | Group 15 — Gulu University, Faculty of ICT |
| **Supervisor** | Mr. Patrick Okot |
| **Date** | April 2026 |
| **Registration Context** | 23/U/3568/GIM |
| **Target Deployment** | Gulu City & Northern Uganda Region |

> **CONFIDENTIAL — ACADEMIC PROJECT DOCUMENT**

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement](#2-problem-statement)
3. [Project Objectives](#3-project-objectives)
4. [Scope of the System](#4-scope-of-the-system)
5. [System Architecture Overview](#5-system-architecture-overview)
6. [Technology Stack](#6-technology-stack)
   - 6.5 [Cost Analysis & Zero-Cost Development Strategy](#65-cost-analysis--zero-cost-development-strategy)
7. [User Roles & Access Control](#7-user-roles--access-control)
8. [Functional Requirements](#8-functional-requirements)
9. [Non-Functional Requirements](#9-non-functional-requirements)
10. [Use Case Descriptions](#10-use-case-descriptions)
11. [System Workflow & Business Logic](#11-system-workflow--business-logic)
12. [Database Design](#12-database-design)
13. [API Design](#13-api-design)
14. [Mobile Application Design](#14-mobile-application-design)
15. [Web Application Design](#15-web-application-design)
16. [Security Design](#16-security-design)
17. [Real-Time Communication Design](#17-real-time-communication-design)
18. [Risk Assessment & Mitigation](#18-risk-assessment--mitigation)
19. [Implementation Roadmap](#19-implementation-roadmap)
20. [Testing Strategy](#20-testing-strategy)
21. [Deployment & Infrastructure](#21-deployment--infrastructure)
22. [System Constraints & Assumptions](#22-system-constraints--assumptions)
23. [Conclusion](#23-conclusion)

---

## 1. Executive Summary

AMBULINK is a multi-tenant, IoT-integrated ambulance dispatch and coordination platform engineered to address critical failures in emergency medical response across regions with fragmented, phone-based ambulance systems. The platform unifies multiple hospitals and independent ambulance service providers under a single coordinated system, without removing any provider's operational autonomy.

The system resolves three core failures that cost lives in emergency scenarios:

- **Delayed dispatch** caused by manual telephone coordination and lack of real-time ambulance visibility.
- **Duplicate deployment** — multiple ambulances arriving at the same scene simultaneously, wasting scarce resources.
- **No coordination across service providers** — each hospital dispatches independently with no awareness of others in the same area.

AMBULINK replaces these failures with an intelligent, GPS-driven, automated dispatch engine that identifies the nearest available ambulance within seconds, routes the request through a structured admin-approval workflow, locks accepted requests to prevent duplication, and automatically escalates unanswered requests every three minutes until a unit confirms en route.

The platform operates through a single cross-platform mobile application serving clients, drivers, dispatchers, hospital administrators, system admins, and the super admin — with role-adaptive interfaces — and a web application for clients (non-emergency portal), fleet managers, dispatchers, administrators, report analysts, and executive roles.

### System at a Glance

| Component | Technology |
|---|---|
| **Platform** | Mobile App (React Native) + Web App (React.js) |
| **Backend** | Node.js / Express.js REST API (versioned: `/api/v1/`) |
| **Databases** | MySQL 8.x (structured) + Firebase RTDB (live GPS) + Redis 7.x (dispatch cache) |
| **Notifications** | Firebase Cloud Messaging (FCM) |
| **Maps & Routing** | Google Maps Platform (Distance Matrix API + Navigation) |
| **Multi-Tenant** | Yes — each provider operates in full data isolation |
| **Dispatch Model** | Nearest-first with automated 3-minute escalation rounds |
| **Resilience** | PM2 cluster mode + Redis persistence + Firebase fallback |
| **User Roles** | 8 roles: Client, Dispatcher, Driver, Fleet Manager, Report Analyst, Hospital Admin, Hospital Sys Admin, Super Admin |
| **Non-Emergency Access** | Mobile App + Web App (Clients and Dispatchers) |

---

## 2. Problem Statement

Emergency medical response in Northern Uganda and similar regions faces systemic inefficiencies that directly increase patient mortality and morbidity. The following problems have been identified through observation and stakeholder consultation:

| # | Problem | Root Cause | Impact |
|---|---|---|---|
| 1 | Delayed ambulance dispatch | Manual phone-based coordination; no real-time ambulance location data | Critical delay in life-threatening emergencies |
| 2 | Duplicate ambulance deployment | No shared dispatch state between providers; each dispatches independently | Wasted vehicles, driver time, and fuel |
| 3 | No client visibility | Clients have no way to track ambulance ETA after requesting | Anxiety; repeat calls; miscommunication |
| 4 | No cross-provider coordination | Hospitals operate in isolation with no awareness of each other's dispatches | Collisions; inefficient resource use across the region |
| 5 | No digital non-emergency booking | Normal ambulance requests handled informally via phone | Scheduling conflicts; poor service records |
| 6 | Weak audit trails | No structured record of dispatch events, response times, or outcomes | No accountability; no performance analysis |
| 7 | Fleet invisibility | Fleet managers and hospital admins have no live view of ambulance positions | Reactive management; no optimization possible |
| 8 | No multi-provider escalation | If one hospital cannot respond, no automatic transfer to another | Patients left without service when one provider is overwhelmed |

AMBULINK eliminates each of these problems through a technology-driven, multi-stakeholder coordination platform with clearly defined workflows and automated fallbacks.

---

## 3. Project Objectives

### 3.1 Primary Objectives

1. Develop a real-time ambulance dispatch system that reduces emergency response times through GPS-based nearest-ambulance identification and automated notifications.
2. Eliminate duplicate ambulance deployments through a centralized, atomic request-locking mechanism enforced at both the Redis cache and MySQL database layers.
3. Provide live ambulance tracking dashboards for fleet managers and hospital administrators via Google Maps integration.
4. Support multi-tenant architecture enabling multiple hospitals and independent ambulance providers to operate on a single platform with full data isolation.
5. Automate request escalation when an administrator fails to respond within the defined timeout, ensuring no request goes unserviced.

### 3.2 Secondary Objectives

1. Enable clients to place, track, and manage non-emergency ambulance bookings digitally with service providers of their choice.
2. Provide comprehensive, immutable audit logs of all dispatch events and account changes for accountability and performance analysis.
3. Deliver role-specific interfaces with contextually appropriate information for each of the eight user roles, including a Dispatcher role for call-center operators and a Report Analyst role for compliance and performance monitoring.
4. Implement a secure, scalable backend that supports growth in registered providers, ambulances, and concurrent dispatches.
5. Support requests for multiple simultaneous ambulances from a single event, enabling coordinated response to mass casualty incidents.

---

## 4. Scope of the System

### IN SCOPE — Version 1.0

- Client registration, login, and ambulance request management (emergency via mobile; non-emergency via **both mobile and web**)
- **Client non-emergency web portal** — provider browsing, booking form with map, booking management, messaging, live tracking
- Driver mobile app with real-time routing, request acceptance, and milestone status updates
- **Dispatcher (Call Center Agent) role** — mobile + web; places emergency/non-emergency requests on behalf of callers
- Hospital administrator mobile + web dashboards (request approval, staff management)
- Fleet manager web dashboard with live ambulance map and deployment status
- Hospital system admin controls for per-provider configuration
- **Report Analyst role** — web-only read-only access to reports, analytics, and audit logs
- Super admin console for system-wide oversight and management
- Real-time ambulance location tracking via device GPS + Firebase
- Automated dispatch engine with nearest-ambulance calculation
- Round-robin escalation with 3-minute timer and Bull queue
- Atomic dispatch locking to prevent duplicate deployment
- Support for multiple simultaneous ambulances per request
- Breakdown reporting and re-dispatch workflow
- Comprehensive audit logging of all system events
- Non-emergency booking with in-app and web messaging
- Push notifications via Firebase Cloud Messaging (FCM)
- API versioning (`/api/v1/`) for future compatibility
- Health check endpoints for monitoring and uptime verification

### OUT OF SCOPE — Version 1.0

- Payment gateway integration (planned Version 2.0)
- Integration with government emergency call centers (112/999)
- Electronic patient health records or medical data management
- Ambulance preventive maintenance scheduling
- AI-based demand prediction or surge modeling
- Insurance claim processing
- iOS app support (Android-first; iOS in Version 1.1)
- Offline-first dispatch capability (internet connectivity required)
- Hardware GPS device integration (phone GPS only in V1.0)
- Voice/call dispatch backup system

---

## 5. System Architecture Overview

### 5.1 Architectural Approach

AMBULINK follows a layered, service-oriented architecture that separates client interfaces, business logic, and data persistence into clearly defined layers. The architecture is designed for real-time responsiveness, horizontal scalability, and fault tolerance.

```
┌─────────────────────────────────────────────────────────────────────┐
│                          CLIENT LAYER                               │
│  Mobile App (React Native Expo)      Web App (React.js + Vite)     │
│  Clients │ Drivers │ Admins          Admins │ Fleet │ Super Admin   │
└────────────────────┬────────────────────────────────────────────────┘
                     │  HTTPS (TLS 1.2+) / WebSocket / Firebase SDK
┌────────────────────▼────────────────────────────────────────────────┐
│                       API GATEWAY LAYER                             │
│         Node.js / Express.js REST API  — /api/v1/                  │
│  JWT Auth │ Rate Limiting │ Joi Validation │ Winston Logging        │
│  Tenant Guard (provider_id enforcement)                             │
└────────────────────┬────────────────────────────────────────────────┘
                     │
       ┌─────────────┼──────────────────┬───────────────┐
       ▼             ▼                  ▼               ▼
┌────────────┐ ┌──────────┐ ┌─────────────────┐ ┌──────────────┐
│  MySQL 8.x │ │ Redis 7.x│ │    Firebase     │ │  Bull Queue  │
│ Structured │ │GPS Cache │ │  RTDB + FCM     │ │ (Redis-backed│
│    Data    │ │Dispatch  │ │ Live Location   │ │  escalation) │
│Transactions│ │Locks     │ │ Push Notifs     │ │  Dead-letter │
└────────────┘ │Sessions  │ └─────────────────┘ │  queue       │
               └──────────┘                     └──────────────┘
                     │
       ┌─────────────┴──────────────┐
       ▼                            ▼
┌─────────────────┐        ┌────────────────────┐
│ GPS Sync Worker │        │  Health Check API  │
│ (Firebase→Redis │        │  /api/v1/health    │
│  every 5s)      │        │  /api/v1/ready     │
└─────────────────┘        └────────────────────┘
```

### 5.2 Architecture Decision Log

| Component | Technology | Rationale |
|---|---|---|
| Structured data | MySQL 8.x | Relational integrity for users, requests, assignments, and audit logs; transactional safety for dispatch locking |
| Real-time GPS streaming | Firebase Realtime DB | Sub-second synchronization; ideal for high-frequency location updates from many drivers simultaneously |
| Push notifications | Firebase Cloud Messaging | Cross-platform (Android/iOS); reliable delivery; supports background notifications |
| Dispatch cache & locking | Redis 7.x | In-memory speed for nearest-ambulance calculation; SETNX atomic lock prevents race conditions |
| Escalation timers | Bull (Redis-backed queue) | Reliable delayed jobs with retry logic and dead-letter queue; cancellable when admin accepts before timeout |
| API runtime | Node.js + Express.js | Non-blocking I/O ideal for concurrent real-time connections; large ecosystem |
| Mobile app | React Native (Expo) | Single codebase for Android and iOS; native performance; Google Maps integration available |
| Web app | React.js + Vite | Component-based; fast HMR in development; compatible with Google Maps JS API |
| Maps & routing | Google Maps Platform | Distance Matrix API for nearest-ambulance calculation; Navigation SDK for driver routing |
| Process manager | PM2 (cluster mode) | Auto-restart on crash; multi-core CPU utilization; zero-downtime reload |
| API versioning | `/api/v1/` prefix | Allows future API breaking changes without affecting existing clients |

### 5.3 Multi-Tenancy Architecture

Each service provider (hospital or independent ambulance company) is an isolated tenant. All queries to shared tables include mandatory `provider_id` filtering enforced at the ORM and API middleware levels. A provider's administrators, drivers, fleet managers, and ambulances are never visible to another provider. The Super Admin is the sole role with cross-tenant access.

**Tenant Isolation Guarantee**

Every API route that returns provider-specific data passes through a `tenantGuard` middleware that:

1. Extracts the authenticated user's `provider_id` from the JWT payload.
2. Appends `WHERE provider_id = :pid` to every relevant query.
3. Returns HTTP `403 Forbidden` if a request attempts to access another tenant's resource by ID.

This is enforced at the middleware layer — not left to individual controller implementations.

### 5.4 Dispatch Pre-Filter Optimization

Before calling the Google Maps Distance Matrix API (which bills per element), the dispatch engine applies a **bounding box pre-filter** on ambulance coordinates stored in Redis:

```
Given client location (lat, lng) and search radius R km:
  minLat = lat - (R / 111.0)
  maxLat = lat + (R / 111.0)
  minLng = lng - (R / (111.0 * cos(lat)))
  maxLng = lng + (R / (111.0 * cos(lat)))

Filter Redis ambulance snapshots to those within the bounding box.
Only these filtered ambulances are passed to Distance Matrix API.
```

This reduces Distance Matrix API calls by 60–80% in sparse deployment areas, cutting operational costs significantly. The initial radius is 50 km, expanding by 25 km per escalation round if fewer than N ambulances are found.

---

## 6. Technology Stack

### 6.1 Backend

| Component | Technology | Version | Purpose |
|---|---|---|---|
| Runtime | Node.js | v20 LTS | Server-side JS execution; event-driven I/O |
| API Framework | Express.js | v4.x | RESTful routing, middleware, request lifecycle |
| ORM | Sequelize | v6.x | MySQL query management with migrations and connection pooling |
| Real-time events | Socket.IO | v4.x | Bidirectional WebSocket for dashboard updates |
| Auth tokens | JSON Web Tokens (JWT) | jsonwebtoken v9 | Stateless authentication; RS256 signed; role claims in payload |
| Password hashing | bcrypt | v5.x | Password hashing, cost factor 12 |
| Job queue | Bull | v4.x | Redis-backed delayed jobs with dead-letter queue for escalation timers |
| Validation | Joi | v17.x | Schema-based request body validation |
| Rate limiting | express-rate-limit | v7.x | Per-endpoint request throttling |
| Logging | Winston + Morgan | — | Structured server logs and HTTP request logs |
| Process manager | PM2 | v5.x | Cluster mode; auto-restart; zero-downtime reload |
| Circuit breaker | opossum | v8.x | Wraps Firebase and Google Maps calls; prevents cascade failures |
| DB connection pool | Sequelize (built-in) | — | Pool size: min 5, max 20; connection reuse across requests |

### 6.2 Databases

| Store | Technology | Role |
|---|---|---|
| Primary DB | MySQL 8.x | All structured persistent data: users, providers, dispatch requests, assignments, audit logs, ambulances |
| Cache / Lock | Redis 7.x | GPS coordinate snapshots, dispatch lock keys (SETNX), Bull job references, session tokens |
| Real-time DB | Firebase Realtime DB | Live ambulance GPS streams from driver apps; dispatch notification state |
| Push service | Firebase Cloud Messaging | Mobile push notifications for all critical dispatch and account events |

### 6.3 Mobile Application

| Component | Technology | Notes |
|---|---|---|
| Framework | React Native (Expo managed) | Managed workflow for rapid development; EAS Build for production APKs |
| Maps | React Native Maps + Google Maps SDK | Ambulance tracking, client location display, driver navigation |
| State management | Redux Toolkit + RTK Query | Global state for auth, dispatch status, live ambulance positions; cached API responses |
| Navigation | React Navigation v6 | Stack + tab navigator; role-based screen access |
| Firebase | @react-native-firebase/app | Auth, Realtime DB subscription, FCM push token registration |
| Real-time events | Socket.IO client | Live request status updates from the Node.js backend |
| Background GPS | expo-location + background task | GPS publishing continues when app is minimized |
| HTTP client | Axios | REST API calls with interceptors for JWT refresh and retry logic |

### 6.4 Web Application

| Component | Technology | Notes |
|---|---|---|
| Framework | React.js 18 + Vite | Fast bundling; component-based architecture |
| Maps | Google Maps JavaScript API | Live fleet map with ambulance markers and routes |
| State management | Redux Toolkit + RTK Query | Consistent state; automatic cache invalidation on dispatch updates |
| UI library | Tailwind CSS + shadcn/ui | Utility-first styling; pre-built accessible components |
| Charts | Recharts | Analytics dashboards — response times, dispatch volumes |
| Real-time | Socket.IO client + Firebase SDK | Live ambulance position updates without polling |
| HTTP client | Axios | REST calls with JWT interceptors |
| Table/export | TanStack Table + xlsx.js | Sortable, filterable data tables with CSV/Excel export |

### 6.5 Cost Analysis & Zero-Cost Development Strategy

A thorough analysis of every technology in the stack was conducted to determine which components can be used for free throughout the entire development and testing phase, and which require payment or a billing account before they can be used at all. The goal is for the team to reach full functional completeness — every role, every dispatch flow, every GPS update, every notification — without spending money until the day the system is deployed for real use.

#### 6.5.1 Component Cost Classification

| Component | Development & Testing Cost | Production Cost | Notes |
|---|---|---|---|
| Node.js, Express.js, Sequelize, Bull, Joi, bcrypt, JWT, Winston, PM2, opossum | ✅ Free | ✅ Free | Open source npm packages; no limits |
| MySQL 8.x | ✅ Free | ✅ Free | Community Edition; XAMPP already installed |
| Redis 7.x | ✅ Free | ✅ Free | Open source; self-hosted on dev machine |
| Socket.IO | ✅ Free | ✅ Free | Open source; self-hosted |
| React Native + Expo Go | ✅ Free | ✅ Free | Expo Go app for testing; no build needed |
| React.js + Vite + Tailwind + shadcn/ui + Recharts + TanStack Table | ✅ Free | ✅ Free | All open source |
| Redux Toolkit, Axios, React Navigation | ✅ Free | ✅ Free | Open source npm packages |
| Jest, Supertest, k6 (load testing) | ✅ Free | ✅ Free | Open source test tools |
| Firebase Realtime DB + FCM | ✅ Free (Spark plan + local emulator) | ✅ Free (Spark plan) / 💰 Blaze at scale | Free tier covers dev team; emulator covers load tests |
| Expo EAS Build (APK generation) | ✅ Free (30 builds/month) | ✅ Free (30 builds/month) | Sufficient for academic project |
| **Google Maps Platform** | 🚫 **Requires billing account + card** | 💰 Billed after $200/month credit | Blocked without a card even on free tier |
| **SMS OTP Gateway** | ✅ Free (Sandbox / mock) | 💰 ~UGX 55–80 per SMS | Africa's Talking Sandbox is free for dev |
| Staging server | ✅ Free (localhost + ngrok) | 💰 Depends on hosting choice | Oracle Cloud Free Tier is permanently free |

#### 6.5.2 Firebase — Free Tier Limits & Emulator Strategy

Firebase's **Spark (free) plan** is sufficient for functional development and team testing. The limits are:

| Firebase Resource | Free Limit | AMBULINK Usage | Assessment |
|---|---|---|---|
| Realtime DB simultaneous connections | 100 max | Dev team of 5–10 people | ✅ Safe |
| Realtime DB storage | 1 GB | GPS data for dev testing | ✅ Safe |
| Realtime DB downloads | 10 GB / month | Dev and functional testing | ✅ Safe |
| Firebase Cloud Messaging | Unlimited | All FCM notifications | ✅ Always free |

**The load test problem:** The performance test specification (Section 20.4) requires 200 simultaneous driver GPS updates per second. Running this against a real Firebase Spark account would exceed the 100-connection limit and cause Firebase to reject connections — not because the code is wrong, but because of the free tier ceiling.

**Solution — Firebase Local Emulator Suite:**

The Firebase Local Emulator runs entirely on the developer's machine. It has no connection limits, no data caps, no charges, and no Firebase account needed. It is the correct tool for load testing the GPS pipeline.

```bash
# Install Firebase CLI (free)
npm install -g firebase-tools

# Start emulators locally (no internet needed, no charges)
firebase emulators:start --only database,auth

# Configure the app to point to emulator in test mode
# In Node.js backend:
if (process.env.NODE_ENV === 'test') {
  admin.database().useEmulator('localhost', 9000)
}
# In React Native driver app:
if (__DEV__) {
  firebase.database().useEmulator('localhost', 9000)
}
```

Use the emulator for all load tests and automated integration tests. Use the real Firebase Spark account only for functional testing with the actual development team's devices.

#### 6.5.3 Google Maps Platform — The Critical Blocker & Free Alternatives

Google Maps Platform is the most significant cost blocker in the stack. Even accessing the free $200/month credit requires a valid credit or debit card linked to a Google billing account. Without this, the APIs cannot be enabled at all. Additionally, the load test (500 concurrent dispatches) could consume a substantial portion of the monthly credit in a single run.

**Distance Matrix API cost risk at load test:**

```
500 concurrent dispatches × ~10 ambulances per dispatch (after bounding box filter)
= 5,000 Distance Matrix elements per load test run

At $5 per 1,000 elements → $25 per load test run
Monthly free credit = $200 → only 8 full load test runs before charges begin
```

**Free replacements for development — no card, no billing account:**

**Replacement 1 — OpenRouteService (Distance Matrix)**

OpenRouteService is a free, open-source routing engine that provides road-distance matrix calculations using real OpenStreetMap road data. It can run entirely on the developer's own machine with no request limits.

```bash
# Download Uganda OSM road data (free, ~50 MB)
# From: https://download.geofabrik.de/africa/uganda-latest.osm.pbf

# Self-host OpenRouteService via Docker (completely free, unlimited requests)
docker run -dt --name ors-app \
  -p 8080:8082 \
  -v "${PWD}/ors-data:/home/ors/files" \
  -e ORS_GRAPHS_PATH=/home/ors/graphs \
  openrouteservice/openrouteservice:latest

# The Distance Matrix endpoint becomes:
# http://localhost:8080/ors/v2/matrix/driving-car
# Request/response format is compatible with a thin adapter layer
```

The distance service in the dispatch engine is isolated behind a `calculateRoadDistances(origin, destinations)` function. During development, this function calls the local OpenRouteService instance. At production deployment, the same function is pointed at the Google Maps Distance Matrix API by changing one environment variable.

```javascript
// distanceService.js — provider-agnostic abstraction
const provider = process.env.DISTANCE_PROVIDER  // 'openrouteservice' | 'google'

async function calculateRoadDistances(origin, destinations) {
  if (provider === 'openrouteservice') {
    return callOpenRouteService(origin, destinations)  // localhost:8080
  }
  return callGoogleDistanceMatrix(origin, destinations)  // production
}
```

**Replacement 2 — Leaflet.js + OpenStreetMap (Web Map)**

The web dashboard (fleet map, live ambulance tracking) uses Google Maps JavaScript API. During development this is replaced with Leaflet.js — a free, open-source map library — rendering tiles from OpenStreetMap servers (free, no key needed).

```javascript
// Development: Leaflet + OpenStreetMap
import L from 'leaflet'
const map = L.map('map').setView([2.78, 32.30], 13)
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map)

// Production: swap tile source and SDK to Google Maps
// All marker logic, event listeners, and ambulance tracking code remain identical
```

**Replacement 3 — react-native-maps with OpenStreetMap (Mobile)**

In the React Native app, `react-native-maps` supports custom tile sources. During development, tiles are loaded from OpenStreetMap instead of Google Maps, requiring no API key. Driver navigation uses `expo-location` to display the route on the map. At production, the Google Maps SDK is enabled by adding the API key to `app.json`.

```json
// app.json (production only)
{
  "android": {
    "config": {
      "googleMaps": { "apiKey": "YOUR_PRODUCTION_KEY" }
    }
  }
}
```

#### 6.5.4 SMS OTP — Free Development Strategy

The OTP password reset flow requires an SMS gateway. No SMS gateway provides a free production tier. Two strategies allow full development and testing at zero cost:

**Strategy 1 — Africa's Talking Sandbox (Recommended)**

Africa's Talking operates a dedicated free Sandbox environment for developers. OTP messages sent in Sandbox mode do not go to real phones — they appear in the Africa's Talking developer dashboard simulator. This is the correct tool for all development and testing of the OTP flow.

```javascript
// config/sms.js
const AfricasTalking = require('africastalking')

const AT = AfricasTalking({
  apiKey: process.env.AT_API_KEY,
  username: process.env.NODE_ENV === 'production'
    ? process.env.AT_USERNAME_PROD   // live account
    : 'sandbox'                       // free sandbox, no charges
})

async function sendOTP(phoneNumber, otp) {
  await AT.SMS.send({
    to: [phoneNumber],
    message: `Your AMBULINK verification code is: ${otp}. Expires in 5 minutes.`,
    from: process.env.NODE_ENV === 'production' ? 'AMBULINK' : undefined
  })
}
```

Sign up at Africa's Talking (no card required for sandbox). OTPs appear instantly in the sandbox dashboard during testing. At deployment, switch the username from `'sandbox'` to the live username and load credit (minimum UGX 5,000).

**Strategy 2 — Console / Email Fallback in Development Mode**

For offline development (no internet), the OTP is written to the server log and optionally emailed using NodeMailer with a free Gmail SMTP account:

```javascript
async function sendOTP(phoneNumber, otp) {
  if (process.env.NODE_ENV !== 'production') {
    // Log to console — visible in terminal during development
    console.warn(`[DEV OTP] Phone: ${phoneNumber} | Code: ${otp}`)
    // Optionally email the OTP using free Gmail SMTP
    await nodemailerTransport.sendMail({
      to: process.env.DEV_EMAIL,
      subject: 'AMBULINK Dev OTP',
      text: `OTP for ${phoneNumber}: ${otp}`
    })
    return
  }
  // Production: real SMS via Africa's Talking live account
  await africasTalkingSMS.send(phoneNumber, otp)
}
```

#### 6.5.5 Mobile App Testing — Expo Go (No Build Required)

Generating an installable `.apk` requires either a cloud build (EAS Build: 30 free/month) or a local Android build environment. Neither is needed during development and testing. **Expo Go** eliminates this entirely:

1. Install the free Expo Go app from Google Play Store on any Android device.
2. Run `npx expo start` on the development machine.
3. Scan the QR code with the Expo Go app.
4. The full app — all 8 roles, GPS, maps, Firebase, Socket.IO — runs instantly on the real device.
5. Code changes appear on the device within seconds (hot reload).

No APK build is needed until the final UAT phase. The 30 free EAS Build credits per month are more than sufficient for generating UAT and production APKs.

#### 6.5.6 Staging Server — Free Options for Real-Device Testing

During development, the backend runs on the developer's own machine (XAMPP is already installed). To allow real mobile devices to connect to this local server over the internet, **ngrok** provides a free HTTPS tunnel:

```bash
# Install ngrok (free)
npm install -g ngrok

# Expose local Node.js server (port 3000) to the internet
ngrok http 3000

# Output: https://abc123.ngrok-free.app → localhost:3000
# Mobile apps and web browsers connect to this HTTPS URL
# Valid for the duration of the ngrok session — perfect for dev testing
```

When a persistent staging server is needed (e.g., for UAT with pilot hospital staff), **Oracle Cloud Free Tier** provides two permanently free virtual machines — not a trial, not time-limited:

| Oracle Cloud Free Resource | Specification | Sufficient For |
|---|---|---|
| VM 1 — API Server | 1 OCPU, 1 GB RAM, 50 GB storage | Node.js + PM2 + Bull workers |
| VM 2 — Database Server | 1 OCPU, 1 GB RAM, 50 GB storage | MySQL 8.x + Redis 7.x |
| Outbound data transfer | 10 TB/month | Far exceeds staging needs |

Both VMs run Ubuntu 22.04 LTS. This is enough to run the complete AMBULINK staging environment — all services, all roles, real mobile devices — at zero cost indefinitely.

#### 6.5.7 Complete Zero-Cost Development Environment Summary

```
┌─────────────────────────────────────────────────────────────────┐
│              AMBULINK ZERO-COST DEVELOPMENT STACK               │
├──────────────────────────┬──────────────────────────────────────┤
│ COMPONENT                │ DEV/TEST TOOL (Free)                 │
├──────────────────────────┼──────────────────────────────────────┤
│ Backend API              │ Node.js on XAMPP localhost           │
│ Primary Database         │ MySQL 8.x via XAMPP                  │
│ Cache & Job Queue        │ Redis 7.x (self-hosted)              │
│ Real-time GPS (dev)      │ Firebase Local Emulator (localhost)  │
│ Real-time GPS (team)     │ Firebase Spark plan (free)           │
│ Push Notifications       │ Firebase FCM (always free)           │
│ Distance Matrix          │ OpenRouteService (self-hosted Docker)│
│ Web Maps                 │ Leaflet.js + OpenStreetMap tiles     │
│ Mobile Maps & Navigation │ react-native-maps + OSM tiles        │
│ SMS OTP                  │ Africa's Talking Sandbox             │
│ Mobile App Testing       │ Expo Go (no APK build needed)        │
│ Load Testing             │ k6 (open source) + Firebase Emulator │
│ Internet Tunnel (staging)│ ngrok free tier                      │
│ Staging Server           │ Oracle Cloud Free Tier (2 free VMs)  │
│ APK Generation (UAT)     │ EAS Build free tier (30/month)       │
├──────────────────────────┼──────────────────────────────────────┤
│ COMPONENT                │ PRODUCTION TOOL (Costs Apply)        │
├──────────────────────────┼──────────────────────────────────────┤
│ Distance Matrix          │ Google Maps Distance Matrix API      │
│ Web Maps                 │ Google Maps JavaScript API           │
│ Mobile Maps & Navigation │ Google Maps SDK for Android          │
│ SMS OTP                  │ Africa's Talking (live, UGX 55–80/SMS│
│ Firebase (at scale)      │ Firebase Blaze (pay-as-you-go)       │
│ Production Hosting       │ Chosen VPS / cloud provider          │
└──────────────────────────┴──────────────────────────────────────┘
```

**The critical design principle that makes this possible:** Every external service (distance calculation, map rendering, SMS) is accessed through a single abstraction function or configuration variable in the codebase. Switching from the free development provider to the paid production provider is a one-line environment variable change — it does not require modifying any business logic, dispatch engine code, or UI components.

```bash
# .env.development
DISTANCE_PROVIDER=openrouteservice
OPENROUTESERVICE_URL=http://localhost:8080
MAP_PROVIDER=openstreetmap
SMS_PROVIDER=africastalking_sandbox

# .env.production
DISTANCE_PROVIDER=google
GOOGLE_MAPS_API_KEY=YOUR_PRODUCTION_KEY
MAP_PROVIDER=google
SMS_PROVIDER=africastalking_live
AT_USERNAME=ambulink
AT_API_KEY=YOUR_AT_LIVE_KEY
```

This architecture guarantees that **100% of AMBULINK's functionality — every role, every dispatch scenario, every GPS pipeline, every escalation, every notification, every report — can be built and verified correct before a single payment is made.**

---

## 7. User Roles & Access Control

### 7.1 Role Definitions

The system defines **8 distinct roles** organized into three tiers: end-user, operational staff, and administrative.

| Tier | Role | Platform | Description |
|---|---|---|---|
| **End-User** | **Client** | Mobile App + Web App (non-emergency portal) | End-user who requests ambulance services. Emergency requests via mobile only. Non-emergency bookings via mobile or web. Self-registers. Has full control of their own account and bookings unless a higher role intervenes. |
| **End-User** | **Dispatcher (Call Center Agent)** | Mobile App + Web App | Hospital or call-center operator who places emergency and non-emergency requests on behalf of patients/callers who cannot use the app themselves. Cannot approve requests or manage staff. Account created by Hospital Admin or Sys Admin. |
| **Operational** | **Driver** | Mobile App only | Ambulance driver. Account created by Hospital Admin. Receives dispatch requests, provides live GPS location, updates job status milestones. Has no administrative capabilities. |
| **Operational** | **Fleet Manager** | Web App only | Real-time visual monitoring of ambulance positions and dispatch status for their own organization. Can update ambulance operational status. Cannot approve requests or manage accounts. |
| **Operational** | **Report Analyst** | Web App only | Read-only role for data analysis and compliance reporting within their organization. Can view reports, analytics dashboards, and audit logs. Cannot perform any write operations or approve any requests. Account created by Hospital Sys Admin. |
| **Administrative** | **Hospital Administrator** | Mobile App + Web App | Manages drivers and fleet manager accounts; approves or declines ambulance requests for their organization; manages non-emergency bookings; assigns drivers to ambulances. Cannot modify system configuration or system admin accounts. |
| **Administrative** | **Hospital System Admin** | Mobile App + Web App | Full administrative control over a single provider instance. Can manage all staff (including Hospital Admins), configure provider-level settings (escalation timeout, service area), override decisions, and deactivate any account within their organization. |
| **Administrative** | **Super Admin** | Mobile App + Web App | System-wide owner. Creates service providers and their system admins. Can intervene in any account or request across all tenants. Manages global system configuration, broadcasts, and dead-letter monitoring. |

### 7.2 Role Hierarchy

```
Super Admin
    └── Hospital System Admin  (per provider)
            ├── Hospital Administrator  (per provider)
            │       ├── Driver          (per provider)
            │       ├── Fleet Manager   (per provider)
            │       ├── Dispatcher      (per provider)
            │       └── Report Analyst  (per provider)
            └── (can also create/manage all roles within own provider)

Client  ←── self-registered; not in any provider hierarchy
```

**Delegation Rule:** A role may only create, modify, or deactivate accounts at a strictly lower level than their own. No role can elevate another user to their own level or above. A Hospital Admin cannot create another Hospital Admin — only a Hospital System Admin or Super Admin can.

### 7.3 Access Control Matrix

The table below defines every permission in the system and which roles hold it. Granular distinctions (e.g., "own org only" vs "all tenants") are noted where applicable.

| Permission | Client | Dispatcher | Driver | Fleet Mgr | Report Analyst | Hosp. Admin | Hosp. Sys. Admin | Super Admin |
|---|---|---|---|---|---|---|---|---|
| **— ACCOUNT MANAGEMENT —** | | | | | | | | |
| Self-register (client only) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Create staff accounts (Driver, Fleet Mgr, Dispatcher, Analyst) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Create Hospital Admin accounts | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ All |
| Create Hospital Sys Admin accounts | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Create service provider tenants | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| View own profile | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Edit own profile (name, photo) | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| Change own password | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Reset password for staff below | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Driver/Fleet/Dispatcher/Analyst | ✅ All in org | ✅ All |
| Suspend / reactivate accounts | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Drivers/Fleet/Dispatcher/Analyst only | ✅ All in org | ✅ All tenants |
| Permanently deactivate accounts | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org (below Sys Admin) | ✅ All tenants |
| **— EMERGENCY REQUEST —** | | | | | | | | |
| Place emergency request (own behalf) | ✅ Mobile only | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Place emergency request on behalf of caller | ❌ | ✅ Mobile + Web | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View incoming emergency requests | ❌ | View own submissions | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Accept / Decline emergency request | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| **— NON-EMERGENCY REQUEST —** | | | | | | | | |
| Place non-emergency booking (own behalf) | ✅ Mobile + Web | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Place non-emergency booking on behalf of patient | ❌ | ✅ Mobile + Web | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Cancel own booking (≥1 hr before) | ✅ | ✅ Own submissions | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Admin-cancel any booking | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Approve / propose adjustment / decline non-emergency booking | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Message in booking thread (client ↔ admin) | ✅ Own bookings | ✅ Own submissions | ❌ | ❌ | ❌ | ✅ Own org bookings | ✅ Own org bookings | ❌ |
| View booking history | Own only | Own submissions | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| **— DRIVER & JOB MANAGEMENT —** | | | | | | | | |
| Accept / Decline dispatch assignment | ❌ | ❌ | ✅ Own only | ❌ | ❌ | ❌ | ❌ | ❌ |
| Update job status milestones | ❌ | ❌ | ✅ Own job | ❌ | ❌ | ❌ | ❌ | ❌ |
| Toggle own availability (Available/Break/Offline) | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Report vehicle breakdown | ❌ | ❌ | ✅ Own job | ❌ | ❌ | ❌ | ❌ | ❌ |
| View own job history | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Override driver availability status | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| **— FLEET MANAGEMENT —** | | | | | | | | |
| Register / deactivate ambulance in fleet | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Assign driver to ambulance | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Update ambulance operational status | ❌ | ❌ | ❌ | ✅ Own org | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| View live ambulance map | ❌ | ❌ | Own route only | ✅ Own org | ❌ | ✅ Own org | ✅ Own org | ✅ All tenants |
| View active dispatch table | ❌ | Own submissions | ❌ | ✅ Own org | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| **— REPORTING & AUDIT —** | | | | | | | | |
| View own request history & status | ✅ | ✅ Own submissions | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| View dispatch reports & analytics | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ Own org | ✅ Own org | ✅ All |
| Export dispatch reports (CSV/PDF) | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ Own org | ✅ Own org | ✅ All |
| View audit logs | Own activity | Own submissions | ❌ | ❌ | ✅ Own org (read-only) | ✅ Own org | ✅ Own org | ✅ All tenants |
| Export audit logs | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ Own org | ✅ All |
| **— SYSTEM CONFIGURATION —** | | | | | | | | |
| Configure per-provider settings (escalation timeout, service area) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org only | ✅ All |
| System-wide configuration (API keys, global defaults) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Broadcast notifications to own org | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ Own org | ✅ Own org | ✅ All |
| Broadcast system-wide notifications | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| View / manage dead-letter queue | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| View cross-tenant users & providers | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

### 7.4 Dispatcher Role — Scope Clarification

The Dispatcher role fills a real-world gap: patients at a hospital reception desk or callers who cannot operate a mobile app still need ambulance services. The Dispatcher acts as a trusted human intermediary:

- A Dispatcher placing a request on behalf of a caller uses a special `on_behalf_of_name` and `on_behalf_of_phone` field (stored on the request). These are not linked to a registered Client account.
- Emergency requests placed by a Dispatcher follow the identical dispatch engine flow as client-placed requests.
- Dispatchers can view only their own submitted requests (not all requests across the organization — that is the Hospital Admin's view).
- Dispatchers cannot approve, accept, or decline requests — those remain Admin-only actions.
- A Dispatcher account belongs to a specific provider and is fully tenant-isolated.

### 7.5 Report Analyst Role — Scope Clarification

The Report Analyst role provides a safe, zero-risk way to grant data access to performance managers, compliance officers, or external auditors without giving them any operational authority:

- Access is strictly **read-only** across all reporting surfaces.
- The role can export but **never modify** any record.
- A Report Analyst cannot place requests, manage accounts, approve dispatch, or access live operational views (map, active dispatch table).
- Report Analyst accounts are created by the Hospital System Admin and scoped to a single provider.

### 7.6 Authentication Model

All users authenticate using their registered mobile number and password. Upon successful login, the system issues:

- **JWT Access Token** — expires after 15 minutes; signed with RS256 (asymmetric); carries `role`, `user_id`, and `provider_id` claims.
- **Refresh Token** — expires after 30 days; stored server-side as a bcrypt hash and revocable on account suspension.

All API routes (except `/api/v1/auth/login` and `/api/v1/auth/register`) require a valid `Bearer` token. The token is verified and decoded by an `authMiddleware` before any route handler executes. Role-based permissions are enforced by a separate `rbacMiddleware` that checks the decoded role against the route's required permission.

**Token Rotation:** On every successful refresh, a new refresh token is issued and the old one is immediately invalidated.

**Token Storage by Platform:**

| Platform | Access Token Storage | Refresh Token Storage | Rationale |
|---|---|---|---|
| Mobile App (React Native) | Redux state (in-memory) | Expo SecureStore (device keychain) | SecureStore is hardware-backed encryption; not accessible by other apps |
| Web App (React.js) | Redux state (in-memory only) | `httpOnly` + `Secure` + `SameSite=Strict` cookie | httpOnly cookies are invisible to JavaScript; prevents XSS token theft from localStorage |

The web refresh token cookie is set by the API on login and sent automatically on each request to `/api/v1/auth/refresh`. The access token is never stored in localStorage or sessionStorage on the web.

---

## 8. Functional Requirements

### 8.1 Authentication & Account Management

| ID | Requirement |
|---|---|
| FR-AM-01 | Clients can self-register using: full name, mobile number (unique, OTP-verified), date of birth, gender, and password. |
| FR-AM-02 | All users log in using mobile number and password. The system returns a JWT access token and a refresh token. |
| FR-AM-03 | Drivers, hospital staff, fleet managers, and admins are created by their respective admin levels — self-registration is not permitted for these roles. |
| FR-AM-04 | The Super Admin can suspend, reactivate, or permanently delete any account in the system across all tenants. |
| FR-AM-05 | Hospital System Admins can block, reactivate, or deactivate accounts within their own organization only. |
| FR-AM-06 | Hospital Admins can create and reset passwords for staff below them (drivers, fleet managers), but not for system admin accounts. |
| FR-AM-07 | All users may change their own password by verifying their current password first. A 6-digit OTP reset flow (5-minute expiry, single-use) is available for forgotten passwords. |
| FR-AM-08 | Staff accounts (drivers, fleet managers) can only change their password — no other self-service account modifications are permitted. |
| FR-AM-09 | The system logs all account creation, modification, suspension, and deletion events in the audit log. |
| FR-AM-10 | Refresh tokens are rotated on every use. Compromised tokens can be revoked server-side immediately by any authorized admin. |

### 8.2 Emergency Ambulance Request

| ID | Requirement |
|---|---|
| FR-EM-01 | A logged-in client can initiate an emergency request by tapping the Emergency button (accessible within 2 taps from the home screen). |
| FR-EM-02 | On emergency button press, the client's GPS coordinates are captured automatically from the device. The client is prompted to confirm or adjust their pin on the map. A hold-for-2-seconds interaction is available to prevent accidental presses. |
| FR-EM-03 | The client must specify: emergency type (road accident, cardiac, maternity, respiratory, fire-related injury, stroke, or other) and number of ambulances required (1–10). |
| FR-EM-04 | The system queries Redis for the latest GPS snapshots of all ambulances with `status = AVAILABLE` across all registered providers. A bounding box pre-filter is applied before Distance Matrix API calls to reduce API cost. |
| FR-EM-05 | The system calculates road distances between the client's location and pre-filtered available ambulances using the Google Maps Distance Matrix API. |
| FR-EM-06 | The N nearest ambulances (N = number requested) are selected. Independent dispatch records are created for each in MySQL with `status = PENDING`. |
| FR-EM-07 | Push notifications and in-app alerts are simultaneously sent to each selected driver and the administrator of that driver's service provider via FCM, with Socket.IO as a secondary foreground channel. |
| FR-EM-08 | The administrator's mobile and web app display the client's location, emergency type, and number of ambulances needed on a live Google Map. |
| FR-EM-09 | The administrator may Accept or Decline the request from either the mobile app or web app. |
| FR-EM-10 | A 3-minute escalation timer is started for each dispatch record using a Bull queue delayed job at the time of notification. The Bull job ID is stored in Redis for cancellation. |
| FR-EM-11 | If an administrator accepts, the system acquires a Redis `SETNX` lock on the request record, then commits the acceptance to MySQL within a transaction. Concurrent accept attempts return `DISPATCH_LOCK_CONFLICT`. |
| FR-EM-12 | On acceptance, FCM notifications are immediately sent to all other notified providers informing them the request has been fulfilled. Their in-app request detail view updates to "Fulfilled by another provider." |
| FR-EM-13 | On acceptance, the assigned driver is notified immediately with client location and emergency details. The escalation timer for this dispatch record is cancelled. |
| FR-EM-14 | When the driver confirms en route, the driver's app launches Google Maps navigation. The fleet manager and admin dashboards update the dispatch to `ACTIVE` status. |
| FR-EM-15 | The driver updates their status through defined milestones: `EN_ROUTE` → `ARRIVED_AT_SCENE` → `CLIENT_LOADED` → `ARRIVED_AT_HOSPITAL` → `COMPLETED`. |
| FR-EM-16 | On `COMPLETED`, the ambulance status in Redis and MySQL is reset to `AVAILABLE`, the dispatch record is closed, and an audit log entry is written. |
| FR-EM-17 | If a driver reports a vehicle breakdown after accepting, the system immediately marks that dispatch assignment as `FAILED`, releases the Redis lock, and initiates a fresh dispatch search for a replacement. |
| FR-EM-18 | If the 3-minute escalation timer fires without acceptance, the system marks the current assignment as `ESCALATED`, identifies the next nearest available ambulance (expanding search radius by 25 km per round), and sends a fresh notification cycle. The escalation round number increments. |
| FR-EM-19 | Escalation continues across providers in ranked order until an ambulance confirms en route. All escalation events are logged. |
| FR-EM-20 | If no ambulances are available system-wide, the client receives a notification: "No ambulances currently available. Please call emergency services directly." The Super Admin is also alerted to the coverage gap. |

### 8.3 Non-Emergency (Normal) Ambulance Request

Non-emergency bookings are accessible on **both the mobile app and the web app** for Clients and Dispatchers. The full booking lifecycle — browsing, submitting, negotiating, tracking — works identically on both platforms. The web interface is optimized for desktop use with a side-by-side map and form layout.

| ID | Requirement |
|---|---|
| FR-NE-01 | Logged-in Clients and Dispatchers can browse all active registered service providers and their available service types from **both the mobile app and the web app**. |
| FR-NE-02 | The Client or Dispatcher selects a preferred provider and submits a booking form: scheduled date/time, pickup location (interactive map pin + text address), destination address, reason/notes, and number of ambulances required. On web, the map and form are displayed side-by-side. On mobile, the map is a full-screen pin step followed by the form step. |
| FR-NE-03 | Dispatchers must additionally fill `on_behalf_of_name` and `on_behalf_of_phone` fields when booking for a patient/caller who is not a registered Client. |
| FR-NE-04 | The selected provider's Hospital Admin receives the booking request via FCM push notification (mobile) and a real-time badge on the web dashboard. The admin may Confirm (with driver assignment), Propose Adjustment, or Decline. |
| FR-NE-05 | If the admin proposes an adjustment, an in-app/in-web message thread is created between the requester (Client or Dispatcher) and the provider admin. Both parties can exchange messages in real time via Socket.IO on both mobile and web. |
| FR-NE-06 | Once confirmed, the assigned driver is notified with full trip details at least 30 minutes before the scheduled departure. |
| FR-NE-07 | The requester receives a confirmation on both mobile and web: estimated departure time, driver name, and ambulance registration number. |
| FR-NE-08 | A Client or Dispatcher can cancel a confirmed booking up to 1 hour before the scheduled departure from either the mobile app or the web portal. Cancellations within the 1-hour window are marked **Late Cancellation** and logged to the audit trail. |
| FR-NE-09 | A Hospital Admin or Sys Admin can cancel any booking within their organization at any time, with a mandatory cancellation reason recorded in the audit log. |
| FR-NE-10 | On the day of service, the driver's live GPS location is shared with the requester from the moment the driver marks DEPARTED. This tracking is visible on both the mobile app and the web portal (embedded Google Map). |
| FR-NE-11 | The web portal booking history page lists all bookings for the logged-in Client or Dispatcher with status, provider name, scheduled date, and a quick-link to the message thread. Filterable by status and date range. |
| FR-NE-12 | The web portal is fully responsive and functions correctly on tablets and desktop browsers. The minimum supported viewport width is 768px. |

### 8.4 Driver Functionality

| ID | Requirement |
|---|---|
| FR-DR-01 | Drivers receive push notifications and in-app alerts for emergency dispatches and non-emergency assignments. |
| FR-DR-02 | Drivers have 60 seconds to Accept or Decline an incoming dispatch notification. After 60 seconds without action, the assignment is auto-declined and logged. |
| FR-DR-03 | On Accept, the driver's app immediately launches Google Maps navigation with the optimal route to the scene. |
| FR-DR-04 | The driver updates job status at each milestone using clearly labelled action buttons. Status updates trigger real-time notifications to the client and admin. |
| FR-DR-05 | The driver's GPS coordinates are published to Firebase every 5 seconds while their account status is Active. A background service maintains transmission when the app is minimized. Low-accuracy readings (`< 50 m accuracy`) are published with `low_accuracy: true` flag. |
| FR-DR-06 | The driver can toggle their personal availability status (Available / On Break / Offline). Offline status removes the ambulance from the dispatch pool in Redis. |
| FR-DR-07 | The driver can flag a vehicle breakdown from an active job screen. This triggers the re-dispatch workflow immediately. |
| FR-DR-08 | Drivers can view their complete job history with timestamps for all milestones. |
| FR-DR-09 | If a driver declines 3 or more consecutive requests, the system auto-sets their status to "On Break" and sends an alert to their provider admin. |

### 8.5 Fleet Manager Functionality

| ID | Requirement |
|---|---|
| FR-FL-01 | Fleet managers access a web dashboard with a live Google Maps view showing all ambulances registered to their organization. |
| FR-FL-02 | Ambulance map markers use color-coded status: Green = Available, Blue = En Route, Orange = At Scene, Red = Breakdown, Grey = Offline/Maintenance. Low-accuracy GPS markers show a dashed border. |
| FR-FL-03 | Clicking an ambulance marker reveals: driver name, ambulance registration, current status, GPS speed, and last GPS update timestamp. |
| FR-FL-04 | The dashboard lists all active, pending, and completed dispatch records for the current day with columns: Request ID, Type, Emergency Type, Client Area, Assigned Ambulance, Driver, Status, Elapsed Time. |
| FR-FL-05 | Fleet managers can update an ambulance's availability status (e.g., set to Under Maintenance, return to Available). |
| FR-FL-06 | Fleet managers can filter the dispatch table by status, date range, ambulance, and driver. |
| FR-FL-07 | Fleet managers can export dispatch history as CSV or PDF with applied filters. |

### 8.6 Dispatcher Functionality

| ID | Requirement |
|---|---|
| FR-DS-01 | Dispatcher accounts are created by a Hospital Admin or Hospital Sys Admin. Dispatchers cannot self-register. |
| FR-DS-02 | Dispatchers can place emergency ambulance requests on behalf of a caller or walk-in patient from both the mobile app and the web app. The emergency form includes mandatory `on_behalf_of_name` (caller's name) and `on_behalf_of_phone` fields in addition to the standard emergency type and location fields. |
| FR-DS-03 | When a Dispatcher places an emergency request, the dispatch engine processes it identically to a client-placed emergency request — nearest-ambulance calculation, FCM notifications, escalation, and locking all apply in full. |
| FR-DS-04 | Dispatchers can place non-emergency bookings on behalf of patients from both mobile and web, including the `on_behalf_of_name` and `on_behalf_of_phone` fields. |
| FR-DS-05 | Dispatchers can view and manage (cancel ≥ 1 hr before) only the requests they personally submitted. They cannot view the full organization-wide dispatch queue. |
| FR-DS-06 | Dispatchers can participate in the message thread for bookings they submitted. |
| FR-DS-07 | Dispatchers receive FCM push notifications and in-app/web alerts for status updates on their submitted requests (accepted, driver en route, completed, etc.). |
| FR-DS-08 | The Dispatcher web interface provides a dedicated "Active Submissions" panel showing all currently open requests submitted by the dispatcher, their live status, and a map pin for each pickup location. |
| FR-DS-09 | Dispatchers cannot approve, decline, or accept dispatch assignments — those actions remain exclusively with Hospital Admin, Hospital Sys Admin, and Super Admin. |
| FR-DS-10 | All requests placed by a Dispatcher are attributed to the Dispatcher's `user_id` in the audit log. The `on_behalf_of_name` and `on_behalf_of_phone` are stored as metadata on the `dispatch_requests` record. |

### 8.7 Report Analyst Functionality

| ID | Requirement |
|---|---|
| FR-RA-01 | Report Analyst accounts are created exclusively by a Hospital System Admin, scoped to that system admin's provider. |
| FR-RA-02 | Report Analysts can view all dispatch analytics dashboards for their organization: response time distribution, dispatch success rate, escalation frequency, fleet utilization, driver performance summary. |
| FR-RA-03 | Report Analysts can view, filter, and export audit logs for their organization (CSV and PDF). They cannot modify or delete any log entry. |
| FR-RA-04 | Report Analysts can export dispatch history reports filtered by date range, ambulance type, emergency type, driver, and status. |
| FR-RA-05 | Report Analysts have no access to live operational views (active dispatch map, real-time GPS tracking), active request queues, or any staff management screens. |
| FR-RA-06 | All Report Analyst access is read-only enforced at both the RBAC middleware and database level — the application DB user for analyst queries has only `SELECT` privileges on reporting tables. |
| FR-RA-07 | Report Analyst sessions on the web app use a shorter-lived access token (10 minutes instead of 15) due to the sensitivity of audit log data. |

### 8.8 Audit Logging

| ID | Requirement |
|---|---|
| FR-AL-01 | Every dispatch lifecycle event (created, notified, accepted, declined, escalated, en_route, milestone updates, completed, failed) is written to the `audit_logs` table with timestamp, actor, and metadata. |
| FR-AL-02 | All account changes (creation, role change, password reset, suspension, deletion) are logged with the performing actor's identity. |
| FR-AL-03 | Audit log records are immutable — no user at any role level can edit or delete log entries through any application interface. The `audit_logs` table has no `UPDATE` or `DELETE` permissions granted to the application DB user. |
| FR-AL-04 | Logs include: `actor_user_id`, `actor_role`, `provider_id`, `event_type`, `entity_type`, `entity_id`, `description`, JSON `metadata`, `ip_address`, and `timestamp`. |
| FR-AL-05 | Authorized roles can search and filter audit logs by date range, event type, actor, provider, and entity. Results are paginated (max 100 per page). |
| FR-AL-06 | Audit logs are retained in the database for a minimum of 5 years. Logs older than the retention threshold may be archived to cold storage but never deleted without Super Admin authorization. |

---

## 9. Non-Functional Requirements

| ID | Category | Requirement | Metric |
|---|---|---|---|
| NFR-01 | Performance | Nearest-ambulance identification and dispatch notification delivery | Within 5 seconds of emergency button press under normal network conditions |
| NFR-02 | Availability | Dispatch API and Firebase real-time services uptime | 99.5% monthly uptime (max ~3.6 hours downtime/month) |
| NFR-03 | Scalability | Concurrent active dispatches without performance degradation | Minimum 500 concurrent dispatches; 50 registered service providers |
| NFR-04 | Security — Auth | All API endpoints protected, passwords securely stored | JWT (RS256) on all routes; bcrypt cost factor ≥ 12; TLS 1.2+ on all connections |
| NFR-05 | Data Integrity | Multi-table dispatch operations are atomic | MySQL transactions for all dispatch state changes; no partial writes |
| NFR-06 | Usability | Emergency button reachability | Accessible within 2 taps from app home screen; visible without scrolling |
| NFR-07 | GPS Accuracy | Client and driver location accuracy | Within 20 metres under normal device GPS conditions |
| NFR-08 | Notification Latency | FCM push notification delivery | Within 3 seconds of dispatch event trigger under normal network |
| NFR-09 | Offline Tolerance | App behavior during connectivity loss | Last UI state cached; GPS updates queued and transmitted on reconnect |
| NFR-10 | Audit Retention | Audit log storage duration | Minimum 5 years in database; archivable thereafter |
| NFR-11 | Isolation | Cross-tenant data access prevention | Enforced at ORM query level with `provider_id` filtering on every relevant query |
| NFR-12 | Concurrency | Dispatch lock race conditions | Redis SETNX + MySQL `FOR UPDATE` transaction prevents any double-acceptance scenario |
| NFR-13 | Response Size | API response payloads | All list endpoints paginated; max 100 items per page; under 200 KB per response |
| NFR-14 | Load Time | Web dashboard initial load | Under 3 seconds on a 10 Mbps connection |
| NFR-15 | Resilience | External service failures | Circuit breaker (opossum) wraps Firebase + Google Maps; fallback behavior activates within 1s of threshold |
| NFR-16 | API Versioning | Backward compatibility | All endpoints under `/api/v1/`; breaking changes require new version prefix |
| NFR-17 | Web Portal | Non-emergency booking via web | Client and Dispatcher web booking form submits in under 3 seconds on a 10 Mbps connection; live tracking updates within 5 seconds |
| NFR-18 | Web Token Security | Refresh token in web browser | Stored exclusively as `httpOnly` + `Secure` + `SameSite=Strict` cookie; never in localStorage or sessionStorage |
| NFR-19 | Role Isolation | Dispatcher request isolation | Dispatcher can only view their own submissions; cannot access org-wide dispatch queue via any API endpoint |
| NFR-20 | Report Analyst | Zero write access | All Report Analyst API calls use a read-only DB connection; any write attempt returns HTTP 403 before reaching the DB |

---

## 10. Use Case Descriptions

### UC-01: Emergency Ambulance Request

| Field | Description |
|---|---|
| **Use Case ID** | UC-01 |
| **Name** | Emergency Ambulance Request |
| **Primary Actor** | Client |
| **Secondary Actors** | Driver, Hospital Administrator, System (Dispatch Engine, Escalation Timer) |
| **Preconditions** | Client is authenticated. GPS is enabled on device. At least one ambulance is registered and AVAILABLE in the system. |
| **Main Flow** | 1. Client taps Emergency button (home screen, prominent red button). 2. App captures GPS and displays map — client confirms location pin (drag to adjust). 3. Client selects emergency type and number of ambulances required. 4. Client taps Confirm (or holds for 2 seconds). System queries Redis for AVAILABLE ambulance snapshots within bounding box. 5. Distance Matrix calculation ranks pre-filtered ambulances by road distance from client. 6. System selects N nearest ambulances, creates N dispatch records (PENDING), starts N escalation timers. 7. FCM + Socket.IO notifications sent to selected drivers and their provider admins. 8. Admins view request on map — Accept or Decline within 3 minutes. 9. On Accept: Redis SETNX lock acquired, MySQL transaction committed, all other notified providers receive Fulfilled notification, driver notified. 10. Driver confirms EN ROUTE — navigation launches; fleet dashboard status → ACTIVE. 11. Driver updates milestones until COMPLETED. 12. Ambulance status reset to AVAILABLE; audit log written. |
| **Alt Flow A: Admin Declines / Timeout** | Admin declines or 3-minute Bull timer fires without acceptance → assignment marked ESCALATED → search radius expands by 25 km → next nearest ambulance identified → new notification cycle. Escalation round increments. All events logged. |
| **Alt Flow B: Driver Breakdown** | Driver reports breakdown after acceptance → assignment marked FAILED → Redis lock released → system initiates fresh dispatch search from step 4. |
| **Alt Flow C: No Ambulances Available** | Redis query returns 0 available ambulances system-wide → client receives "No ambulances currently available" message → event logged → Super Admin alerted to coverage gap. |
| **Alt Flow D: Multiple Ambulances** | N > 1 ambulances requested → N independent dispatch records, each with own accept/escalation cycle → each locks independently → fleet dashboard shows all N records grouped by `request_group_id`. |
| **Postconditions** | All assignments reach COMPLETED or FAILED state. Audit trail records every state transition with actor and timestamp. Ambulances return to AVAILABLE status. |

### UC-02: Non-Emergency Ambulance Booking

| Field | Description |
|---|---|
| **Use Case ID** | UC-02 |
| **Name** | Non-Emergency Ambulance Booking |
| **Primary Actor** | Client |
| **Secondary Actors** | Hospital Administrator, Driver |
| **Preconditions** | Client is authenticated. At least one active service provider is registered. |
| **Main Flow** | 1. Client selects "Normal Request" from home screen. 2. Client browses active providers and selects one. 3. Client completes booking form: date, time, pickup (map + address), destination, reason, ambulance count. 4. Booking submitted as PENDING to selected provider admin. 5. Admin receives notification; reviews booking details. 6. Admin Confirms (with driver assignment) or Proposes Adjustment or Declines. 7. If adjustment proposed: in-app message thread opened; client and admin negotiate. 8. Client confirms final booking. 9. Driver notified with full trip details ≥ 30 minutes before departure. 10. Client receives confirmation with driver name and ambulance registration. 11. On day of service: driver marks DEPARTED; client app shows live driver location. 12. Milestones updated through to COMPLETED. |
| **Alt Flow: Admin Declines** | Client receives decline notification and may book with a different provider. |
| **Postconditions** | Booking recorded. Completion event written to audit log. Fleet status updated. |

### UC-03: Driver Dispatch Response

| Field | Description |
|---|---|
| **Use Case ID** | UC-03 |
| **Name** | Driver Dispatch Response |
| **Primary Actor** | Driver |
| **Secondary Actors** | System, Hospital Administrator, Client |
| **Preconditions** | Driver is authenticated and status is AVAILABLE. GPS is active on device. |
| **Main Flow** | 1. Driver receives FCM push notification with sound alert. 2. Driver opens request detail: client location on map, emergency type, distance from current position. 3. Driver taps Accept within 60 seconds. 4. System confirms acceptance; navigation to scene launches automatically. 5. Driver taps status buttons at each milestone: Arrived at Scene → Client Loaded → Arrived at Hospital → Complete. 6. Each milestone triggers FCM notification to client and admin. 7. On Complete: driver status returns to AVAILABLE; next dispatch can be assigned. |
| **Alt Flow: Driver Declines** | Driver taps Decline → system logs decline → escalation rules apply. After 3 consecutive declines, driver status auto-set to On Break and admin alerted. |
| **Alt Flow: 60s Auto-Decline** | No action within 60 seconds → auto-declined → logged → escalation rules apply. |
| **Postconditions** | Dispatch assignment record updated with all milestone timestamps. GPS stream stops on COMPLETED. |

### UC-04: Hospital Admin Request Approval

| Field | Description |
|---|---|
| **Use Case ID** | UC-04 |
| **Name** | Hospital Admin Request Approval |
| **Primary Actor** | Hospital Administrator |
| **Secondary Actors** | System, Driver, Client, Other Providers |
| **Preconditions** | Admin is authenticated. A dispatch notification has been received for their organization. |
| **Main Flow** | 1. Admin receives push notification on mobile or sees incoming request badge on web dashboard. 2. Admin opens request detail: client location, emergency type, nearest ambulance from their fleet, distance to scene. 3. Admin reviews and selects a specific ambulance/driver from available fleet (or accepts the system suggestion). 4. Admin taps Accept. 5. System performs atomic lock (Redis SETNX) + MySQL commit. 6. All other providers notified as Fulfilled. 7. Assigned driver receives dispatch notification. 8. Admin's live map shows driver en route to scene. |
| **Alt Flow: Decline** | Admin taps Decline → system logs decline → escalation round continues to next nearest provider. |
| **Alt Flow: Simultaneous Accept** | Two admins attempt Accept simultaneously → first to acquire Redis SETNX lock succeeds; second receives `DISPATCH_LOCK_CONFLICT` (HTTP 409) → their app updates to show Fulfilled status. |
| **Postconditions** | Dispatch record locked and assigned. Audit log records acceptance with admin identity and timestamp. |

### UC-05: Dispatcher Places Emergency Request

| Field | Description |
|---|---|
| **Use Case ID** | UC-05 |
| **Name** | Dispatcher Places Emergency Request on Behalf of Caller |
| **Primary Actor** | Dispatcher |
| **Secondary Actors** | Driver, Hospital Administrator, System (Dispatch Engine) |
| **Preconditions** | Dispatcher is authenticated (mobile or web). At least one ambulance is AVAILABLE. |
| **Main Flow** | 1. Dispatcher receives a phone call from a person in an emergency. 2. Dispatcher opens "Emergency Request for Caller" on mobile or web. 3. Dispatcher pins the caller's described location on the map (or types the address for geocoding). 4. Dispatcher enters emergency type, ambulance count, caller's name (`on_behalf_of_name`), and caller's phone (`on_behalf_of_phone`). 5. Dispatcher submits. 6. System processes identically to a client-placed emergency: Redis query → bounding box filter → Distance Matrix → N assignments created → FCM + Socket.IO notifications to nearest drivers and admins. 7. Escalation timer starts. 8. Dispatcher's "Active Submissions" panel shows the request with live status updates. 9. Dispatch proceeds through acceptance, driver en route, milestones, and completion. |
| **Alt Flow: Dispatcher Corrects Location** | Dispatcher can drag the map pin or re-type the address up until they press Submit. After submission, location is fixed — a new request must be placed if the location was wrong. |
| **Postconditions** | Request record created with `placed_by_role = dispatcher` and `on_behalf_of_*` fields populated. Dispatch lifecycle proceeds identically. Audit log records the dispatcher's user ID as actor. |

### UC-06: Client/Dispatcher Places Non-Emergency Booking via Web

| Field | Description |
|---|---|
| **Use Case ID** | UC-06 |
| **Name** | Non-Emergency Ambulance Booking via Web Portal |
| **Primary Actor** | Client or Dispatcher |
| **Secondary Actors** | Hospital Administrator, Driver |
| **Preconditions** | User is authenticated on the web portal. At least one active service provider is registered. |
| **Main Flow** | 1. User navigates to the web portal and logs in. 2. Client sees the "Book an Ambulance" home screen; Dispatcher sees the Home Dashboard. 3. User browses the provider cards, selects a provider. 4. Booking form opens side-by-side with the map. User pins pickup location on the map (auto-fills address via Reverse Geocoding). User fills in: scheduled date/time, destination, reason, ambulance count. Dispatcher also fills `on_behalf_of_name` and `on_behalf_of_phone`. 5. User submits booking. 6. Admin is notified via FCM (mobile) and web dashboard badge. Admin reviews and Confirms, Proposes Adjustment, or Declines. 7. If adjustment proposed: Socket.IO opens a message thread panel in the web portal. Both parties exchange messages in real time. 8. Client/Dispatcher confirms final details. 9. Driver notified ≥ 30 minutes before departure. 10. User receives confirmation visible on the My Bookings web page. 11. On day of service: live tracking map appears in the booking detail page when driver marks DEPARTED. |
| **Alt Flow: Admin Declines** | User receives in-web notification and may browse and submit to a different provider. |
| **Postconditions** | Booking recorded. Message thread (if used) archived with the booking. Completion event in audit log. |

---

## 11. System Workflow & Business Logic

### 11.1 Emergency Dispatch Engine Flow

```
CLIENT PRESSES EMERGENCY BUTTON
         │
         ▼
[Capture GPS coordinates + Emergency Type + Ambulance Count]
         │
         ▼
[Query Redis: GET all keys matching ambulance:location:* WHERE status=AVAILABLE]
         │
         ▼
[Apply bounding box pre-filter (radius = 50km, expands +25km per escalation round)]
         │
         ▼
[Google Maps Distance Matrix API: calculate road distances for pre-filtered ambulances]
         │
         ▼
[Rank ambulances by distance — select top N (N = requested count)]
         │
    ┌────┴────────────────────────────────────┐
    │  For EACH of N selected ambulances:     │
    └────┬────────────────────────────────────┘
         │
         ▼
[CREATE dispatch_assignment record (MySQL) — status: PENDING]
[SEND FCM push → Driver + Provider Admin]
[SEND Socket.IO alert → foreground web/app users]
[ENQUEUE Bull delayed job (3-minute escalation timer)]
[STORE Bull job ID in Redis: dispatch:escalation:{assignment_id}]
         │
    ┌────┴──────────────────────────────────────────┐
    │         ADMIN RESPONSE WINDOW (3 min)          │
    └────┬────────────────────┬──────────────────────┘
         │                    │
    [ACCEPT]              [DECLINE / TIMEOUT]
         │                    │
         ▼                    ▼
[Redis SETNX lock]    [Cancel timer job]
[MySQL TRANSACTION    [Mark assignment ESCALATED]
  FOR UPDATE          [Expand search radius +25km]
  status=ACCEPTED]    [Find next nearest ambulance]
[Cancel timer]        [New notification cycle]
[Notify all other     [Increment escalation round]
 providers: FULFILLED]
[Notify driver]
         │
         ▼
[DRIVER CONFIRMS EN ROUTE]
[Update Redis: ambulance status = DISPATCHED]
[Launch navigation on driver app]
[Fleet dashboard: PENDING → ACTIVE]
         │
         ▼
[ARRIVED AT SCENE] → [CLIENT LOADED] → [ARRIVED AT HOSPITAL] → [COMPLETED]
         │
         ▼
[MySQL: dispatch closed]
[Redis: ambulance = AVAILABLE]
[Firebase: location stream stops]
[Audit log written]
```

### 11.2 Dispatch Collision Prevention — Dual-Layer Locking

The system prevents duplicate acceptance through two sequential mechanisms:

**Layer 1 — Redis SETNX Lock**

```
Command: SET dispatch:lock:{request_id} "{provider_id}:{admin_id}:{timestamp}" NX PX 30000

- NX        = Set only if key does NOT exist (atomic in Redis)
- PX 30000  = 30-second TTL as safety net against orphaned locks

If SETNX returns 1 (key was set):   This admin won the lock. Proceed to MySQL commit.
If SETNX returns 0 (key exists):    Another admin accepted first.
                                    Return HTTP 409 DISPATCH_LOCK_CONFLICT.
                                    App displays: "Request already accepted by another provider."
```

**Layer 2 — MySQL Transaction**

```sql
BEGIN TRANSACTION;
  SELECT status FROM dispatch_requests WHERE id = ? FOR UPDATE;
  -- FOR UPDATE row-locks during transaction; concurrent reads blocked
  IF status != 'PENDING' THEN
    ROLLBACK;
    RETURN 409 CONFLICT;
  END IF;
  UPDATE dispatch_requests
    SET status = 'ACCEPTED',
        accepted_by_provider_id = ?,
        accepted_at = NOW();
  UPDATE dispatch_assignments
    SET status = 'ACCEPTED', ...;
COMMIT;
```

This dual-layer design ensures that even if a Redis TTL edge case allows two admins past Layer 1, the MySQL `FOR UPDATE` lock prevents a double-commit at the database level.

### 11.3 Escalation Timer Architecture

Escalation is managed through Bull, a Redis-backed job queue, ensuring reliability independent of the main API process:

1. When a dispatch notification is sent, a Bull delayed job is added to the `"escalation"` queue with a **3-minute delay**.
2. The job payload contains: `request_id`, `assignment_id`, `escalation_round`, and `search_radius_km`.
3. If the admin accepts before the timer fires, the Bull job is cancelled via `bull.getJob(jobId).remove()` using the stored job reference in Redis.
4. If the timer fires, the Bull worker executes:
   - Marks the current assignment as `ESCALATED`.
   - Expands search radius by 25 km.
   - Identifies the next nearest `AVAILABLE` ambulance (excluding previously notified ones).
   - Creates a new assignment record with `escalation_round + 1`.
   - Initiates a new notification cycle.
5. **Dead-letter queue:** Jobs that fail repeatedly (network errors, DB timeouts) after 3 retries are moved to a `escalation:failed` dead-letter queue. The Super Admin is alerted and an operator can manually retry.
6. Bull uses Redis `RPOPLPUSH` internally — jobs survive process restarts. PM2 auto-restarts the Node.js process on crash; jobs resume immediately.

### 11.4 Multiple Ambulance Request Logic

When a client requests N > 1 ambulances from a single emergency event:

- A single `request_group_id` (UUID) is generated to link all related dispatch records.
- N `dispatch_assignment` records are independently created, each for a different ambulance.
- Each assignment follows its own independent accept/escalate/complete cycle.
- Each assignment has its own escalation timer — they do not share or block each other.
- The fleet manager dashboard displays all N assignments grouped by the `request_group_id`.
- A single ambulance provider may fulfill one or more assignments from the same group.
- If fewer than N ambulances are confirmed en route and the remaining cannot be dispatched, the client and admin are notified of the shortfall with the count of confirmed units.

### 11.5 GPS Data Pipeline

```javascript
// DRIVER APP (every 5 seconds, when status = ACTIVE or EN_ROUTE):
firebase.database().ref(`ambulance_locations/${id}`).set({
  latitude, longitude, heading, speed_kmh,
  status, driver_id, provider_id, request_id,
  low_accuracy: (accuracyMetres > 50),
  updated_at: Date.now()
})

// NODE.JS GPS SYNC WORKER (Firebase listener → Redis):
firebase.ref("ambulance_locations").on("value", snapshot => {
  for (const [id, data] of Object.entries(snapshot.val())) {
    redis.hset(`ambulance:location:${id}`, {
      latitude: data.latitude,
      longitude: data.longitude,
      status: data.status,
      provider_id: data.provider_id,
      driver_id: data.driver_id,
      updated_at: data.updated_at
    })
    redis.expire(`ambulance:location:${id}`, 30)  // 30s TTL
  }
})
// 30s TTL means any ambulance that stops transmitting is treated as OFFLINE
// by the dispatch engine automatically — no manual cleanup needed.

// DISPATCH ENGINE reads from Redis (not Firebase) for speed:
redis.keys("ambulance:location:*")
  → filter status = AVAILABLE
  → apply bounding box
  → pass to Distance Matrix API

// FLEET MANAGER DASHBOARD subscribes directly to Firebase:
firebase.ref("ambulance_locations").on("child_changed", marker => {
  updateMapMarker(marker)  // sub-second visual updates; no polling
})
```

---

## 12. Database Design

### 12.1 MySQL — Core Table Schemas

#### `service_providers`

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | Primary key |
| `name` | VARCHAR(255) | Provider name |
| `type` | ENUM(hospital, independent) | Type of service provider |
| `address` | TEXT | Physical address |
| `contact_phone` | VARCHAR(20) | Primary contact number |
| `email` | VARCHAR(255) | Provider contact email |
| `service_area_radius_km` | DECIMAL(6,2) | Coverage radius; used to filter dispatch eligibility |
| `latitude` | DECIMAL(10,8) | Provider headquarters GPS latitude |
| `longitude` | DECIMAL(11,8) | Provider headquarters GPS longitude |
| `is_active` | TINYINT(1) | Soft-delete flag; inactive providers excluded from dispatch pool |
| `created_by_super_admin_id` | INT FK → users.id | Super admin who created this record |
| `created_at` / `updated_at` | TIMESTAMP | Auto-managed timestamps |

#### `users`

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | |
| `full_name` | VARCHAR(255) | |
| `mobile_number` | VARCHAR(20) UNIQUE | Login credential; must be unique system-wide |
| `password_hash` | VARCHAR(255) | bcrypt hash (cost factor 12) |
| `role` | ENUM(client, dispatcher, driver, fleet_manager, report_analyst, hospital_admin, hospital_system_admin, super_admin) | 8 roles; ordered from lowest to highest privilege for readability |
| `provider_id` | INT FK NULL | NULL for clients and super admin; required for all staff roles |
| `gender` | ENUM(male, female, other) | |
| `date_of_birth` | DATE | Required for clients; optional for staff |
| `profile_photo_url` | VARCHAR(500) | Optional profile image URL |
| `status` | ENUM(active, suspended, deactivated) | Deactivated accounts cannot log in |
| `fcm_token` | VARCHAR(500) | Firebase push notification token; updated on each app launch |
| `refresh_token_hash` | VARCHAR(255) | Hashed refresh token stored server-side for revocation |
| `last_login_at` | TIMESTAMP | Updated on successful authentication |
| `created_by` | INT FK NULL | User ID who created this account (NULL for self-registered clients) |
| `created_at` / `updated_at` | TIMESTAMP | |

#### `ambulances`

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | |
| `provider_id` | INT FK | Owning service provider |
| `registration_number` | VARCHAR(50) UNIQUE | Official vehicle registration |
| `type` | ENUM(basic, advanced, neonatal, bariatric) | Ambulance classification |
| `capacity` | INT | Maximum patients per trip |
| `assigned_driver_id` | INT FK NULL | Currently assigned driver; NULL if unassigned |
| `status` | ENUM(available, dispatched, at_scene, maintenance, offline) | Real-time operational status |
| `is_active` | TINYINT(1) | Deactivated vehicles excluded from dispatch pool |
| `created_at` / `updated_at` | TIMESTAMP | |

#### `dispatch_requests`

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | |
| `request_group_id` | VARCHAR(36) | UUID grouping multiple ambulances from same client event |
| `client_id` | INT FK → users.id | Requesting user (Client or Dispatcher) |
| `placed_by_role` | ENUM(client, dispatcher) | Identifies whether the request was self-placed or dispatcher-placed |
| `on_behalf_of_name` | VARCHAR(255) NULL | Caller/patient name — populated only when `placed_by_role = dispatcher` |
| `on_behalf_of_phone` | VARCHAR(20) NULL | Caller/patient phone — populated only when `placed_by_role = dispatcher` |
| `is_emergency` | TINYINT(1) | 1 = emergency; 0 = non-emergency |
| `emergency_type` | ENUM(road_accident, cardiac, maternity, respiratory, fire_injury, stroke, other) | NULL for non-emergency requests |
| `ambulances_requested` | INT | Number of ambulances needed (1–10) |
| `pickup_latitude` | DECIMAL(10,8) | Client's scene GPS latitude |
| `pickup_longitude` | DECIMAL(11,8) | Client's scene GPS longitude |
| `pickup_address` | TEXT | Reverse-geocoded address (auto-filled) |
| `destination_address` | TEXT NULL | For non-emergency requests only |
| `preferred_provider_id` | INT FK NULL | Client's chosen provider for non-emergency |
| `overall_status` | ENUM(pending, partially_fulfilled, fulfilled, failed, cancelled) | Aggregate status across all assignments |
| `notes` | TEXT | Client notes or special instructions |
| `created_at` / `updated_at` | TIMESTAMP | |

#### `dispatch_assignments`

| Column | Type | Notes |
|---|---|---|
| `id` | INT PK AUTO_INCREMENT | One record per ambulance per dispatch request |
| `request_id` | INT FK → dispatch_requests.id | Parent request |
| `ambulance_id` | INT FK → ambulances.id | Assigned ambulance |
| `driver_id` | INT FK → users.id | Assigned driver |
| `provider_id` | INT FK → service_providers.id | Owning provider of this assignment |
| `admin_accepted_by` | INT FK NULL → users.id | Admin who accepted (if accepted) |
| `notified_at` | TIMESTAMP | When notification was sent to driver/admin |
| `accepted_at` / `declined_at` | TIMESTAMP NULL | Acceptance or decline timestamp |
| `en_route_at` | TIMESTAMP NULL | Driver confirmed en route |
| `arrived_scene_at` | TIMESTAMP NULL | Driver arrived at scene |
| `client_loaded_at` | TIMESTAMP NULL | Client loaded into ambulance |
| `arrived_hospital_at` | TIMESTAMP NULL | Arrived at receiving facility |
| `completed_at` | TIMESTAMP NULL | Job completed |
| `escalation_round` | INT DEFAULT 1 | Round number; increments on each escalation |
| `breakdown_reported` | TINYINT(1) DEFAULT 0 | 1 if breakdown flagged |
| `status` | ENUM(notified, accepted, declined, en_route, at_scene, client_loaded, arrived_hospital, completed, escalated, failed) | |

#### `audit_logs`

| Column | Type | Notes |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | Large PK for high-volume log table |
| `actor_user_id` | INT FK NULL | NULL for automated system events |
| `actor_role` | VARCHAR(50) | Role of the performing user or `"SYSTEM"` |
| `provider_id` | INT FK NULL | Owning provider context (NULL for super admin / system events) |
| `event_type` | VARCHAR(100) | e.g., `DISPATCH_ACCEPTED`, `ACCOUNT_SUSPENDED`, `ESCALATION_TRIGGERED` |
| `entity_type` | VARCHAR(50) | e.g., `dispatch_request`, `user`, `ambulance` |
| `entity_id` | INT | ID of the affected record |
| `description` | TEXT | Human-readable summary of the event |
| `metadata` | JSON | Structured additional data (e.g., previous/new values) |
| `ip_address` | VARCHAR(45) | IPv4 or IPv6 of the request origin |
| `created_at` | TIMESTAMP | Write-once; no `updated_at` — logs are immutable |

### 12.2 Recommended Database Indexes

```sql
-- Users: login lookup
CREATE INDEX idx_users_mobile ON users(mobile_number);
CREATE INDEX idx_users_provider_role ON users(provider_id, role, status);

-- Ambulances: dispatch pool query
CREATE INDEX idx_ambulances_provider_status ON ambulances(provider_id, status, is_active);

-- Dispatch requests: client/dispatcher history
CREATE INDEX idx_dispatch_client ON dispatch_requests(client_id, created_at DESC);
CREATE INDEX idx_dispatch_group ON dispatch_requests(request_group_id);
CREATE INDEX idx_dispatch_placed_by ON dispatch_requests(placed_by_role, client_id);

-- Dispatch assignments: active jobs per provider
CREATE INDEX idx_assign_provider_status ON dispatch_assignments(provider_id, status);
CREATE INDEX idx_assign_request ON dispatch_assignments(request_id);
CREATE INDEX idx_assign_driver ON dispatch_assignments(driver_id, status);

-- Audit logs: frequent filter patterns
CREATE INDEX idx_audit_provider_type ON audit_logs(provider_id, event_type, created_at DESC);
CREATE INDEX idx_audit_actor ON audit_logs(actor_user_id, created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);
```

### 12.3 Redis Key Structures

```
# Active ambulance GPS snapshot (updated every 5s; expires 30s after last write)
KEY:   ambulance:location:{ambulance_id}
TYPE:  Hash
VALUE: { latitude, longitude, heading, speed_kmh, status,
          provider_id, driver_id, request_id, low_accuracy, updated_at }
TTL:   30 seconds (auto-expires if driver stops transmitting → treated as OFFLINE)

# Dispatch acceptance lock (prevents race conditions)
KEY:   dispatch:lock:{request_id}
TYPE:  String
VALUE: "{provider_id}:{admin_id}:{timestamp}"
SET:   SETNX (atomic set-if-not-exists) with PX 30000
TTL:   30 seconds safety net; deleted immediately on job completion

# Bull escalation timer job reference
KEY:   dispatch:escalation:{assignment_id}
TYPE:  String
VALUE: "{bull_job_id}"
TTL:   3 minutes (matches the Bull job delay)

# Driver session / online status
KEY:   driver:session:{user_id}
TYPE:  Hash
VALUE: { ambulance_id, status, last_active }
TTL:   24 hours (refreshed on each GPS update)

# Consecutive decline counter (auto-break threshold)
KEY:   driver:declines:{user_id}
TYPE:  String (integer)
VALUE: "0" to "3"
TTL:   8 hours (shift window; resets each shift)
```

### 12.4 Firebase Realtime Database Structure

```json
{
  "ambulance_locations": {
    "{ambulance_id}": {
      "latitude": 2.7809,
      "longitude": 32.2990,
      "heading": 45,
      "speed_kmh": 60,
      "status": "en_route",
      "driver_id": 45,
      "provider_id": 12,
      "request_id": 301,
      "low_accuracy": false,
      "updated_at": 1714000000
    }
  },
  "dispatch_state": {
    "{provider_id}": {
      "{assignment_id}": {
        "status": "pending",
        "emergency_type": "cardiac",
        "client_location": { "lat": 2.78, "lng": 32.30 },
        "ambulances_requested": 2,
        "notified_at": 1714000000,
        "fulfilled": false
      }
    }
  }
}
```

**Firebase Security Rules** — each driver can only write to their own ambulance node; reads are restricted to authenticated users of the same provider:

```json
{
  "rules": {
    "ambulance_locations": {
      "$ambulance_id": {
        ".write": "auth != null && auth.token.ambulance_id == $ambulance_id",
        ".read":  "auth != null && auth.token.provider_id == data.child('provider_id').val()"
      }
    }
  }
}
```

---

## 13. API Design

### 13.1 API Versioning

All endpoints are prefixed with `/api/v1/`. When breaking changes are needed, a `/api/v2/` prefix is introduced while v1 remains supported for a deprecation window. Version is also returned in all response headers:

```
X-API-Version: 1.0
```

### 13.2 Response Envelope

```json
// Success response
{
  "success": true,
  "data": { "..." : "..." },
  "message": "Request dispatched successfully.",
  "meta": { "page": 1, "total": 48, "per_page": 20 }
}

// Error response
{
  "success": false,
  "error": {
    "code": "DISPATCH_LOCK_CONFLICT",
    "message": "This request has already been accepted by another provider.",
    "details": null
  }
}
```

### 13.3 Key API Endpoints

| Method | Endpoint | Auth Role | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | System health check — DB, Redis, Firebase connectivity |
| `GET` | `/api/v1/ready` | Public | Readiness probe for load balancer |
| **Auth** | | | |
| `POST` | `/api/v1/auth/register` | Public | Client self-registration |
| `POST` | `/api/v1/auth/login` | Public | Authenticate → JWT + refresh token |
| `POST` | `/api/v1/auth/refresh` | Authenticated | Rotate refresh token → new JWT |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revoke refresh token server-side |
| `POST` | `/api/v1/auth/otp/request` | Public | Request OTP for password reset |
| `POST` | `/api/v1/auth/otp/verify` | Public | Verify OTP and reset password |
| **Emergency Dispatch** | | | |
| `POST` | `/api/v1/dispatch/emergency` | Client, Dispatcher | Initiate emergency ambulance request (mobile or web for Dispatcher) |
| `GET` | `/api/v1/dispatch/my-requests` | Client, Dispatcher | Own submitted request history |
| `PATCH` | `/api/v1/dispatch/assignments/:id/accept` | Hosp. Admin, Hosp. Sys. Admin, Super Admin | Accept dispatch assignment (atomic lock) |
| `PATCH` | `/api/v1/dispatch/assignments/:id/decline` | Hosp. Admin, Hosp. Sys. Admin, Super Admin | Decline dispatch assignment |
| `PATCH` | `/api/v1/dispatch/assignments/:id/status` | Driver | Update job status milestone |
| `POST` | `/api/v1/dispatch/assignments/:id/breakdown` | Driver | Report vehicle breakdown → triggers re-dispatch |
| `GET` | `/api/v1/dispatch/active` | Hosp. Admin, Hosp. Sys. Admin, Fleet Mgr | Active dispatches for own organization |
| **Non-Emergency Booking** | | | |
| `POST` | `/api/v1/bookings` | Client, Dispatcher | Place non-emergency booking (mobile or web) |
| `GET` | `/api/v1/bookings` | Client, Dispatcher, Hosp. Admin, Hosp. Sys. Admin | List bookings (scoped by role) |
| `GET` | `/api/v1/bookings/:id` | Client, Dispatcher, Hosp. Admin, Hosp. Sys. Admin, Super Admin | Booking detail |
| `PATCH` | `/api/v1/bookings/:id/cancel` | Client, Dispatcher (own, ≥1hr before), Hosp. Admin, Hosp. Sys. Admin | Cancel booking |
| `PATCH` | `/api/v1/bookings/:id/confirm` | Hosp. Admin, Hosp. Sys. Admin | Confirm booking with driver assignment |
| `PATCH` | `/api/v1/bookings/:id/propose-adjustment` | Hosp. Admin, Hosp. Sys. Admin | Propose schedule/detail adjustment |
| `PATCH` | `/api/v1/bookings/:id/decline` | Hosp. Admin, Hosp. Sys. Admin | Decline booking |
| `GET` | `/api/v1/bookings/:id/messages` | Client, Dispatcher, Hosp. Admin, Hosp. Sys. Admin | Fetch message thread |
| `POST` | `/api/v1/bookings/:id/messages` | Client, Dispatcher, Hosp. Admin, Hosp. Sys. Admin | Send message in booking thread |
| **Fleet Management** | | | |
| `GET` | `/api/v1/fleet/live` | Hosp. Admin, Hosp. Sys. Admin, Fleet Mgr, Super Admin | Live ambulance positions (from Redis) |
| `GET` | `/api/v1/fleet/ambulances` | Hosp. Admin, Hosp. Sys. Admin, Fleet Mgr | List ambulances in own organization |
| `POST` | `/api/v1/fleet/ambulances` | Hosp. Admin, Hosp. Sys. Admin | Register new ambulance |
| `PATCH` | `/api/v1/fleet/ambulances/:id/status` | Fleet Mgr, Hosp. Admin, Hosp. Sys. Admin | Update ambulance operational status |
| `PATCH` | `/api/v1/fleet/ambulances/:id/assign-driver` | Hosp. Admin, Hosp. Sys. Admin | Assign driver to ambulance |
| **User Management** | | | |
| `POST` | `/api/v1/users` | Hosp. Admin (limited roles), Hosp. Sys. Admin, Super Admin | Create staff account |
| `GET` | `/api/v1/users` | Hosp. Admin, Hosp. Sys. Admin, Super Admin | List users (scoped by role) |
| `GET` | `/api/v1/users/:id` | Hosp. Admin, Hosp. Sys. Admin, Super Admin | User detail |
| `PATCH` | `/api/v1/users/:id/status` | Hosp. Admin (limited), Hosp. Sys. Admin, Super Admin | Suspend / reactivate / deactivate |
| `PATCH` | `/api/v1/users/:id/password` | Authenticated (own), Hosp. Admin+ (others) | Change password |
| `PATCH` | `/api/v1/users/:id/availability` | Driver (own), Hosp. Admin+ (override) | Update driver availability |
| **Provider Management** | | | |
| `POST` | `/api/v1/providers` | Super Admin | Create new service provider tenant |
| `GET` | `/api/v1/providers` | Super Admin | List all service providers |
| `GET` | `/api/v1/providers/public` | Public (Client, Dispatcher) | List active providers for non-emergency browsing |
| `PATCH` | `/api/v1/providers/:id/config` | Hosp. Sys. Admin (own), Super Admin | Update per-provider configuration |
| **Reporting & Audit** | | | |
| `GET` | `/api/v1/audit-logs` | Hosp. Admin, Hosp. Sys. Admin, Report Analyst, Super Admin | Query audit logs with filters |
| `GET` | `/api/v1/audit-logs/export` | Hosp. Admin, Hosp. Sys. Admin, Report Analyst, Super Admin | Export audit logs CSV/PDF |
| `GET` | `/api/v1/reports/dispatch` | Hosp. Admin, Fleet Mgr, Hosp. Sys. Admin, Report Analyst, Super Admin | Dispatch statistics and analytics |
| `GET` | `/api/v1/reports/export` | Hosp. Admin, Fleet Mgr, Hosp. Sys. Admin, Report Analyst, Super Admin | Export filtered dispatch report |
| **System** | | | |
| `POST` | `/api/v1/broadcast` | Hosp. Admin (own org), Hosp. Sys. Admin (own org), Super Admin (all) | Send push notification |
| `GET` | `/api/v1/system/dead-letter` | Super Admin | View failed Bull jobs |
| `POST` | `/api/v1/system/dead-letter/:id/retry` | Super Admin | Retry a failed Bull job |

### 13.4 Rate Limiting Rules

| Endpoint | Limit | Window | Action on Exceed |
|---|---|---|---|
| `/api/v1/auth/login` | 5 attempts | 15 minutes per IP | 15-minute IP lockout; alert logged to audit trail |
| `/api/v1/auth/otp/request` | 3 attempts | 30 minutes per mobile number | HTTP 429; prevents OTP spam/abuse |
| `/api/v1/dispatch/emergency` (Client) | 3 requests | 1 minute per user | HTTP 429; client notified to wait |
| `/api/v1/dispatch/emergency` (Dispatcher) | 20 requests | 1 minute per user | Higher limit — dispatchers handle multiple callers per shift |
| `/api/v1/bookings` (Client) | 10 requests | 1 hour per user | HTTP 429 after threshold |
| `/api/v1/bookings` (Dispatcher) | 50 requests | 1 hour per user | Higher limit — dispatchers place bookings on behalf of many patients |
| `/api/v1/bookings/:id/messages` | 60 messages | 1 minute per user | HTTP 429; prevents message spam in booking thread |
| `/api/v1/reports/export` | 10 exports | 1 hour per user | HTTP 429; prevents bulk data scraping |
| `/api/v1/audit-logs/export` | 5 exports | 1 hour per user | HTTP 429; sensitive data rate limit |
| All authenticated routes | 200 requests | 1 minute per user | HTTP 429 with `Retry-After` header |
| Admin / bulk operations | 60 requests | 1 minute per user | HTTP 429 |

---

## 14. Mobile Application Design

### 14.1 Role-Adaptive Interface

A single React Native application serves all mobile roles. The screen set rendered after login is determined entirely by the `role` claim in the JWT. No role-specific content is bundled or exposed to users of other roles.

### 14.2 Screen Architecture by Role (Mobile App)

| Role | Key Screens |
|---|---|
| **Client** | Splash / Onboarding → Registration (OTP verification) → Login → Home Dashboard (Emergency Button + Normal Request shortcut) → Emergency Request (map pin confirm, emergency type, count, hold-to-confirm) → Normal Request (provider browse, booking form with map, messaging thread) → My Bookings (history, status, live tracking on day of service) → Profile (edit name/photo, change password) |
| **Dispatcher** | Login → Home Dashboard (Emergency Request button + Normal Booking button + Active Submissions panel) → Emergency Request for Caller (map pin, emergency type, count, `on_behalf_of` name + phone fields) → Normal Booking for Patient (provider browse, booking form with map, `on_behalf_of` fields, messaging) → My Submissions (history of all dispatcher-placed requests with live status) → Profile (change password) |
| **Driver** | Login → Home (availability toggle, current assignment card, consecutive decline counter badge) → Incoming Dispatch (client location on map, emergency type, distance, Accept/Decline, 60s countdown timer) → Navigation (full-screen Google Maps to scene) → Job Progress (milestone action buttons: Arrived at Scene → Client Loaded → Arrived at Hospital → Complete) → Breakdown Report → Job History → Profile |
| **Hospital Admin** | Login → Dashboard (incoming alert badges, live org map with ambulance markers) → Emergency Request Detail (client/dispatcher location, emergency type, fleet ambulance selector, system suggestion, Accept/Decline) → Non-Emergency Booking Queue (list of pending bookings, Confirm/Adjust/Decline) → Booking Detail (driver assignment, message thread) → Staff Management (create, edit, suspend, reset password for Driver/Fleet Mgr/Dispatcher/Analyst) → Ambulance Management (register, assign driver, update status) → Dispatch History → Profile |
| **Hospital Sys Admin** | All Hospital Admin screens + Provider Configuration (escalation timeout, service area radius, notification templates) + Account Management Override (full org including Hospital Admin accounts) + Organizational Analytics → Profile |
| **Super Admin** | System Dashboard (cross-tenant live stats: active providers, live dispatches, total ambulances, dead-letter queue depth) → Provider Management (create, configure, activate/deactivate tenants) → Cross-Tenant User Management (search by mobile number across all providers) → System Configuration (global defaults, Google Maps key, escalation defaults) → Broadcast Center → Audit Log Viewer (all tenants) → Dead-letter Queue Monitor → Profile |

### 14.3 Emergency Button — UX Requirements

```
Emergency Button Design Specification
──────────────────────────────────────
Placement:       Full-width, prominently visible red button on the Home screen.
                 No scrolling required to reach it.

Tap depth:       1 tap from home screen (2 taps from app launch including login).

Confirmation:    After tap, a confirmation modal appears showing the captured GPS
                 location on a mini-map. The client can drag the pin to correct
                 their location before confirming.

Hold-to-confirm: Optional hold-for-2-seconds interaction prevents accidental activations.
                 A fill-animation ring provides visual feedback of the hold progress.

Offline state:   If no internet connection is detected, button is disabled and shows:
                 "No connection. Call emergency services: [local number]"

Accessibility:   Minimum touch target 48×48dp. High-contrast label. Screen reader support.
```

### 14.4 GPS Transmission (Driver App)

- GPS is published to Firebase Realtime DB every **5 seconds** when driver status is `Available` or `Dispatched`.
- An Expo background task (`BackgroundFetch` + `TaskManager`) ensures GPS continues transmitting when the app is minimized.
- If GPS accuracy is below 50 metres, the coordinate is still published but tagged with `low_accuracy: true` in Firebase, and the fleet manager map shows a dashed-border marker.
- GPS transmission stops automatically when driver status is set to `Offline`.
- On reconnect after a connectivity gap, the app flushes any queued coordinates in chronological order to Firebase.

---

## 15. Web Application Design

The web application serves **six distinct role-based views** under a single React.js + Vite codebase. The view rendered after login is determined by the JWT `role` claim. Each view is a separate route group with its own navigation structure. Roles with no web access (Driver) are redirected to a "please use the mobile app" page if they attempt web login.

### 15.1 Client — Non-Emergency Booking Web Portal

The client web portal provides access exclusively to non-emergency booking functionality. Emergency requests are mobile-only for clients due to the GPS dependency and urgency of the hold-to-confirm UX.

- **Home Page:** Welcome panel with a prominent "Book an Ambulance" button, a summary of recent bookings (status chips), and a link to active booking tracking if a booking is in progress.
- **Provider Browse:** Card grid of all active service providers with name, type (hospital/independent), service area, and contact number. Searchable by name. Clicking a card opens the booking form.
- **Booking Form (side-by-side layout):**
  - Left panel: Interactive Google Map for pickup location pin (drag to adjust) + text address auto-fill via Reverse Geocoding.
  - Right panel: Date/time picker, destination address field, ambulance count selector (1–10), reason/notes text area, Submit button.
- **My Bookings:** Table of all submitted bookings with columns: Booking ID, Provider, Scheduled Date, Status (chip), Ambulance Count, Actions. Filterable by status and date range. Each row expands to show full details and opens the message thread.
- **Booking Detail + Message Thread:** Two-column layout. Left: booking summary card (driver name, ambulance registration, scheduled time, status timeline). Right: chat-style message thread with the provider admin, real-time via Socket.IO. Compose box at the bottom.
- **Live Tracking (day of service):** When driver status transitions to `DEPARTED`, a live tracking panel appears within the booking detail page — embedded Google Map with the driver's marker updating every 5 seconds from Firebase.
- **Profile:** View and edit name, profile photo. Change password form.

### 15.2 Dispatcher — Web Console

The Dispatcher web console is designed for a call-center workstation with a wider screen. It mirrors dispatcher mobile functionality with a more efficient desktop layout.

- **Home Dashboard:** Three panels side by side:
  - Left: "Place Emergency Request" button (large, red) + "Place Non-Emergency Booking" button.
  - Centre: "Active Submissions" real-time list — all open requests placed by this dispatcher with live status badges and elapsed time counters.
  - Right: Quick-stats for the current shift (total requests placed, completed, in progress).
- **Emergency Request Form:** Full-page form with embedded Google Map for caller location pin. Fields: emergency type, ambulance count, `on_behalf_of_name`, `on_behalf_of_phone`, and additional notes. Submit sends the request through the identical dispatch engine flow.
- **Non-Emergency Booking Form:** Same side-by-side layout as the client portal, with the addition of `on_behalf_of_name` and `on_behalf_of_phone` fields at the top.
- **My Submissions:** Full history table of all dispatcher-placed requests (both emergency and non-emergency), filterable by type, status, and date. Clicking a row opens the request/booking detail and message thread.
- **Message Threads:** Inbox view listing all active booking message threads with unread badge counts. Clicking opens the full thread in a split-panel layout.

### 15.3 Fleet Manager Dashboard

The Fleet Manager web dashboard is the primary operational monitoring tool for live ambulance management:

- **Live Map Panel:** Google Maps with real-time ambulance markers color-coded by status: Green = Available, Blue = En Route, Orange = At Scene, Red = Breakdown, Grey = Offline/Maintenance. Dashed-border markers indicate low-accuracy GPS.
- **Marker Click Detail:** Driver name, ambulance registration, current status, GPS speed, last update timestamp, distance from provider headquarters.
- **Dispatch Table:** Real-time updating table of all active/pending dispatches with sortable columns: Request ID, Type, Emergency Type, Client Area, Assigned Ambulance, Driver, Status, Elapsed Time.
- **Status Filter Bar:** Filter by status, ambulance, driver, date range. Filters apply simultaneously to both map markers and dispatch table.
- **GPS Stale Warning:** If an ambulance's `updated_at` is older than 30 seconds, the marker tooltip reads: "GPS signal lost — last known position [X seconds ago]."
- **Ambulance Status Controls:** Click any ambulance in the table → update operational status (e.g., Under Maintenance, Available).
- **Export Panel:** Download filtered dispatch history as CSV or PDF.

### 15.4 Hospital Admin Web Dashboard

The Hospital Admin web view provides both operational request management and organizational administration:

- **Incoming Requests Panel:** Real-time alert feed of pending emergency and non-emergency requests for the organization. Each alert card shows: client/dispatcher name, emergency type, distance to nearest available ambulance, time elapsed since notification. Accept/Decline buttons with ambulance selector dropdown.
- **Live Organization Map:** Google Maps panel showing all organization ambulances with same color-coding as the Fleet Manager view.
- **Non-Emergency Booking Queue:** Table of pending non-emergency bookings requiring admin action. Filter by date, status. Confirm/Propose Adjustment/Decline actions per row.
- **Staff Management:** Create, edit, suspend accounts for Drivers, Fleet Managers, Dispatchers, and Report Analysts. Password reset capability. Table with filters.
- **Ambulance Management:** Register new ambulances, assign drivers, update status. Table with ambulance details.
- **Dispatch History:** Full history for the organization with advanced filters and export.
- **Message Threads Inbox:** Aggregated view of all active non-emergency booking message threads for the organization.

### 15.5 Hospital System Admin Web Dashboard

All Hospital Admin screens plus:

- **Provider Configuration Panel:** Edit escalation timeout (minutes), service area radius (km), notification templates (SMS/FCM text), and dispatch eligibility settings.
- **Full Account Management:** Includes Hospital Admin account management (create, suspend, deactivate). Hospital Sys Admin cannot modify other Sys Admin accounts.
- **Organizational Analytics:** Charts for response time trends, escalation rate, driver performance, fleet utilization. Powered by Recharts.
- **Report Analyst Management:** Create and manage Report Analyst accounts for the organization.

### 15.6 Report Analyst Dashboard

Strictly read-only. No action buttons or write forms exist in this view.

- **Analytics Overview:** KPI cards — average response time (min), dispatch success rate (%), escalation rate (%), fleet utilization (%), total dispatches this month.
- **Response Time Chart:** Line chart of average response time per day over selected date range (Recharts).
- **Dispatch Volume Chart:** Bar chart of dispatches per day broken down by emergency type.
- **Driver Performance Table:** Per-driver metrics: total jobs, average scene arrival time, completion rate, decline rate. Sortable. Exportable.
- **Fleet Utilization Table:** Per-ambulance metrics: total jobs, total hours dispatched, breakdown incidents, maintenance days. Exportable.
- **Audit Log Viewer:** Filterable by date, event type, actor role, entity. Paginated (100 per page). Export to CSV or PDF. Read-only — no actions available.
- **Export Centre:** One-click exports for all report types with date range selector.

### 15.7 Super Admin Web Console

- **System Overview Panel:** Total active providers, live dispatches across all tenants, registered ambulances system-wide, registered users, API uptime, total dispatches today, dead-letter queue depth.
- **Provider Management:** Create, configure, activate, deactivate provider tenants. Per-provider stats panel. Drill into any provider's users and ambulances.
- **Cross-Tenant User Management:** Search any user by mobile number across all tenants. View account details, modify status, force password reset.
- **System Configuration:** Global defaults — escalation timeout, initial search radius, radius expansion step, Google Maps API key, FCM service account.
- **Broadcast Centre:** Send push notification to: all users system-wide, all users in a specific provider, or all users of a specific role across all providers.
- **Audit Log Viewer:** Full cross-tenant audit log with all filters. Exportable.
- **Dead-Letter Monitor:** Table of failed Bull jobs with columns: Job ID, Queue, Payload (expandable JSON), Failure Reason, Failed At, Retry Count. Retry and Discard actions per row.

---

## 16. Security Design

### 16.1 Authentication & Token Management

| Component | Specification |
|---|---|
| Password hashing | bcrypt with cost factor 12 (≈ 250ms per hash; resistant to GPU brute-force) |
| Access token | JWT — signed with **RS256** (asymmetric RSA); expires 15 minutes; payload: `user_id`, `role`, `provider_id` |
| Refresh token | Opaque random 256-bit token; stored as bcrypt hash in `users` table; expires 30 days; **rotated on every use** |
| Token revocation | Refresh tokens stored server-side and revocable immediately on account suspension or manual logout |
| Login lockout | 5 failed attempts per IP per 15 minutes → IP blocked for 15 minutes; event logged to audit trail |
| OTP reset | 6-digit OTP sent via SMS to registered mobile number; expires in **5 minutes**; single use; max 3 attempts per 30-minute window |

### 16.2 Authorization

- Every API route is decorated with two middleware layers: `authMiddleware` (validates JWT) and `rbacMiddleware` (checks role permissions).
- Multi-tenancy enforcement: a `tenantGuard` middleware appends `WHERE provider_id = :pid` to all queries involving provider-scoped data.
- Attempting to access another tenant's resources by forging an ID in the URL path returns HTTP `403 Forbidden` — the system does not reveal whether the resource exists (prevents enumeration attacks).

### 16.3 Input Validation & Injection Prevention

- All API request bodies are validated against **Joi schemas** before reaching business logic. Invalid requests return HTTP `422` with detailed error messages.
- All database queries use **Sequelize parameterized queries** — raw string concatenation is prohibited in the codebase. SQL injection is structurally prevented.
- GPS coordinates received from clients are validated to be within plausible geographic bounds (Uganda bounding box: lat 4.2°N to -1.5°S, lng 29.5°E to 35.1°E) before dispatch calculation.
- FCM tokens and device data are sanitized before storage.
- File uploads (profile photos) are restricted to JPEG/PNG, max 2 MB, stored in a CDN bucket — never served from the API server directly.

### 16.4 Transport Security

- All HTTP traffic is served over **HTTPS (TLS 1.2 minimum)**. HTTP requests are redirected to HTTPS at the load balancer level.
- Firebase SDK enforces TLS internally for all Realtime DB and FCM communications.
- **HSTS** (HTTP Strict Transport Security) headers are set with `max-age` of 1 year and `includeSubDomains`.
- **CORS** policy: only the production web app domain and mobile app origins are allowed. Wildcard `*` is never used in production.

### 16.5 Data Privacy

- Client GPS coordinates are used only for dispatch calculation and are never exposed to other clients or drivers beyond what is operationally necessary.
- Driver GPS data is only visible to administrators and fleet managers of the driver's own organization, and to the Super Admin.
- Personal data (name, mobile number, date of birth) is never returned in list endpoints — only IDs and non-sensitive fields. Full profile data requires a specific, role-gated detail endpoint.
- Passwords and refresh tokens are never logged. JWT payloads contain no sensitive personal data beyond the minimal identifiers required for authorization.

---

## 17. Real-Time Communication Design

### 17.1 Communication Channel Map

| Channel | Technology | Direction | Use Cases |
|---|---|---|---|
| GPS Location Stream | Firebase Realtime DB | Driver App → Firebase → Dashboard | Live ambulance position updates every 5 seconds |
| Push Notifications | Firebase Cloud Messaging | Server → Mobile App (background) | Emergency dispatch, acceptance, escalation, milestones, account events |
| Dashboard Live Updates | Socket.IO (WebSocket) | Server → Web Dashboard (foreground) | Dispatch status changes, new incoming requests, map marker updates |
| In-App Alerts | Socket.IO | Server → Mobile App (foreground) | Request accepted/declined, escalation notifications, job status changes |
| In-App Messaging | REST + Socket.IO | Client ↔ Admin | Non-emergency booking negotiations |

### 17.2 FCM Notification Catalogue

| Event | Recipients | Priority |
|---|---|---|
| Emergency request created | Nearest driver + provider admin | Critical (FCM high-priority) |
| Request accepted | Client; all other notified providers | High |
| Request escalated (timeout/decline) | Next nearest driver + admin | Critical (FCM high-priority) |
| Driver en route | Client, admin, fleet manager | High |
| Driver arrived at scene | Client, admin | Medium |
| Client loaded | Admin, fleet manager | Medium |
| Job completed | Client, admin | Medium |
| Vehicle breakdown reported | Admin, fleet manager | High (FCM high-priority) |
| Non-emergency booking confirmed | Client, driver | Medium |
| Account suspended | Affected user | High |
| No ambulances available | Client + Super Admin | High |
| System broadcast | All users / filtered segment | Low |
| Dead-letter job alert | Super Admin | High |

### 17.3 Fallback Strategy for Firebase Outage

```
If Firebase Realtime DB is unavailable:
  • Dispatch engine falls back to last GPS snapshot in Redis (up to 30s old).
  • Fleet manager map shows banner: "Live tracking unavailable — showing last known positions."
  • Each ambulance marker displays its last_updated timestamp so operators know data age.
  • Circuit breaker (opossum) opens after 3 consecutive Firebase failures; re-tests every 30s.

If FCM push notifications fail:
  • Server retries FCM delivery with exponential backoff (1s → 2s → 4s; up to 3 retries).
  • After 3 failures, event logged as NOTIFICATION_FAILED in the audit trail.
  • Socket.IO in-app alerts are always sent in parallel as a secondary channel for foreground users.
  • A missed-notification reconciliation job runs every 60 seconds, checking for PENDING
    dispatches that have not received an admin response and re-sending notifications if needed.
  • Failed notifications are added to the dead-letter queue for Super Admin review.
```

---

## 18. Risk Assessment & Mitigation

| Risk | Likelihood | Impact | Mitigation Strategy |
|---|---|---|---|
| No available ambulances at time of request | Medium | Critical | Client receives immediate notification with local emergency number. Event logged. Super Admin alerted to coverage gap. Escalation log helps identify gaps. |
| Driver app GPS failure during active dispatch | Medium | High | Last known Redis GPS value used (timestamped). Fleet manager and admin alerted via Socket.IO. Driver prompted to re-enable GPS. |
| Firebase Realtime DB outage | Low | High | Redis fallback for dispatch engine. Dashboard shows last-known positions with age indicator. Circuit breaker prevents cascade. |
| Admin non-responsiveness (3-min timeout) | Medium | High | Bull queue escalation handles automatically. Search radius expands per round. All events logged. |
| Concurrent accept race condition | Low | Critical | Redis SETNX + MySQL `FOR UPDATE` transaction. Tested under concurrent load. Second attempt returns clear HTTP 409. |
| Data breach / unauthorized access | Low | Critical | JWT (RS256), bcrypt passwords, TLS 1.2+, rate limiting, tenant isolation at ORM, no raw SQL concatenation, CORS policy. |
| Incorrect GPS from client device | Medium | Medium | Client shown their pin on map before confirming. Can drag pin to correct. GPS accuracy metadata captured. |
| Driver repeatedly declines requests | Low | Medium | After 3 consecutive declines, driver status auto-set to On Break and admin alerted. Decline patterns visible in reporting. |
| Escalation exhausts all providers (mass casualty) | Low | Critical | Full exhaustion event logged and Super Admin notified. Client receives emergency services contact number. Never silently fails. |
| Bull queue server crash during active timer | Low | High | Bull uses Redis persistence — jobs survive process restart. PM2 cluster mode auto-restarts. Jobs resume immediately. Dead-letter queue captures unrecoverable failures. |
| Google Maps API quota exceeded | Low | High | Bounding box pre-filter reduces API calls by 60–80%. Quota alerts configured in Google Cloud Console. Fallback: Haversine straight-line distance used if Distance Matrix unavailable. |
| OTP abuse / SMS spam | Medium | Medium | 3 OTP requests per 30-minute window per mobile number. Rate limit enforced at API and SMS provider level. |

---

## 19. Implementation Roadmap

| Phase | Period | Deliverables |
|---|---|---|
| **Phase 1: Foundation** | Weeks 1–4 | Git repository + branching strategy; MySQL schema + indexes; Node.js/Express project scaffolding with `/api/v1/` routing; JWT (RS256) authentication module; user management APIs; basic React Native app shell with login and role-based navigation. |
| **Phase 2: Core Dispatch Engine** | Weeks 5–8 | Redis integration; Firebase Realtime DB GPS streaming; bounding box pre-filter + Distance Matrix nearest-ambulance; emergency dispatch API with dual-layer locking; Bull queue escalation with dead-letter queue; FCM + Socket.IO notification service; driver app (incoming request UI, 60s timer, navigation, milestones). |
| **Phase 3: Admin & Fleet Features** | Weeks 9–12 | Hospital admin mobile + web screens (request approval, staff management, ambulance management); fleet manager web dashboard (live Google Maps, dispatch table, filters, export, GPS stale warnings); **client non-emergency web portal** (provider browse, booking form with map, message thread, live tracking); **dispatcher mobile + web console** (emergency request for caller, non-emergency for patient, active submissions panel); **report analyst web dashboard** (read-only analytics, audit log viewer, exports); hospital system admin controls + provider configuration panel; super admin web console. |
| **Phase 4: Audit, Analytics & Hardening** | Weeks 13–16 | Immutable audit logging; reporting + export; analytics dashboards; security hardening (rate limiting review, Joi audit, CORS, HSTS); circuit breaker configuration; performance testing (500 concurrent dispatches); fallback scenario testing. |
| **Phase 5: Testing & Deployment** | Weeks 17–20 | Full integration testing across all user roles; UAT with pilot service providers; bug fixes; PM2 cluster deployment; DNS, HTTPS, Firebase production config; health check endpoints; documentation (user manuals, admin guides, API docs); training sessions. |

### 19.1 Development Milestones

| Milestone | Target Week | Success Criteria |
|---|---|---|
| Authentication system live | Week 4 | All 8 roles can register/login; JWT (RS256) issued; role-based route access enforced; refresh token rotation working; web httpOnly cookie flow verified |
| First successful emergency dispatch | Week 7 | Client → GPS capture → bounding box filter → Distance Matrix → FCM notification → Admin accept → Driver notified (end-to-end in staging) |
| Escalation engine verified | Week 8 | 3-minute timeout triggers escalation; radius expands; 2nd provider notified; round-2 acceptance works; no double-accept possible; dead-letter queue catches failures |
| Fleet dashboard live | Week 11 | Live ambulance map shows GPS updates within 5 seconds; dispatch table updates in real-time; GPS stale warning working |
| Non-emergency booking live (mobile + web) | Week 12 | Full booking → confirm → driver notification flow working on both mobile app and web portal; messaging thread functional on both platforms; Dispatcher on_behalf_of fields captured correctly; live tracking visible on web booking detail page |
| Audit logs verified | Week 14 | All defined events produce log entries; logs searchable and filterable; no log modification possible via any interface |
| Load test passed | Week 16 | 500 concurrent dispatch simulations complete without errors; dispatch notification under 5s at load; Distance Matrix pre-filter confirmed reducing API calls |
| UAT complete | Week 19 | All pilot users trained; no critical bugs outstanding; all use cases verified |
| Production launch | Week 20 | System live on production server; first real dispatch handled; health checks green |

---

## 20. Testing Strategy

### 20.1 Unit Testing

**Backend (Jest):**
- Dispatch engine nearest-ambulance calculation (with and without bounding box pre-filter).
- Haversine bounding box pre-filter correctness for edge cases (equator, near poles).
- Escalation timer cancellation via Bull job ID stored in Redis.
- Joi validation schemas against valid and invalid inputs.
- JWT RS256 generation, verification, and expiry behavior.
- Token rotation: old refresh token invalidated after use.

**Redis locking:** Concurrent SETNX simulation confirming only one lock succeeds; TTL expiry behavior.

**Bull queue:** Delayed job creation, cancellation, worker execution on timeout, and dead-letter routing after 3 retries.

### 20.2 Integration Testing (Supertest)

- **Full emergency dispatch flow:** `POST /api/v1/dispatch/emergency` → check `dispatch_assignment` created → FCM notification queued → simulate accept → Redis lock acquired → MySQL state correct.
- **Escalation flow:** Create dispatch → mock 3-minute timer → verify escalation triggered → radius expanded → second notification sent.
- **Concurrent accept:** Two simultaneous `PATCH /api/v1/dispatch/assignments/:id/accept` → verify exactly one succeeds (HTTP 200) and one returns HTTP 409.
- **Multi-ambulance:** Request N=3 → verify 3 assignment records created → 3 separate notification sets sent.
- **Bounding box filter:** Verify ambulances outside the initial radius are excluded from Distance Matrix calls.

### 20.3 End-to-End Testing

- **Full emergency scenario (Client):** Client login on mobile → emergency button → hold-to-confirm → GPS capture → dispatch engine → admin approval → driver navigation → milestone updates → completion.
- **Escalation scenario:** Admin non-response → 3-minute timer fires → next provider notified → second admin accepts → driver confirmed.
- **Breakdown scenario:** Driver accepts → reports breakdown → re-dispatch triggers → replacement ambulance assigned.
- **Dispatcher emergency scenario:** Dispatcher login on web → "Emergency Request for Caller" form → fills on_behalf_of fields → pins location on map → submits → verify dispatch engine processes identically to client-placed request → verify `placed_by_role = dispatcher` on the DB record.
- **Non-emergency scenario (mobile):** Client login on mobile → books via Normal Request flow → admin confirms → driver notification → live tracking on mobile → completion.
- **Non-emergency scenario (web):** Client login on web portal → browses providers → fills side-by-side booking form → submits → admin proposes adjustment → message thread exchange on web → client confirms → driver notified → live tracking embedded map visible on booking detail page → completion.
- **Dispatcher non-emergency (web):** Dispatcher books for patient on web → on_behalf_of fields captured → admin approves → driver notified → tracking visible in dispatcher's My Submissions.
- **Report Analyst access control:** Report Analyst login on web → verify access to analytics, audit logs, exports → attempt to call any write endpoint directly → verify HTTP 403 returned for all of them.
- **Role isolation (Dispatcher):** Dispatcher login → attempt to access `/api/v1/dispatch/active` (org-wide admin view) → verify HTTP 403 returned.
- **Web token security:** Log in on web → inspect browser storage → verify no token in localStorage or sessionStorage → verify refresh token is only in httpOnly cookie → verify access token is wiped from Redux state on tab close.
- **Token rotation:** Login → refresh → verify old refresh token rejected → new token works.

### 20.4 Performance Testing (Artillery / k6)

- **Load test:** 500 concurrent emergency requests; measure dispatch notification latency distribution (p50, p95, p99). Target: p95 < 5 seconds.
- **GPS stream test:** 200 simultaneous driver GPS updates per second to Firebase; verify Redis sync worker handles without lag.
- **Database performance:** 1000 concurrent `dispatch_assignment` inserts; verify transaction isolation under load.
- **Distance Matrix cost test:** Measure actual Distance Matrix elements called with vs. without bounding box pre-filter; confirm ≥60% reduction in sparse deployment areas.

### 20.5 User Acceptance Testing (UAT)

UAT is conducted with pilot hospital administrators, drivers, and client volunteers using real devices on the staging environment. Defined test scenarios are mapped directly to each use case in Section 10. Feedback is tracked in a bug management system and addressed before production release.

---

## 21. Deployment & Infrastructure

### 21.1 Production Server Setup

```
┌─────────────────────────────────────────────────────────┐
│                    LOAD BALANCER (Nginx)                 │
│         HTTPS termination │ HSTS │ CORS headers          │
└──────────────────────┬──────────────────────────────────┘
                       │
           ┌───────────┴───────────┐
           ▼                       ▼
┌────────────────────┐   ┌────────────────────┐
│   Node.js API      │   │   Node.js API      │
│  (PM2 cluster)     │   │  (PM2 cluster)     │
│  /api/v1/          │   │  /api/v1/          │
└──────────┬─────────┘   └──────────┬─────────┘
           │                        │
           └───────────┬────────────┘
                       │
        ┌──────────────┼──────────────┐
        ▼              ▼              ▼
  ┌──────────┐  ┌──────────┐  ┌──────────────┐
  │ MySQL 8.x│  │ Redis 7.x│  │  Firebase    │
  │ (primary │  │(AOF + RDB│  │  (Google-    │
  │ + replica│  │ persist) │  │  managed)    │
  │ for reads│  └──────────┘  └──────────────┘
  └──────────┘
```

### 21.2 PM2 Configuration

PM2 cluster mode is used to utilize all available CPU cores and provide zero-downtime reloads:

```javascript
// ecosystem.config.js
module.exports = {
  apps: [{
    name: 'ambulink-api',
    script: './src/server.js',
    instances: 'max',        // one process per CPU core
    exec_mode: 'cluster',
    watch: false,
    max_memory_restart: '500M',
    env_production: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }, {
    name: 'ambulink-workers',
    script: './src/workers/index.js',  // Bull workers + GPS sync
    instances: 2,
    exec_mode: 'cluster',
    watch: false
  }]
}
```

### 21.3 Health Check Endpoints

```
GET /api/v1/health
  Response: {
    "status": "healthy",
    "checks": {
      "mysql": "connected",
      "redis": "connected",
      "firebase": "connected",
      "bull_queue_depth": 12,
      "dead_letter_depth": 0
    },
    "uptime_seconds": 86400
  }

GET /api/v1/ready
  Returns 200 OK when the server is ready to accept traffic.
  Returns 503 Service Unavailable during startup or graceful shutdown.
  Used by load balancer for health checks.
```

### 21.4 Environment Configuration

All secrets and environment-specific values are managed via environment variables (never hardcoded):

```
# Core
NODE_ENV=production
PORT=3000
API_VERSION=v1

# MySQL
DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
DB_POOL_MIN=5, DB_POOL_MAX=20

# Redis
REDIS_HOST, REDIS_PORT, REDIS_PASSWORD

# JWT (RS256 keypair paths)
JWT_PRIVATE_KEY_PATH, JWT_PUBLIC_KEY_PATH
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=30d

# Firebase
FIREBASE_PROJECT_ID, FIREBASE_PRIVATE_KEY, FIREBASE_CLIENT_EMAIL

# Google Maps
GOOGLE_MAPS_API_KEY

# Escalation settings (overridable per provider)
DEFAULT_ESCALATION_TIMEOUT_MS=180000
DEFAULT_SEARCH_RADIUS_KM=50
RADIUS_EXPANSION_KM=25
```

---

## 22. System Constraints & Assumptions

| Constraint / Assumption | Detail |
|---|---|
| Internet connectivity required | All real-time dispatch features require active mobile internet on both the client device and the driver device. Offline queuing is available for non-critical actions only. |
| GPS dependency | System dispatch accuracy depends on device GPS signal quality. GPS accuracy degrades indoors, in valleys, and in areas with dense construction. Clients are encouraged to step outside and confirm their pin. |
| Driver app must remain active | GPS streaming requires the driver app to be running (foreground or background via Expo background task). Drivers are trained and operationally required to keep the app active during working shifts. |
| Android-first deployment | Version 1.0 targets Android (dominant platform in target region). iOS support is planned for Version 1.1 after Android UAT is complete. |
| Service provider self-management | AMBULINK coordinates between providers but does not override individual provider policies. Each provider retains operational decision-making authority within their own organization. |
| External service costs at deployment | Google Maps Platform (Distance Matrix, Maps JavaScript API, Navigation SDK) and an SMS gateway (Africa's Talking) incur costs only at production deployment. Development and testing use zero-cost alternatives (OpenRouteService, OpenStreetMap, Africa's Talking Sandbox) throughout. The bounding box pre-filter significantly reduces Distance Matrix call volume at production. |
| Google Maps API key (production only) | A Google Maps Platform API key with Distance Matrix API, Maps JavaScript API, and Navigation SDK billing enabled is required for production deployment. During development, OpenRouteService and OpenStreetMap replace all Google Maps dependencies. Switching providers requires only an environment variable change — no code changes. |
| Africa's Talking Sandbox (development) | SMS OTP messages are sent through the Africa's Talking Sandbox (free) during development and testing. OTPs appear in the sandbox dashboard simulator rather than being delivered to real phones. Switching to the live Africa's Talking account at deployment requires loading a minimum of UGX 5,000 credit. |
| Oracle Cloud Free Tier (staging) | The staging server runs on Oracle Cloud's permanently free tier (2 VMs: 1 OCPU, 1 GB RAM each). This is sufficient for running the full Node.js API, MySQL, and Redis for UAT with pilot providers. Production deployment may require a larger server depending on load. |
| Mobile number uniqueness | Mobile numbers are used as the primary login credential and must be globally unique in the system. OTP verification on registration prevents fraudulent entries. |
| Provider pre-registration | Service providers must be created by the Super Admin before their staff can be onboarded. Self-service provider registration is not supported in Version 1.0. |
| Ambulance GPS via mobile | Version 1.0 uses driver mobile phone GPS exclusively. Hardware GPS tracker devices for ambulances are planned for Version 2.0. |

---

## 23. Conclusion

AMBULINK represents a comprehensive response to the systemic failures in ambulance coordination that cost lives in emergency medical situations across regions with fragmented, under-resourced dispatch infrastructure. By centralizing dispatch intelligence, automating escalation, and enforcing request-locking across all participating service providers, the system eliminates the three core failures — delayed response, duplicate deployment, and provider isolation — through technology rather than operational policy changes.

This v2.2 specification builds on v2.1 with the following additional improvements:

**From v2.1 (retained):**
1. **Bounding box pre-filter** on ambulance GPS data before Distance Matrix API calls — reduces API cost by 60–80%.
2. **Dynamic search radius expansion** (25 km per escalation round) — improves mass casualty coverage.
3. **Dead-letter queue** for failed Bull jobs — prevents silent escalation failures.
4. **RS256 asymmetric JWT signing** — future-safe for microservice token verification.
5. **Refresh token rotation** — limits exposure from token theft.
6. **OTP expiry tightened to 5 minutes** with attempt limits — closes brute-force window.
7. **Circuit breaker pattern** (opossum) — prevents cascade failures from Firebase or Google Maps outages.
8. **PM2 cluster mode** deployment — maximizes CPU utilization with zero-downtime reloads.
9. **Database indexes** explicitly defined — consistent query performance at scale.
10. **Firebase Security Rules** — prevents cross-driver location spoofing.
11. **API versioning** under `/api/v1/` — non-breaking future evolution.
12. **Health check and readiness endpoints** — load balancer integration from day one.

**New in v2.2 — Roles & Access Control:**
13. **Dispatcher (Call Center Agent) role** — fills the real-world gap of patients and callers who cannot operate a mobile app. Dispatchers can place emergency and non-emergency requests on behalf of callers from both mobile and web, with `on_behalf_of_name` and `on_behalf_of_phone` captured on every submission. The dispatch engine treats dispatcher-placed emergency requests identically to client-placed ones.
14. **Report Analyst role** — a read-only web role for compliance officers, performance managers, and external auditors. Zero write access enforced at both the RBAC middleware and database privilege levels. Provides safe data access without any operational risk.
15. **Expanded Access Control Matrix** — 8 roles × 35 permissions, with explicit granularity on: who can create which roles, who can cancel bookings (client vs. admin), who can configure per-provider settings (Sys Admin only, not Hospital Admin), who can assign drivers to ambulances, who can override driver availability, and who can broadcast at org vs. system level.
16. **Role hierarchy and delegation rules** — formally defined to prevent privilege escalation (a Hospital Admin cannot create another Hospital Admin; no role can elevate a user to their own level or above).
17. **Non-emergency booking on both mobile and web** — the full booking lifecycle (browse, form with interactive map, messaging, confirmation, live tracking) is available on both the React Native mobile app and the React.js web portal for Clients and Dispatchers. The web form uses a side-by-side map-and-form layout optimized for desktop use.
18. **Web token security hardened** — web browser refresh tokens stored exclusively in `httpOnly` + `Secure` + `SameSite=Strict` cookies (never localStorage). Access tokens held only in Redux in-memory state. This prevents XSS-based token theft which is a critical exposure in browser environments.
19. **Hospital Admin vs. Sys Admin boundary clarified** — per-provider configuration (escalation timeout, service area radius, notification templates) is now exclusively a Hospital System Admin capability. Hospital Admins cannot modify system settings, closing a privilege boundary that was previously ambiguous.
20. **Booking cancellation authority defined** — clients and dispatchers can cancel their own bookings up to 1 hour before departure; admins can cancel any booking at any time with a mandatory reason in the audit log.

**New in v2.3 — Cost Analysis & Zero-Cost Development Strategy:**
21. **Full cost analysis of every technology** — each component in the stack classified as free (no conditions), free with limits, or requires payment. Two components identified as cost blockers: Google Maps Platform (requires a billing account and card even for the free tier) and SMS OTP gateways (no free production tier exists).
22. **OpenRouteService as zero-cost Distance Matrix replacement** — self-hosted via Docker using free Uganda OpenStreetMap data, providing unlimited road-distance calculations with no API key, no billing account, and no request limits during development. Swapping to Google Maps at deployment is a single environment variable change.
23. **Leaflet.js + OpenStreetMap as zero-cost map replacement** — replaces Google Maps JavaScript API on the web dashboard and Google Maps SDK on mobile during development. All ambulance marker logic, live tracking, and map interaction code is identical between providers.
24. **Africa's Talking Sandbox for OTP development** — the free sandbox simulates SMS delivery in a developer dashboard without sending real messages or incurring any cost. Production switch requires only a username change and credit load (minimum UGX 5,000).
25. **Firebase Local Emulator for load testing** — eliminates the 100-connection limit of the Spark free tier during load tests. Runs on localhost with no limits, no charges, and no internet connection required. All GPS pipeline load tests run against the emulator.
26. **Expo Go eliminates APK build costs** — the full app with all 8 roles runs on any Android device via the free Expo Go app during development and testing. EAS Build's 30 free monthly credits are reserved for UAT and final production APKs only.
27. **ngrok + Oracle Cloud Free Tier for zero-cost staging** — ngrok provides a free HTTPS tunnel from localhost to real mobile devices during development. Oracle Cloud's permanently free tier (2 VMs) provides a staging server for UAT with real pilot hospital staff at no cost.
28. **Provider abstraction design** — all external service calls (distance calculation, map rendering, SMS) are wrapped behind a single abstraction function controlled by an environment variable. This guarantees that switching from free development providers to paid production providers requires no code changes whatsoever.

With a 20-week phased implementation roadmap, 8 clearly defined roles with explicit permission boundaries, non-emergency access on both mobile and web, a zero-cost development strategy covering every component through to full functional testing, comprehensive test coverage including role-isolation and web token security tests, and detailed database, API, and deployment specifications, AMBULINK is positioned for complete development and testing at zero cost — with all payments deferred to the moment of live deployment.

---

*Document prepared by Group 15, Gulu University — Faculty of ICT*
*Supervisor: Mr. Patrick Okot | AMBULINK v2.3 | April 2026*
