# AMBULINK API Keys & Credentials - Quick Reference

## 🔴 CRITICAL SERVICES (Required for System to Function)

### 1. Firebase
- **What**: Realtime Database + Push Notifications
- **Where to get**: https://console.firebase.google.com/
- **Credentials needed**:
  - Service Account JSON (backend)
  - Web config (web dashboard)
  - google-services.json (mobile app)
- **Environment variables**:
  ```
  FIREBASE_SERVICE_ACCOUNT=<base64_encoded_json>
  FIREBASE_DATABASE_URL=https://your-project.firebaseio.com
  ```

### 2. Google Maps Platform
- **What**: Distance calculation + Navigation + Maps display
- **Where to get**: https://console.cloud.google.com/
- **Credentials needed**: API Key (create 3 separate keys: backend, mobile, web)
- **Environment variables**:
  ```
  GOOGLE_MAPS_API_KEY=AIzaSy...
  ```
- **APIs to enable**:
  - Distance Matrix API
  - Directions API
  - Maps SDK for Android
  - Maps JavaScript API

### 3. MySQL Database
- **What**: Primary data storage
- **Setup**: Install MySQL 8.0+ or use Docker
- **Environment variables**:
  ```
  DB_HOST=localhost
  DB_PORT=3306
  DB_USER=ambulink_user
  DB_PASSWORD=your_secure_password
  DB_NAME=ambulink
  ```

### 4. Redis Cache
- **What**: Live GPS tracking + Session management
- **Setup**: Install Redis 7.0+ or use Docker
- **Environment variables**:
  ```
  REDIS_HOST=localhost
  REDIS_PORT=6379
  REDIS_PASSWORD=your_redis_password
  ```

### 5. JWT RSA Keys
- **What**: Authentication tokens
- **Generate**:
  ```bash
  openssl genrsa -out private.pem 2048
  openssl rsa -in private.pem -pubout -out public.pem
  ```
- **Environment variables**:
  ```
  JWT_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----
  JWT_PUBLIC_KEY=-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----
  ```

### 6. AES Encryption Key
- **What**: Encrypt sensitive data
- **Generate**:
  ```bash
  openssl rand -hex 32
  ```
- **Environment variables**:
  ```
  FCM_ENCRYPTION_KEY=<64_character_hex_string>
  ```

---

## 🟡 IMPORTANT SERVICES (Needed for Full Functionality)

### 7. MTN Mobile Money
- **What**: Payment processing for non-emergency bookings
- **Where to get**: https://momodeveloper.mtn.com/
- **Credentials needed**: API Key, Subscription Key
- **Environment variables**:
  ```
  MOMO_API_KEY=your_api_key
  MOMO_SUBSCRIPTION_KEY=your_subscription_key
  MOMO_ENVIRONMENT=sandbox
  ```
- **Note**: Requires KYC approval for production (2-4 weeks)

### 8. Africa's Talking
- **What**: SMS notifications (fallback when push fails)
- **Where to get**: https://africastalking.com/
- **Credentials needed**: Username, API Key
- **Environment variables**:
  ```
  AT_USERNAME=sandbox
  AT_API_KEY=your_api_key
  ```

### 9. MinIO Storage
- **What**: Document storage (driver licenses, reports)
- **Setup**: Install MinIO or use Docker
- **Environment variables**:
  ```
  MINIO_ENDPOINT=localhost
  MINIO_PORT=9000
  MINIO_ACCESS_KEY=minioadmin
  MINIO_SECRET_KEY=minioadmin123
  MINIO_BUCKET=ambulink-documents
  ```

---

## 🟢 OPTIONAL SERVICES (Monitoring & Analytics)

### 10. Prometheus + Grafana
- **What**: Metrics monitoring
- **Setup**: Docker containers
- **Cost**: Free (self-hosted)

### 11. ELK Stack
- **What**: Centralized logging
- **Setup**: Docker containers
- **Cost**: Free (self-hosted)

### 12. Sentry
- **What**: Error tracking
- **Where to get**: https://sentry.io/
- **Cost**: Free tier (5,000 events/month)

---

## 📋 SETUP ORDER

### For Development (Local Testing)
1. ✅ Generate JWT RSA keys
2. ✅ Generate AES encryption key
3. ✅ Start MySQL (Docker)
4. ✅ Start Redis (Docker)
5. ✅ Start MinIO (Docker)
6. ✅ Create Firebase project (free tier)
7. ✅ Get Google Maps API key (free $200 credit)
8. ✅ Copy `.env.example` to `.env`
9. ✅ Fill in all credentials
10. ✅ Run migrations: `npm run migrate`
11. ✅ Run seeds: `npm run seed`
12. ✅ Start backend: `npm run dev`

### For Production
1. Complete all development steps
2. Set up MTN Mobile Money (requires KYC)
3. Set up Africa's Talking (buy SMS credits)
4. Configure production Firebase security rules
5. Restrict Google Maps API keys
6. Enable MySQL Group Replication
7. Enable Redis Sentinel
8. Configure SSL/TLS for all services
9. Set up monitoring and logging
10. Configure automated backups

---

## 💰 COST SUMMARY

### Development: $0/month
- All services can run locally or use free tiers

### Production: $380-900/month
- Firebase: $30-50
- Google Maps: $50-150
- MySQL: $50-150
- Redis: $30-100
- MinIO: $20-50
- MTN MoMo: $100-200
- Africa's Talking: $50-100
- Monitoring: $50-100

---

## 🚨 SECURITY CHECKLIST

- [ ] NEVER commit `.env` files to Git
- [ ] Add `.env` to `.gitignore`
- [ ] Use different credentials for dev/staging/production
- [ ] Rotate JWT keys every 6-12 months
- [ ] Rotate encryption keys periodically
- [ ] Restrict Google Maps API keys by IP/domain
- [ ] Enable Firebase security rules
- [ ] Use strong passwords (20+ characters)
- [ ] Enable 2FA on all service accounts
- [ ] Store production credentials in secrets manager (AWS Secrets Manager, HashiCorp Vault)
- [ ] Monitor API usage and set billing alerts
- [ ] Regular security audits

---

## 📞 SUPPORT

For detailed setup instructions, see: `EXTERNAL_SERVICES_SETUP.md`

For system architecture, see: `ABL.md`

For database schema, see: `backend/database/ambulink_complete_schema.sql`

For backend setup, see: `backend/README.md`
