# AMBULINK Backend API

Production-grade Node.js + Express backend for the AMBULINK emergency ambulance dispatch system.

## Features

- **Multi-tenant Architecture** - Support for multiple hospitals and service providers
- **Real-time Dispatch** - GPS-based ambulance matching with Haversine + Google Distance Matrix
- **Offline Support** - Queue management for poor connectivity areas
- **Security** - JWT RS256 authentication, AES-256 encryption, bcrypt password hashing
- **Scalability** - Redis caching, BullMQ job queues, MySQL Group Replication
- **Monitoring** - Winston logging, Prometheus metrics, health checks

## Tech Stack

- **Runtime:** Node.js 20 LTS
- **Framework:** Express 4.19
- **Database:** MySQL 8.0 (Group Replication)
- **Cache:** Redis 7.2 (Sentinel HA)
- **Queue:** BullMQ 5.4
- **Real-time:** Firebase Realtime Database
- **Push:** Firebase Cloud Messaging
- **SMS/USSD:** Africa's Talking
- **Payment:** MTN Mobile Money

## Prerequisites

- Node.js >= 20.0.0
- MySQL >= 8.0
- Redis >= 7.0
- Firebase project with Realtime Database
- Google Maps API key (Distance Matrix API)

## Installation

```bash
# Install dependencies
npm install

# Copy environment file
cp .env.example .env

# Edit .env with your configuration
nano .env

# Run database migrations
npm run migrate

# Seed initial data
npm run seed

# Start development server
npm run dev
```

## Environment Variables

See `.env.example` for all required variables:

- `NODE_ENV` - Environment (development, staging, production)
- `PORT` - API server port (default: 5000)
- `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` - MySQL connection
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` - Redis connection
- `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` - RS256 key pair
- `FCM_ENCRYPTION_KEY` - AES-256 key for FCM token encryption
- `FIREBASE_SERVICE_ACCOUNT` - Base64 encoded service account JSON
- `GOOGLE_MAPS_API_KEY` - For Distance Matrix API
- `AFRICASTALKING_API_KEY`, `AFRICASTALKING_USERNAME` - SMS/USSD
- `MTN_MOMO_*` - Mobile Money integration

## Project Structure

```
backend/
├── src/
│   ├── config/          # Configuration (database, redis, firebase)
│   ├── middleware/      # Express middleware (auth, rbac, validation)
│   ├── routes/          # API route definitions
│   ├── controllers/     # Request handlers
│   ├── services/        # Business logic
│   │   ├── dispatch/    # Dispatch engine, haversine, escalation
│   │   ├── location/    # GPS validation, location tracking
│   │   ├── notification/# FCM, SMS, USSD
│   │   ├── payment/     # Mobile Money, fare calculation
│   │   ├── reporting/   # Analytics, reports
│   │   └── user/        # Auth, OTP, user management
│   ├── models/          # Database models
│   ├── validators/      # Input validation schemas
│   ├── workers/         # Background jobs (escalation, cleanup)
│   └── utils/           # Helper functions
├── migrations/          # Database migrations
├── seeds/               # Initial data
├── tests/               # Unit and integration tests
└── logs/                # Application logs
```

## API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - Login
- `POST /api/v1/auth/logout` - Logout
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/verify-otp` - Verify phone number
- `POST /api/v1/auth/resend-otp` - Resend OTP

### Requests
- `POST /api/v1/requests/emergency` - Create emergency SOS
- `POST /api/v1/requests/non-emergency` - Create scheduled booking
- `GET /api/v1/requests` - List requests
- `GET /api/v1/requests/:id` - Get request details
- `PATCH /api/v1/requests/:id/accept` - Accept request (admin)
- `PATCH /api/v1/requests/:id/decline` - Decline request (admin)
- `PATCH /api/v1/requests/:id/driver-status` - Update trip status (driver)
- `POST /api/v1/requests/:id/cancel` - Cancel request (client)

### Location
- `POST /api/v1/location/update` - Update ambulance GPS position
- `GET /api/v1/location/ambulance/:id` - Get ambulance location
- `GET /api/v1/location/fleet` - Get all ambulance positions

### Ambulances
- `GET /api/v1/ambulances` - List ambulances
- `GET /api/v1/ambulances/:id` - Get ambulance details
- `POST /api/v1/ambulances` - Create ambulance
- `PATCH /api/v1/ambulances/:id` - Update ambulance
- `DELETE /api/v1/ambulances/:id` - Delete ambulance
- `POST /api/v1/ambulances/:id/assign-driver` - Assign driver

### Reports
- `GET /api/v1/reports/dispatch-metrics` - Dashboard metrics
- `GET /api/v1/reports/driver-performance` - Driver performance
- `GET /api/v1/reports/sla-violations` - SLA violations
- `GET /api/v1/reports/driver-earnings` - Driver earnings

### Health
- `GET /api/v1/health` - Health check
- `GET /api/v1/health/detailed` - Detailed health status

## Testing

```bash
# Run all tests
npm test

# Run unit tests only
npm run test:unit

# Run integration tests
npm run test:integration

# Run with coverage
npm run test:coverage

# Run load tests
npm run test:load
```

## Deployment

### Docker

```bash
# Build image
docker build -t ambulink-backend .

# Run container
docker run -p 5000:5000 --env-file .env ambulink-backend
```

### Docker Compose

```bash
# Start all services (API, MySQL, Redis)
docker-compose up -d

# View logs
docker-compose logs -f api

# Stop services
docker-compose down
```

### Production

```bash
# Build for production
npm run build

# Start with PM2
pm2 start ecosystem.config.js --env production

# Monitor
pm2 monit
```

## Monitoring

- **Logs:** Winston JSON logs in `logs/` directory
- **Metrics:** Prometheus metrics at `/metrics`
- **Health:** Health check at `/api/v1/health`
- **APM:** New Relic / Datadog integration available

## Security

- JWT RS256 asymmetric signing
- bcrypt password hashing (cost factor 12)
- AES-256-CBC FCM token encryption
- Rate limiting (Redis-backed)
- CORS configuration
- Helmet security headers
- Input validation (express-validator)
- SQL injection prevention (prepared statements)
- XSS protection

## Performance

- Redis caching for session data
- MySQL connection pooling
- BullMQ for async jobs
- Haversine pre-filtering (< 50ms for 100 ambulances)
- Google Distance Matrix batch requests
- Firebase Realtime Database for live updates

## License

Proprietary - Faculty of ICT, Gulu University

## Support

For issues and questions, contact:
- **Team:** Group 15
- **Supervisor:** Mr. Patrick Okot
- **Email:** support@ambulink.ug
