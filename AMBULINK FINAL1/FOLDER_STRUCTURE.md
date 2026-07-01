# AMBULINK v2.1 - Complete Folder Structure

## Overview
This document provides the complete folder structure for the AMBULINK Emergency Ambulance Dispatch System, including backend, mobile apps, web dashboard, and supporting infrastructure.

---

## 📁 Root Directory Structure

```
AMBULINK-v2.1/
├── backend/                    # Node.js Express API (89 files)
├── mobile/                     # React Native CLI apps (87 files)
├── web/                        # React web dashboard (45 files)
├── infrastructure/             # Docker, CI/CD, monitoring
├── docs/                       # Documentation
├── scripts/                    # Utility scripts
├── .github/                    # GitHub Actions workflows
├── .gitignore
├── README.md
└── LICENSE
```

---

## 🔧 Backend Structure (89 Files)

```
backend/
├── src/                                    # Source code (68 files)
│   ├── config/                            # Configuration (6 files)
│   │   ├── env.js                         # Environment validation (Joi)
│   │   ├── database.js                    # MySQL pools (primary + replica)
│   │   ├── redis.js                       # Redis Sentinel client
│   │   ├── firebase.js                    # Firebase Admin SDK
│   │   ├── constants.js                   # System constants
│   │   └── logger.js                      # Winston logger
│   │
│   ├── middleware/                        # Middleware (7 files)
│   │   ├── auth.js                        # JWT RS256 authentication
│   │   ├── rbac.js                        # Role-based access control
│   │   ├── rateLimiter.js                 # Rate limiting (5 limiters)
│   │   ├── validate.js                    # Validation error handler
│   │   ├── tenantScope.js                 # Multi-tenant filtering
│   │   ├── errorHandler.js                # Global error handler
│   │   └── logger.js                      # HTTP request logging
│   │
│   ├── routes/                            # API routes (10 files)
│   │   ├── index.js                       # Route aggregator
│   │   ├── authRoutes.js                  # /api/v1/auth
│   │   ├── requestRoutes.js               # /api/v1/requests
│   │   ├── locationRoutes.js              # /api/v1/location
│   │   ├── ambulanceRoutes.js             # /api/v1/ambulances
│   │   ├── userRoutes.js                  # /api/v1/users
│   │   ├── tenantRoutes.js                # /api/v1/tenants
│   │   ├── reportRoutes.js                # /api/v1/reports
│   │   ├── paymentRoutes.js               # /api/v1/payments
│   │   ├── ussdRoutes.js                  # /api/v1/ussd
│   │   └── healthRoutes.js                # /api/v1/health
│   │
│   ├── controllers/                       # Request handlers (10 files)
│   │   ├── authController.js              # Auth operations
│   │   ├── requestController.js           # Request CRUD
│   │   ├── locationController.js          # GPS updates
│   │   ├── ambulanceController.js         # Fleet management
│   │   ├── userController.js              # User management
│   │   ├── tenantController.js            # Tenant management
│   │   ├── reportController.js            # Analytics
│   │   ├── paymentController.js           # Payments
│   │   ├── ussdController.js              # USSD handler
│   │   └── healthController.js            # Health checks
│   │
│   ├── services/                          # Business logic (20 files)
│   │   ├── dispatch/                      # Dispatch services (6 files)
│   │   │   ├── dispatchEngine.js          # Core dispatch logic
│   │   │   ├── haversine.js               # Distance calculation
│   │   │   ├── distanceMatrix.js          # Google Maps API
│   │   │   ├── escalationManager.js       # BullMQ escalation
│   │   │   ├── collisionGuard.js          # Redis locking
│   │   │   └── zeroUnitsFallback.js       # No units handler
│   │   │
│   │   ├── location/                      # Location services (2 files)
│   │   │   ├── locationService.js         # GPS processing
│   │   │   └── gpsValidator.js            # GPS validation
│   │   │
│   │   ├── notification/                  # Notification services (3 files)
│   │   │   ├── fcmService.js              # Firebase push
│   │   │   ├── smsService.js              # Africa's Talking SMS
│   │   │   └── ussdService.js             # USSD state machine
│   │   │
│   │   ├── payment/                       # Payment services (2 files)
│   │   │   ├── momoService.js             # MTN Mobile Money
│   │   │   └── fareCalculator.js          # Dynamic pricing
│   │   │
│   │   ├── reporting/                     # Reporting services (2 files)
│   │   │   ├── reportService.js           # Report queries
│   │   │   └── analyticsService.js        # Real-time analytics
│   │   │
│   │   ├── user/                          # User services (3 files)
│   │   │   ├── userService.js             # User CRUD
│   │   │   ├── authService.js             # Authentication
│   │   │   └── otpService.js              # OTP lifecycle
│   │   │
│   │   ├── audit/                         # Audit services (1 file)
│   │   │   └── auditService.js            # Audit logging
│   │   │
│   │   ├── crypto/                        # Encryption services (1 file)
│   │   │   └── encryptionService.js       # AES-256-CBC
│   │   │
│   │   ├── tenant/                        # Tenant services (1 file)
│   │   │   └── tenantService.js           # Tenant management
│   │   │
│   │   ├── ambulance/                     # Ambulance services (1 file)
│   │   │   └── ambulanceService.js        # Fleet CRUD
│   │   │
│   │   └── request/                       # Request services (1 file)
│   │       └── requestService.js          # Request business logic
│   │
│   ├── validators/                        # Input validation (4 files)
│   │   ├── requestValidator.js            # Request validation
│   │   ├── locationValidator.js           # GPS validation
│   │   ├── userValidator.js               # User validation
│   │   └── tenantValidator.js             # Tenant validation
│   │
│   ├── models/                            # Database models (5 files)
│   │   ├── Request.js                     # Request model
│   │   ├── Ambulance.js                   # Ambulance model
│   │   ├── User.js                        # User model
│   │   ├── Tenant.js                      # Tenant model
│   │   └── ServiceProvider.js             # Service provider model
│   │
│   ├── workers/                           # Background jobs (5 files)
│   │   ├── escalationWorker.js            # 3-min escalation
│   │   ├── retryWorker.js                 # 60s retry loop
│   │   ├── cleanupWorker.js               # Hourly cleanup
│   │   ├── reportWorker.js                # Daily reports
│   │   └── healthCheckWorker.js           # 5-min health checks
│   │
│   ├── utils/                             # Utilities (6 files)
│   │   ├── jwt.js                         # JWT signing/verification
│   │   ├── phoneFormatter.js              # Uganda phone formatting
│   │   ├── errorClasses.js                # Custom error types
│   │   ├── responseFormatter.js           # API response format
│   │   ├── dateHelper.js                  # Date utilities
│   │   └── coordinateHelper.js            # GPS utilities
│   │
│   ├── app.js                             # Express app setup
│   └── server.js                          # Server entry point
│
├── migrations/                            # Database migrations (10 files)
│   ├── 001_create_tenants.js
│   ├── 002_create_users.js
│   ├── 003_create_ambulances.js
│   ├── 004_create_dispatch_requests.js
│   ├── 005_create_dispatch_assignments.js
│   ├── 006_create_audit_log.js
│   ├── 007_create_supporting_tables.js
│   ├── 008_create_maintenance_records.js
│   ├── 009_create_feedback_notifications.js
│   └── 010_create_views_and_events.js
│
├── seeds/                                 # Database seeders (4 files)
│   ├── 001_tenants.js
│   ├── 002_users.js
│   ├── 003_ambulances.js
│   └── 004_system_config.js
│
├── tests/                                 # Tests (11 files)
│   ├── unit/                              # Unit tests (5 files)
│   │   ├── haversine.test.js
│   │   ├── gpsValidator.test.js
│   │   ├── fareCalculator.test.js
│   │   ├── phoneFormatter.test.js
│   │   └── encryptionService.test.js
│   │
│   ├── integration/                       # Integration tests (5 files)
│   │   ├── auth.test.js
│   │   ├── requests.test.js
│   │   ├── location.test.js
│   │   ├── dispatch.test.js
│   │   └── payments.test.js
│   │
│   └── load/                              # Load tests (1 file)
│       └── k6-scenarios.js
│
├── .env.example                           # Environment template
├── .eslintrc.js                           # ESLint config
├── .dockerignore                          # Docker ignore
├── Dockerfile                             # Docker image
├── docker-compose.yml                     # Docker compose
├── package.json                           # Dependencies
├── README.md                              # Documentation
├── IMPLEMENTATION_STATUS.md               # Implementation checklist
└── FIXES_APPLIED.md                       # Fixes documentation
```

---

## 📱 Mobile App Structure (87 Files)

```
mobile/
├── android/                               # Android native (22 files)
│   ├── app/
│   │   ├── src/
│   │   │   └── main/
│   │   │       ├── java/com/ambulink/
│   │   │       │   ├── MainActivity.java
│   │   │       │   ├── MainApplication.java
│   │   │       │   ├── ForegroundService.java
│   │   │       │   └── modules/
│   │   │       │       ├── ForegroundServiceModule.java
│   │   │       │       ├── GPSModule.java
│   │   │       │       └── SQLiteModule.java
│   │   │       │
│   │   │       ├── AndroidManifest.xml
│   │   │       │
│   │   │       └── res/
│   │   │           ├── layout/
│   │   │           │   └── activity_main.xml
│   │   │           ├── values/
│   │   │           │   ├── strings.xml
│   │   │           │   ├── colors.xml
│   │   │           │   └── styles.xml
│   │   │           ├── drawable/
│   │   │           │   ├── ic_launcher.png
│   │   │           │   └── ambulance_marker.png
│   │   │           └── raw/
│   │   │               └── emergency_alert.mp3
│   │   │
│   │   ├── build.gradle
│   │   └── proguard-rules.pro
│   │
│   ├── build.gradle
│   ├── gradle.properties
│   ├── local.properties
│   ├── settings.gradle
│   ├── gradlew
│   └── gradlew.bat
│
├── ios/                                   # iOS native (optional)
│   └── (iOS implementation files)
│
├── src/                                   # React Native source (65 files)
│   ├── navigation/                        # Navigation (7 files)
│   │   ├── AppNavigator.tsx               # Root navigator
│   │   ├── AuthNavigator.tsx              # Auth flow
│   │   ├── RoleNavigator.tsx              # Role-based routing
│   │   ├── ClientNavigator.tsx            # Client tabs
│   │   ├── DriverNavigator.tsx            # Driver tabs
│   │   ├── AdminNavigator.tsx             # Admin tabs
│   │   └── FleetNavigator.tsx             # Fleet manager tabs
│   │
│   ├── screens/                           # Screens (28 files)
│   │   ├── auth/                          # Auth screens (5 files)
│   │   │   ├── WelcomeScreen.tsx
│   │   │   ├── LoginScreen.tsx
│   │   │   ├── RegisterScreen.tsx
│   │   │   ├── OTPVerificationScreen.tsx
│   │   │   └── PrivacyConsentScreen.tsx
│   │   │
│   │   ├── client/                        # Client screens (5 files)
│   │   │   ├── HomeScreen.tsx
│   │   │   ├── RequestTrackingScreen.tsx
│   │   │   ├── RequestHistoryScreen.tsx
│   │   │   ├── RequestDetailsScreen.tsx
│   │   │   └── BookingScreen.tsx
│   │   │
│   │   ├── driver/                        # Driver screens (6 files)
│   │   │   ├── DriverHomeScreen.tsx
│   │   │   ├── RequestAlertScreen.tsx
│   │   │   ├── NavigationScreen.tsx
│   │   │   ├── ActiveTripScreen.tsx
│   │   │   ├── TripCompleteScreen.tsx
│   │   │   └── EarningsScreen.tsx
│   │   │
│   │   ├── admin/                         # Admin screens (6 files)
│   │   │   ├── AdminDashboardScreen.tsx
│   │   │   ├── RequestQueueScreen.tsx
│   │   │   ├── RequestAlertScreen.tsx
│   │   │   ├── FleetMapScreen.tsx
│   │   │   ├── AssignDriverScreen.tsx
│   │   │   └── ReportsScreen.tsx
│   │   │
│   │   ├── fleet/                         # Fleet screens (3 files)
│   │   │   ├── FleetMapScreen.tsx
│   │   │   ├── VehicleListScreen.tsx
│   │   │   └── VehicleDetailsScreen.tsx
│   │   │
│   │   └── common/                        # Common screens (3 files)
│   │       ├── ProfileScreen.tsx
│   │       ├── EditProfileScreen.tsx
│   │       └── ChangePasswordScreen.tsx
│   │
│   ├── components/                        # Reusable components (12 files)
│   │   ├── SOSButton.tsx                  # Emergency button
│   │   ├── MapView.tsx                    # Map wrapper
│   │   ├── AmbulanceMarker.tsx            # Ambulance marker
│   │   ├── RequestCard.tsx                # Request card
│   │   ├── StatusBadge.tsx                # Status indicator
│   │   ├── LoadingSpinner.tsx             # Loading state
│   │   ├── ErrorBoundary.tsx              # Error boundary
│   │   ├── OfflineIndicator.tsx           # Offline banner
│   │   ├── CountdownTimer.tsx             # Countdown timer
│   │   ├── DriverInfoCard.tsx             # Driver info
│   │   ├── FilterControls.tsx             # Filter controls
│   │   └── EmptyState.tsx                 # Empty state
│   │
│   ├── redux/                             # State management (5 files)
│   │   ├── store.ts                       # Redux store
│   │   ├── slices/
│   │   │   ├── authSlice.ts               # Auth state
│   │   │   ├── requestsSlice.ts           # Requests state
│   │   │   └── driverSlice.ts             # Driver state
│   │   └── api/
│   │       ├── apiSlice.ts                # RTK Query
│   │       └── endpoints.ts               # API endpoints
│   │
│   ├── services/                          # Services (5 files)
│   │   ├── api.ts                         # API client
│   │   ├── gpsService.ts                  # GPS service
│   │   ├── firebaseService.ts             # Firebase client
│   │   ├── offlineService.ts              # Offline queue
│   │   └── fcmService.ts                  # FCM handler
│   │
│   ├── hooks/                             # Custom hooks (4 files)
│   │   ├── useLocation.ts                 # Location hook
│   │   ├── useFirebase.ts                 # Firebase hook
│   │   ├── useOfflineQueue.ts             # Offline hook
│   │   └── usePermissions.ts              # Permissions hook
│   │
│   └── utils/                             # Utilities (4 files)
│       ├── constants.ts                   # Constants
│       ├── validators.ts                  # Validators
│       ├── formatters.ts                  # Formatters
│       └── storage.ts                     # Storage helper
│
├── __tests__/                             # Tests
│   ├── screens/
│   │   ├── HomeScreen.test.tsx
│   │   └── RequestAlertScreen.test.tsx
│   ├── components/
│   │   └── SOSButton.test.tsx
│   └── redux/
│       ├── authSlice.test.ts
│       └── requestsSlice.test.ts
│
├── e2e/                                   # E2E tests
│   ├── sosFlow.e2e.js
│   ├── driverAccept.e2e.js
│   └── navigation.e2e.js
│
├── android.env                            # Android env
├── .eslintrc.js                           # ESLint config
├── babel.config.js                        # Babel config
├── metro.config.js                        # Metro bundler
├── tsconfig.json                          # TypeScript config
├── package.json                           # Dependencies
└── README.md                              # Documentation
```

---

## 🌐 Web Dashboard Structure (45 Files)

```
web/
├── src/
│   ├── pages/                             # Pages (20 files)
│   │   ├── auth/
│   │   │   ├── LoginPage.tsx
│   │   │   └── ForgotPasswordPage.tsx
│   │   │
│   │   ├── dashboard/
│   │   │   ├── DashboardPage.tsx
│   │   │   ├── OverviewPage.tsx
│   │   │   └── AnalyticsPage.tsx
│   │   │
│   │   ├── requests/
│   │   │   ├── RequestsListPage.tsx
│   │   │   ├── RequestDetailsPage.tsx
│   │   │   └── LiveMapPage.tsx
│   │   │
│   │   ├── fleet/
│   │   │   ├── FleetPage.tsx
│   │   │   ├── AmbulancesPage.tsx
│   │   │   ├── DriversPage.tsx
│   │   │   └── MaintenancePage.tsx
│   │   │
│   │   ├── users/
│   │   │   ├── UsersPage.tsx
│   │   │   ├── UserDetailsPage.tsx
│   │   │   └── RolesPage.tsx
│   │   │
│   │   ├── reports/
│   │   │   ├── ReportsPage.tsx
│   │   │   ├── PerformancePage.tsx
│   │   │   └── SLAPage.tsx
│   │   │
│   │   └── settings/
│   │       ├── SettingsPage.tsx
│   │       ├── TenantSettingsPage.tsx
│   │       └── SystemConfigPage.tsx
│   │
│   ├── components/                        # Components (12 files)
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   ├── Header.tsx
│   │   │   └── Footer.tsx
│   │   │
│   │   ├── common/
│   │   │   ├── Button.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Select.tsx
│   │   │   ├── Modal.tsx
│   │   │   └── Table.tsx
│   │   │
│   │   └── features/
│   │       ├── RequestCard.tsx
│   │       ├── AmbulanceCard.tsx
│   │       ├── LiveMap.tsx
│   │       └── StatCard.tsx
│   │
│   ├── stores/                            # Zustand stores (4 files)
│   │   ├── authStore.ts
│   │   ├── requestsStore.ts
│   │   ├── fleetStore.ts
│   │   └── uiStore.ts
│   │
│   ├── services/                          # Services (3 files)
│   │   ├── api.ts
│   │   ├── websocket.ts
│   │   └── firebase.ts
│   │
│   ├── utils/                             # Utilities (2 files)
│   │   ├── helpers.ts
│   │   └── constants.ts
│   │
│   ├── styles/                            # Styles
│   │   ├── globals.css
│   │   └── tailwind.css
│   │
│   ├── App.tsx                            # Root component
│   ├── main.tsx                           # Entry point
│   └── vite-env.d.ts                      # Vite types
│
├── public/
│   ├── index.html
│   ├── favicon.ico
│   └── assets/
│       ├── images/
│       └── icons/
│
├── .env.example
├── .eslintrc.js
├── tailwind.config.js
├── tsconfig.json
├── vite.config.ts
├── package.json
└── README.md
```

---

## 🏗️ Infrastructure Structure

```
infrastructure/
├── docker/
│   ├── backend/
│   │   ├── Dockerfile
│   │   └── docker-compose.yml
│   │
│   ├── mysql/
│   │   ├── Dockerfile
│   │   ├── my.cnf
│   │   └── init.sql
│   │
│   ├── redis/
│   │   ├── Dockerfile
│   │   ├── redis.conf
│   │   └── sentinel.conf
│   │
│   └── nginx/
│       ├── Dockerfile
│       └── nginx.conf
│
├── kubernetes/                            # K8s manifests
│   ├── backend/
│   │   ├── deployment.yaml
│   │   ├── service.yaml
│   │   └── ingress.yaml
│   │
│   ├── mysql/
│   │   ├── statefulset.yaml
│   │   └── service.yaml
│   │
│   └── redis/
│       ├── statefulset.yaml
│       └── service.yaml
│
├── terraform/                             # Infrastructure as Code
│   ├── main.tf
│   ├── variables.tf
│   ├── outputs.tf
│   └── modules/
│       ├── vpc/
│       ├── rds/
│       └── elasticache/
│
└── monitoring/
    ├── prometheus/
    │   └── prometheus.yml
    │
    ├── grafana/
    │   └── dashboards/
    │       ├── api-dashboard.json
    │       ├── database-dashboard.json
    │       └── redis-dashboard.json
    │
    └── alertmanager/
        └── alertmanager.yml
```

---

## 📚 Documentation Structure

```
docs/
├── api/
│   ├── authentication.md
│   ├── requests.md
│   ├── location.md
│   ├── ambulances.md
│   ├── users.md
│   ├── tenants.md
│   ├── reports.md
│   ├── payments.md
│   └── ussd.md
│
├── architecture/
│   ├── system-design.md
│   ├── database-schema.md
│   ├── api-design.md
│   └── security.md
│
├── deployment/
│   ├── local-setup.md
│   ├── docker-deployment.md
│   ├── kubernetes-deployment.md
│   └── production-checklist.md
│
├── mobile/
│   ├── setup-guide.md
│   ├── build-instructions.md
│   └── troubleshooting.md
│
└── guides/
    ├── contributing.md
    ├── code-style.md
    └── testing.md
```

---

## 🛠️ Scripts Structure

```
scripts/
├── setup/
│   ├── install-dependencies.sh
│   ├── setup-database.sh
│   ├── setup-redis.sh
│   └── generate-keys.sh
│
├── deployment/
│   ├── deploy-staging.sh
│   ├── deploy-production.sh
│   └── rollback.sh
│
├── database/
│   ├── backup.sh
│   ├── restore.sh
│   └── migrate.sh
│
└── utilities/
    ├── seed-data.sh
    ├── clear-cache.sh
    └── health-check.sh
```

---

## 🔄 CI/CD Structure

```
.github/
└── workflows/
    ├── backend-ci.yml                     # Backend CI
    ├── backend-cd-staging.yml             # Staging deployment
    ├── backend-cd-production.yml          # Production deployment
    ├── mobile-ci.yml                      # Mobile CI
    ├── web-ci.yml                         # Web CI
    ├── security-scan.yml                  # Security scanning
    └── dependency-update.yml              # Dependency updates
```

---

## 📊 Total File Count

| Component | Files | Description |
|-----------|-------|-------------|
| Backend | 89 | Node.js Express API |
| Mobile | 87 | React Native CLI apps |
| Web | 45 | React web dashboard |
| Infrastructure | 30+ | Docker, K8s, monitoring |
| Documentation | 20+ | API docs, guides |
| Scripts | 15+ | Utility scripts |
| CI/CD | 7 | GitHub Actions |
| **Total** | **293+** | Complete system |

---

## 🎯 Key Directories Explained

### Backend
- **config/** - All configuration and initialization
- **middleware/** - Request processing pipeline
- **routes/** - API endpoint definitions
- **controllers/** - Request handlers
- **services/** - Business logic (organized by domain)
- **validators/** - Input validation schemas
- **models/** - Database models
- **workers/** - Background job processors
- **utils/** - Helper functions

### Mobile
- **android/** - Native Android code (Java)
- **navigation/** - React Navigation setup
- **screens/** - Full-screen components
- **components/** - Reusable UI components
- **redux/** - State management
- **services/** - API and device services
- **hooks/** - Custom React hooks
- **utils/** - Helper functions

### Web
- **pages/** - Route-based pages
- **components/** - Reusable components
- **stores/** - Zustand state stores
- **services/** - API clients
- **utils/** - Helper functions

---

## 📝 Notes

1. **Backend**: All 89 files are implemented and tested
2. **Mobile**: Structure ready for React Native CLI implementation
3. **Web**: Structure ready for React + Vite implementation
4. **Infrastructure**: Docker and K8s configs for deployment
5. **Documentation**: Comprehensive API and setup docs
6. **Scripts**: Automation for common tasks
7. **CI/CD**: GitHub Actions for automated testing and deployment

---

**Version:** 2.1.0  
**Status:** Complete Structure Defined  
**Date:** April 2025  
**Team:** Group 15 - Gulu University
