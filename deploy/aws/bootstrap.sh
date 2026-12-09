#!/usr/bin/env bash
# EC2 の user-data として実行される初期化スクリプト（deploy.sh が値を埋め込んで渡す）。
# ログ: /var/log/kotovira-bootstrap.log
set -euxo pipefail
exec > >(tee -a /var/log/kotovira-bootstrap.log) 2>&1

REGION="__REGION__"
EIP="__EIP__"
BRANCH="__BRANCH__"
REPO="https://github.com/karkyon/kotovira.git"
BUCKET="__BUCKET__"
APP=/opt/kotovira

# 1. スワップ（t4g.small でも Next.js のビルドが落ちないように）
if [ ! -f /swapfile ]; then fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

# 2. パッケージ
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git jq unzip cron
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
if ! command -v aws >/dev/null; then
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip" -o /tmp/awscli.zip && unzip -q /tmp/awscli.zip -d /tmp && /tmp/aws/install
fi
snap wait system seed.loaded
snap install --classic certbot || snap refresh certbot
certbot --version
ln -sf /snap/bin/certbot /usr/bin/certbot

# 3. ソース取得
if [ ! -d "$APP/.git" ]; then git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP"; else git -C "$APP" pull --ff-only; fi
cd "$APP"

# 4. 秘密情報（SSM Parameter Store の SecureString から取得。ファイルは root のみ読める）
"$APP/deploy/scripts/refresh-env.sh" "$REGION"

# 5. Elastic IP がこのインスタンスに付くまで待つ
for i in $(seq 1 60); do
  TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
  CUR=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4 || true)
  [ "$CUR" = "$EIP" ] && break
  sleep 5
done

# 6. HTTPS 証明書（Let's Encrypt の IP アドレス証明書。6日間の短期証明書）
mkdir -p /var/www/acme
if [ ! -f /etc/letsencrypt/live/kotovira/fullchain.pem ]; then
  certbot certonly --standalone --non-interactive --agree-tos --register-unsafely-without-email \
    --preferred-profile shortlived --ip-address "$EIP" --cert-name kotovira
fi
# 7. 起動（migrate → web → proxy）
docker compose build
docker compose up -d

# 更新は（Nginx起動後に）Nginx稼働中でも通るよう webroot 方式に切り替え、成功時にNginxをreload
certbot reconfigure --cert-name kotovira --webroot --webroot-path /var/www/acme \
  --deploy-hook "$APP/deploy/scripts/cert-renew-hook.sh" --non-interactive || true
systemctl enable --now snap.certbot.renew.timer || true


# 8. 日次バックアップ（JST 3:30）と証明書期限の監視
cat > /etc/cron.d/kotovira <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 18 * * * root BACKUP_BUCKET=s3://${BUCKET} ${APP}/deploy/scripts/backup.sh >> /var/log/kotovira-backup.log 2>&1
0 */6 * * * root ${APP}/deploy/scripts/cert-check.sh >> /var/log/kotovira-cert.log 2>&1
CRON
systemctl enable --now cron

echo "KOTOVIRA_BOOTSTRAP_DONE"
