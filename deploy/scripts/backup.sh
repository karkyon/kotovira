#!/usr/bin/env bash
# 日次バックアップ: pg_dump → gzip → S3（SSE暗号化）。cron 例: 30 3 * * * /opt/kotovira/deploy/scripts/backup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${BACKUP_BUCKET:?set BACKUP_BUCKET (例: s3://kotovira-backup-xxxx)}"
TS=$(date -u +%Y%m%dT%H%M%SZ)
FILE="/tmp/kotovira-${TS}.sql.gz"
docker compose exec -T db pg_dump -U kotovira --no-owner kotovira | gzip -9 > "$FILE"
aws s3 cp "$FILE" "${BACKUP_BUCKET}/daily/kotovira-${TS}.sql.gz" --sse AES256 --only-show-errors
rm -f "$FILE"
echo "backup ok ${TS}"
