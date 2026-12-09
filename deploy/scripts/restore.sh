#!/usr/bin/env bash
# 復元: ./restore.sh s3://bucket/daily/kotovira-YYYY.sql.gz
# 注意: 空のDBに対して実行する（既存DBへの上書きはしない）。
set -euo pipefail
cd "$(dirname "$0")/../.."
SRC="${1:?S3 path required}"
aws s3 cp "$SRC" /tmp/restore.sql.gz --only-show-errors
COUNT=$(docker compose exec -T db psql -U kotovira -tAc "select count(*) from information_schema.tables where table_schema='public'")
if [ "$COUNT" != "0" ]; then echo "DBが空ではありません。新しい環境で実行してください。"; exit 1; fi
gunzip -c /tmp/restore.sql.gz | docker compose exec -T db psql -U kotovira kotovira
rm -f /tmp/restore.sql.gz
echo "restore ok"
