#!/usr/bin/env bash
# シーンライブラリ（content/scene-packs/packs/*.json）を稼働中の Kotovira に一括取り込みする（CloudShell で実行）。
#   curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/claude/project-thread-cwsksi/deploy/aws/import-packs.sh -o import-packs.sh && bash import-packs.sh
# - サーバー上で PACK_BRANCH のパックJSONだけを取り出し、アプリと同じ検証・取込処理（scripts/import-packs.ts）で登録する
# - アプリ本体のコードやデータは変更しない。同じ packId + version が取り込み済みならスキップ（何度実行しても安全）
# - 新しい version（例: travel-hotel-checkin 2.0.0）は旧版を置き換えて有効化。過去の会話記録は旧版を参照したまま
set -euo pipefail
REGION="${REGION:-ap-northeast-1}"
PACK_BRANCH="${PACK_BRANCH:-claude/project-thread-cwsksi}"
export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
say() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }

INSTANCE=$(aws ec2 describe-instances --filters Name=tag:Name,Values=kotovira Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ "$INSTANCE" = "None" ] && { echo "kotovira サーバーがありません。deploy.sh を実行してください"; exit 1; }
EIP=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=kotovira --query 'Addresses[0].PublicIp' --output text)

STATE=$(aws ec2 describe-instances --instance-ids "$INSTANCE" --query 'Reservations[0].Instances[0].State.Name' --output text)
if [ "$STATE" != "running" ]; then
  say "サーバーが停止中（${STATE}）のため起動します（稼働時間外なら次の自動停止まで動きます）"
  aws ec2 wait instance-stopped --instance-ids "$INSTANCE" 2>/dev/null || true
  aws ec2 start-instances --instance-ids "$INSTANCE" >/dev/null
  aws ec2 wait instance-running --instance-ids "$INSTANCE"
  for i in $(seq 1 60); do curl -fsS --max-time 5 "https://${EIP}/api/v1/health/ready" -k >/dev/null 2>&1 && break; printf '.'; sleep 10; done; echo
fi

say "シーンパックを取り込みます（${PACK_BRANCH}）"
CMD=$(aws ssm send-command --instance-ids "$INSTANCE" --document-name AWS-RunShellScript --timeout-seconds 600 \
  --parameters "executionTimeout=1800,commands=[\"set -e\",\"cd /opt/kotovira\",\"rm -rf /tmp/kv-packs && mkdir -p /tmp/kv-packs\",\"git fetch --depth 1 origin ${PACK_BRANCH}\",\"git archive FETCH_HEAD content/scene-packs/packs scripts/import-packs.ts | tar -x -C /tmp/kv-packs\",\"ls /tmp/kv-packs/content/scene-packs/packs | wc -l\",\"docker compose run --rm -T -v /tmp/kv-packs/content/scene-packs/packs:/packs:ro -v /tmp/kv-packs/scripts/import-packs.ts:/app/scripts/import-packs.ts:ro migrate npx tsx scripts/import-packs.ts /packs\"]" \
  --query Command.CommandId --output text)
for i in $(seq 1 90); do
  ST=$(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query Status --output text 2>/dev/null || echo Pending)
  case "$ST" in
    Success) echo; aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query StandardOutputContent --output text | tail -n 25; break ;;
    Failed|Cancelled|TimedOut|DeliveryTimedOut)
      echo; echo "取り込みに失敗しました（${ST}）:"
      aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query '[StandardOutputContent,StandardErrorContent]' --output text | tail -n 40
      exit 1 ;;
  esac
  printf '.'; sleep 10
done

say "完了しました"
echo "  https://${EIP}/ の場面ライブラリ（/library）に【ホテル】【空港】などの見出しが付いた場面が表示されます。"
