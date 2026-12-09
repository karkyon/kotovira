#!/usr/bin/env bash
# certbot --deploy-hook から呼ばれる。証明書更新後に Nginx を再読み込みする。
set -euo pipefail
cd /opt/kotovira
docker compose exec -T proxy nginx -s reload
logger -t kotovira "certificate renewed and nginx reloaded"
