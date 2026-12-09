# AWS デプロイ手順（個人MVP：EC2 1台 + Docker Compose）

## 最短手順（AWS CloudShell で1コマンド）
AWSコンソール右上の CloudShell アイコン（`>_`）を開き、リージョンを東京にして次を実行します。
```bash
curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/feature/app-mvp/deploy/aws/deploy.sh -o deploy.sh && bash deploy.sh
```
最初にログイン用メール・パスワード・表示名・OpenAIキー（任意）を聞かれ、あとは自動で
S3バックアップ → IAMロール → セキュリティグループ（443/80のみ）→ Elastic IP → EC2（Ubuntu 24.04 arm64 / t4g.small）→
HTTPS証明書（Let's Encrypt IPアドレス証明書）→ Docker起動 → 日次バックアップ設定 まで進み、最後に URL を表示します（10〜20分）。
秘密情報は SSM Parameter Store（SecureString）に保存され、GitやCloudShellの画面には残りません。

- 後から OpenAI キーを設定: `deploy/aws/set-openai-key.sh`
- すべて削除: `deploy/aws/teardown.sh`（S3バックアップは残す）
- インスタンスタイプ変更: `INSTANCE_TYPE=t4g.micro bash deploy.sh`

以下は同じ内容を手作業で行う場合の手順です。

設計書 8章に沿った手順です。`<...>` は環境ごとの値です。AWSアカウントの無料枠・クレジットは Billing 画面で必ず確認してください。

## 0. 事前確認（AWSコンソール）
1. Billing and Cost Management でプラン、クレジット残高・期限を確認
2. AWS Budgets で USD 5 / 10 / 20 のアラートを作成（Budgetは自動停止しない点に注意）
3. ルートユーザーに MFA を設定し、日常作業は IAM Identity Center のユーザーで行う

## 1. ネットワークとEC2（東京 ap-northeast-1）
1. EC2 を起動：Ubuntu 24.04 LTS、t4g.small 目安（無料枠の対象可否はアカウント画面で確認）、EBS gp3 20GB
2. インスタンスロール：`AmazonSSMManagedInstanceCore`、`CloudWatchAgentServerPolicy`、バックアップ用S3バケットへの `s3:PutObject`/`GetObject`/`ListBucket` のみ
3. セキュリティグループ（受信）：TCP 443 と TCP 80（ACME検証・HTTPS転送用）だけを `0.0.0.0/0`。**SSH 22 は開けない**（Session Manager で接続）
4. Elastic IP を割り当ててEC2に関連付け（公開IPv4は 約USD 0.005/時）

## 2. サーバー準備（Session Manager で接続）
```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git awscli
sudo usermod -aG docker ubuntu
sudo mkdir -p /opt/kotovira /var/www/acme && sudo chown ubuntu /opt/kotovira
git clone https://github.com/karkyon/kotovira /opt/kotovira
cd /opt/kotovira
cp .env.example .env.production   # 値を編集（下記）
```
`.env.production` の主な値：
- `DATABASE_URL=postgresql://kotovira:<強いパスワード>@db:5432/kotovira`
- `POSTGRES_PASSWORD=<同じパスワード>`（`docker compose` 実行時の環境変数として export）
- `COOKIE_SECURE=true`
- `AI_PROVIDER=openai`、`OPENAI_API_KEY=<キー>`（ブラウザには送られません）
- `SEED_USER_EMAIL` / `SEED_USER_PASSWORD` / `SEED_USER_NAME`（初回ユーザー）
- `chmod 600 .env.production`

## 3. HTTPS（IPアドレス証明書）
Let's Encrypt の IP アドレス証明書は 6日間の短期証明書で、Certbot 5.4 以上が必要です（[公式案内](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)）。
```bash
sudo snap install --classic certbot
# まずステージングで確認（--staging）→ 成功したら外して本番発行
sudo certbot certonly --staging --preferred-profile shortlived --webroot --webroot-path /var/www/acme \
  --ip-address <ElasticIP> --cert-name kotovira \
  --deploy-hook /opt/kotovira/deploy/scripts/cert-renew-hook.sh
```
初回は証明書が無いと Nginx が起動しないため、80番だけで ACME を通す一時設定か、`certbot certonly --standalone` で初回発行してから Compose を起動します。更新は certbot の自動更新タイマーが行い、成功時に deploy-hook で Nginx を reload します。**更新失敗の監視（期限3日前アラーム）を必ず設定**してください。IP証明書が使えない場合は独自ドメイン + 通常の証明書に切り替えます（`--ip-address` を `-d <domain>` に変更）。

## 4. 起動
```bash
export POSTGRES_PASSWORD=<上と同じ>
docker compose build
docker compose up -d          # migrate（DB更新と初期データ投入）→ web → proxy の順に起動
curl -k https://<ElasticIP>/api/v1/health/ready
```
iPhone Safari で `https://<ElasticIP>/` を開き、ログイン → 共有ボタン →「ホーム画面に追加」で PWA として使えます。

## 5. バックアップと復元
```bash
export BACKUP_BUCKET=s3://<バケット名>    # パブリックアクセスブロック・暗号化・バージョニング有効
crontab -e   # 30 3 * * * BACKUP_BUCKET=s3://<バケット名> /opt/kotovira/deploy/scripts/backup.sh >> /var/log/kotovira-backup.log 2>&1
```
復元演習は初回デプロイ後に、新しいEC2（空のDB）で `deploy/scripts/restore.sh s3://.../kotovira-YYYY.sql.gz` を実行して確認します。

## 6. 監視
- CloudWatch Agent：CPU・メモリ・ディスク、アラーム（ディスク>80%、メモリ>85%）
- `/api/v1/health/ready` の外形監視（Route 53 ヘルスチェック等）
- 証明書の期限（残り3日未満で通知）、バックアップ未実行24時間で通知

## 7. 更新デプロイ
```bash
cd /opt/kotovira && git pull && ./deploy/scripts/backup.sh && docker compose build && docker compose up -d
```
