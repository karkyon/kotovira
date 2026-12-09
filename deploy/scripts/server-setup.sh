#!/usr/bin/env bash
# サーバー上の定期実行・swap を設定する（何度実行しても同じ結果）。使い方: server-setup.sh <s3バケット名>
# サーバーは JST 6:00〜20:00 だけ動く前提なので、バックアップは稼働時間内、証明書更新は起動直後にも行う。
set -euo pipefail
BUCKET="$1"
APP=/opt/kotovira

# swap 4GB（t4g.micro のメモリ 1GB でも Docker ビルドが通るように）
if ! swapon --show | grep -q /swapfile; then
  [ -f /swapfile ] || { fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; }
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 時刻はサーバー時刻（UTC）で書く。19:30 JST = 10:30 UTC
cat > /etc/cron.d/kotovira <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin
# 日次バックアップ（JST 19:30。20:00 の自動停止より前）
30 10 * * * root BACKUP_BUCKET=s3://${BUCKET} ${APP}/deploy/scripts/backup.sh >> /var/log/kotovira-backup.log 2>&1
# 証明書（6日間の短期証明書）: 起動直後と6時間ごとに更新を試みる。期限まで余裕があれば何もしない
@reboot root sleep 90 && certbot renew --quiet >> /var/log/kotovira-cert.log 2>&1; ${APP}/deploy/scripts/cert-check.sh >> /var/log/kotovira-cert.log 2>&1
15 */6 * * * root certbot renew --quiet >> /var/log/kotovira-cert.log 2>&1; ${APP}/deploy/scripts/cert-check.sh >> /var/log/kotovira-cert.log 2>&1
CRON
chmod 644 /etc/cron.d/kotovira
systemctl enable --now cron >/dev/null 2>&1 || true
echo "server setup ok"
