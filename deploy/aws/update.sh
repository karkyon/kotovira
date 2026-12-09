#!/usr/bin/env bash
# 稼働中の Kotovira を最新版に更新する（CloudShell で実行）。データはそのまま。
#   curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/feature/app-mvp/deploy/aws/update.sh -o update.sh && bash update.sh
# 1) IAM権限・AI設定（Bedrock）・自動起動停止を最新に  2) サーバーで git pull → 再ビルド → 再起動
# 3) インスタンスタイプを TARGET_TYPE（既定 t4g.micro）に変更
set -euo pipefail
REGION="${REGION:-ap-northeast-1}"
BRANCH="${BRANCH:-feature/app-mvp}"
TARGET_TYPE="${TARGET_TYPE:-t4g.micro}"
export AWS_DEFAULT_REGION="$REGION" AWS_PAGER="" REGION BRANCH
say() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }
RAW="https://raw.githubusercontent.com/karkyon/kotovira/${BRANCH}"

INSTANCE=$(aws ec2 describe-instances --filters Name=tag:Name,Values=kotovira Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ "$INSTANCE" = "None" ] && { echo "kotovira サーバーがありません。deploy.sh を実行してください"; exit 1; }
EIP=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=kotovira --query 'Addresses[0].PublicIp' --output text)
BUCKET="kotovira-backup-$(aws sts get-caller-identity --query Account --output text)-${REGION}"

wait_ready() { for i in $(seq 1 90); do curl -fsS --max-time 5 "https://${EIP}/api/v1/health/ready" >/dev/null 2>&1 && return 0; printf '.'; sleep 10; done; echo; return 1; }

# 1) 権限・AI・スケジュール（deploy.sh を再実行。既存リソースは再利用、停止中なら起動して待つ）
curl -fsSL "${RAW}/deploy/aws/deploy.sh" -o /tmp/kotovira-deploy.sh
bash /tmp/kotovira-deploy.sh

# 2) アプリ更新
say "アプリを更新します（再ビルドに 5〜20分）"
CMD=$(aws ssm send-command --instance-ids "$INSTANCE" --document-name AWS-RunShellScript --timeout-seconds 600 \
  --parameters "executionTimeout=3600,commands=[\"set -e\",\"cd /opt/kotovira\",\"git fetch --depth 1 origin ${BRANCH}\",\"git reset --hard FETCH_HEAD\",\"deploy/scripts/refresh-env.sh ${REGION}\",\"deploy/scripts/server-setup.sh ${BUCKET}\",\"docker compose build\",\"docker compose up -d\",\"docker compose run --rm -T -v /opt/kotovira/content/scene-packs/packs:/packs:ro -v /opt/kotovira/scripts/import-packs.ts:/app/scripts/import-packs.ts:ro migrate npx tsx scripts/import-packs.ts /packs | tail -n 3\",\"docker image prune -f >/dev/null\",\"git log -1 --format=%h\"]" \
  --query Command.CommandId --output text)
for i in $(seq 1 180); do
  ST=$(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query Status --output text 2>/dev/null || echo Pending)
  case "$ST" in
    Success) echo; echo "  更新版: $(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query StandardOutputContent --output text | tail -n 1)"; break ;;
    Failed|Cancelled|TimedOut|DeliveryTimedOut)
      echo; echo "更新に失敗しました（${ST}）:"
      aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query '[StandardOutputContent,StandardErrorContent]' --output text | tail -n 40
      exit 1 ;;
  esac
  printf '.'; sleep 20
done
wait_ready

# 3) インスタンスタイプ変更（停止→変更→起動。Elastic IP とデータはそのまま）
CUR=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].InstanceType' --output text)
if [ "$CUR" != "$TARGET_TYPE" ]; then
  say "サーバーを ${CUR} → ${TARGET_TYPE} に変更します（数分停止します）"
  aws ec2 stop-instances --instance-ids "$INSTANCE" >/dev/null
  aws ec2 wait instance-stopped --instance-ids "$INSTANCE"
  aws ec2 modify-instance-attribute --instance-id "$INSTANCE" --instance-type "{\"Value\":\"${TARGET_TYPE}\"}"
  aws ec2 start-instances --instance-ids "$INSTANCE" >/dev/null
  aws ec2 wait instance-running --instance-ids "$INSTANCE"
  wait_ready || { echo "起動後の応答がありません。数分待って https://${EIP}/ を開いてください"; }
fi

AI=$(aws ssm get-parameter --name /kotovira/ai_provider --with-decryption --query Parameter.Value --output text)
say "更新しました"
echo "  URL:        https://${EIP}/"
echo "  AI:         ${AI}（bedrock = Amazon Nova + Amazon Transcribe / stub = テスト用）"
echo "  サーバー:   $(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].InstanceType' --output text)"
echo "  稼働時間:   毎日 ${START_HOUR:-6}:00〜${STOP_HOUR:-20}:00 JST（時間外は自動停止）"
echo "  バックアップ: 毎日 19:30 JST"

# 稼働時間外に更新した場合は、終わったら止める（次の自動起動まで課金しない）
H=$(TZ=Asia/Tokyo date +%-H)
if [ "$H" -lt "${START_HOUR:-6}" ] || [ "$H" -ge "${STOP_HOUR:-20}" ]; then
  aws ec2 stop-instances --instance-ids "$INSTANCE" >/dev/null
  echo "  ※ 稼働時間外のためサーバーを停止しました。次は ${START_HOUR:-6}:00 に自動で起動します"
fi
