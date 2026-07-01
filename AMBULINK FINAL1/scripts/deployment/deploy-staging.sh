#!/bin/bash
# AMBULINK - Deploy to Staging Script

set -e

echo "Deploying AMBULINK to staging..."

# Build backend
echo "Building backend..."
cd backend
npm run build
cd ..

# Build web
echo "Building web..."
cd web
npm run build
cd ..

# Deploy with Docker Compose
echo "Deploying with Docker Compose..."
cd infrastructure/docker
docker-compose -f docker-compose.yml up -d

echo "Deployment to staging complete!"
