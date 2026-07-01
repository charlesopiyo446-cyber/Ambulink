#!/bin/bash
# AMBULINK - Health Check Script

set -e

API_URL="${API_URL:-http://localhost:5000}"

echo "Checking AMBULINK system health..."

# Check API health
echo "Checking API..."
curl -f "$API_URL/api/v1/health" || exit 1

# Check MySQL
echo "Checking MySQL..."
mysql -h localhost -u ambulink_user -p -e "SELECT 1" ambulink || exit 1

# Check Redis
echo "Checking Redis..."
redis-cli ping || exit 1

echo "All systems healthy!"
