# AWS デプロイ手順（個人MVP：EC2 1台 + Docker Compose）

## 最短手順（AWS CloudShell で1コマンド）
AWSコンソール右上の CloudShell アイコン（`>_`）を開き、リージョンを東京にして次を実行します。
```bash
curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/feature/app-mvp/deploy/aws/deploy.sh -o deploy.sh && bash deploy.sh
```
最初にログイン用メール・パスワード・表示名を聞かれ、あとは自動で
Bedrock 利用確認 → S3バックアップ → IAMロール → セキュリティグループ（443/80のみ）→ Elastic IP → EC2（Ubuntu 24.04 arm64 / t4g.micro）→
自動起動・停止（JST 6:00〜20:00）→ HTTPS証明書（Let's Encrypt IPアドレス証明書）→ Docker起動 → 日次バックアップ設定 まで進み、最後に URL を表示します（10〜30分）。
秘密情報は SSM Parameter Store（SecureString）に保存され、GitやCloudShellの画面には残りません。

### 稼働中のサーバーを更新する
```bash
curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/feature/app-mvp/deploy/aws/update.sh -o update.sh && bash update.sh
```
IAM権限・AI設定・自動起動停止を最新にし、サーバー上で最新コードを取得して再ビルド・再起動・シーンライブラリ（300シーン）の取り込み、最後にインスタンスタイプを `TARGET_TYPE`（既定 t4g.micro）に変更します。データ（DB）はそのままです。

### AI（Amazon Bedrock）
- 既定は `AI_PROVIDER=bedrock`：会話・レビューは Amazon Nova Lite（`amazon.nova-lite-v1:0`、東京リージョン内で処理）、文字起こしは Amazon Transcribe（ストリーミング）、読み上げは Amazon Polly（ニューラル音声）。詳しくは [levels.md](levels.md)。
- 認証は EC2 の IAM ロール（APIキー不要）。コンテナから認証情報を取れるよう IMDSv2 のホップ数を 2 にしています。
- 他社モデル（Claude など）は AWS Marketplace 経由の課金で、プロモーションクレジットや無料プランの対象外になり得るため使いません。
- 料金の目安（単価は env `BEDROCK_PRICE_IN_PER_M` / `BEDROCK_PRICE_OUT_PER_M` / `TRANSCRIBE_PRICE_PER_MIN` で調整）: Nova Lite は1会話あたり 0.1円未満。Transcribe は 1回の録音ごとに最低15秒分（約 USD 0.006）かかり、AI費用の大半を占めます。
- 利用確認だけ行う: `bash deploy/aws/check-bedrock.sh`
- モデルを変える: SSM `/kotovira/bedrock_model_id` に例 `jp.amazon.nova-2-lite-v1:0` を入れて `update.sh`

### 稼働時間（自動起動・停止）
- EventBridge Scheduler（AWSの時刻指定実行）で毎日 JST 6:00 に起動、20:00 に停止します。変更は `START_HOUR=7 STOP_HOUR=22 bash deploy/aws/schedule.sh`、常時稼働に戻すには `SCHEDULE=off bash deploy/aws/schedule.sh`。
- バックアップは稼働時間内の JST 19:30。証明書（6日間）は起動直後と6時間ごとに更新を試みるので、停止時間があっても切れません。
- 停止中もEBS（ディスク）と Elastic IP（公開IPv4）の料金はかかります。

- 後から OpenAI に切り替える: `deploy/aws/set-openai-key.sh`
- すべて削除: `deploy/aws/teardown.sh`（S3バックアップは残す）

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
- `AI_PROVIDER=bedrock`（IAMロールに Bedrock / Transcribe 権限が必要）または `AI_PROVIDER=openai` + `OPENAI_API_KEY=<キー>`（ブラウザには送られません）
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
