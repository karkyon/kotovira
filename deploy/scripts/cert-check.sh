#!/usr/bin/env bash
# 証明書の残り日数を確認し、3日未満ならログとsyslogに警告（CloudWatch Agent導入時はアラーム化）
set -euo pipefail
END=$(openssl x509 -enddate -noout -in /etc/letsencrypt/live/kotovira/fullchain.pem | cut -d= -f2)
LEFT=$(( ( $(date -d "$END" +%s) - $(date +%s) ) / 3600 ))
if [ "$LEFT" -lt 72 ]; then logger -p user.err -t kotovira "CERT EXPIRES IN ${LEFT}h"; echo "WARN ${LEFT}h"; else echo "ok ${LEFT}h"; fi
