# AMBULINK Scripts

Utility scripts for AMBULINK system management.

## 📁 Structure

```
scripts/
├── setup/                # Setup scripts
│   ├── install-dependencies.sh
│   ├── setup-database.sh
│   ├── setup-redis.sh
│   └── generate-keys.sh
├── deployment/           # Deployment scripts
│   ├── deploy-staging.sh
│   ├── deploy-production.sh
│   └── rollback.sh
├── database/             # Database scripts
│   ├── backup.sh
│   ├── restore.sh
│   └── migrate.sh
└── utilities/            # Utility scripts
    ├── seed-data.sh
    ├── clear-cache.sh
    └── health-check.sh
```

## 🚀 Usage

### Setup
```bash
# Install all dependencies
./scripts/setup/install-dependencies.sh

# Setup database
./scripts/setup/setup-database.sh

# Generate JWT keys
./scripts/setup/generate-keys.sh
```

### Deployment
```bash
# Deploy to staging
./scripts/deployment/deploy-staging.sh

# Deploy to production
./scripts/deployment/deploy-production.sh
```

### Database
```bash
# Backup database
./scripts/database/backup.sh

# Run migrations
./scripts/database/migrate.sh
```

---

**Status:** Structure Created - Scripts Pending  
**Version:** 2.1.0
