#!/usr/bin/env bash
# Amka EduLink — Automated PostgreSQL Backup Script (Linux / Cron)
# Cron example (daily 2:00 AM):
#   0 2 * * * /opt/amka-edulink/scripts/backup-db.sh >> /var/log/amka-backup.log 2>&1

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

if [[ -z "${DATABASE_URL:-}" && -f ".env" ]]; then
  export $(grep -E '^DATABASE_URL=' .env | xargs)
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT_FILE="${BACKUP_DIR}/amka-edulink-${STAMP}.sql.gz"

echo "Running pg_dump -> ${OUT_FILE}"
pg_dump "$DATABASE_URL" --no-owner --no-acl | gzip > "$OUT_FILE"

find "$BACKUP_DIR" -name "amka-edulink-*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
echo "Backup complete: ${OUT_FILE}"
