#!/bin/bash
# AMBULINK - Database Backup Script

set -e

BACKUP_DIR="./backups"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="$BACKUP_DIR/ambulink_backup_$TIMESTAMP.sql"

mkdir -p $BACKUP_DIR

echo "Creating database backup..."
mysqldump -h localhost -u ambulink_user -p ambulink > $BACKUP_FILE

echo "Backup created: $BACKUP_FILE"
