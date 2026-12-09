#!/usr/bin/env bash
# 後から OpenAI キーを設定して本番AIに切り替える（CloudShell で実行）
set -euo pipefail
REGION="${REGION:-ap-northeast-1}"; export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
read -rsp "OpenAI APIキー: " K; echo
aws ssm put-parameter --name /kotovira/openai_api_key --type SecureString --value "$K" --overwrite >/dev/null
aws ssm put-parameter --name /kotovira/ai_provider --type SecureString --value openai --overwrite >/dev/null
I=$(aws ec2 describe-instances --filters Name=tag:Name,Values=kotovira Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)
aws ssm send-command --instance-ids "$I" --document-name AWS-RunShellScript \
  --parameters "commands=[\"/opt/kotovira/deploy/scripts/refresh-env.sh ${REGION} && cd /opt/kotovira && docker compose up -d --force-recreate web\"]" >/dev/null
echo "切り替えを送信しました（1分ほどで反映）"
