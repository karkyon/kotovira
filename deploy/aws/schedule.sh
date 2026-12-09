#!/usr/bin/env bash
# EC2 を毎日決まった時刻に自動起動・停止する（EventBridge Scheduler。何度実行しても同じ結果）
#   START_HOUR=6 STOP_HOUR=20 bash schedule.sh     … JST 6:00 起動 / 20:00 停止（既定）
#   SCHEDULE=off bash schedule.sh                   … 自動起動・停止をやめる（常時稼働）
set -euo pipefail
REGION="${REGION:-ap-northeast-1}"; export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
START_HOUR="${START_HOUR:-6}"; STOP_HOUR="${STOP_HOUR:-20}"; TZ_NAME="${TZ_NAME:-Asia/Tokyo}"
NAME=kotovira; ROLE=${NAME}-scheduler
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
INSTANCE=$(aws ec2 describe-instances --filters Name=tag:Name,Values=${NAME} Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ "$INSTANCE" = "None" ] && { echo "kotovira サーバーがありません"; exit 1; }

if [ "${SCHEDULE:-on}" = "off" ]; then
  for s in start stop; do aws scheduler delete-schedule --name ${NAME}-$s >/dev/null 2>&1 || true; done
  echo "自動起動・停止を解除しました（常時稼働）"; exit 0
fi

if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"scheduler.amazonaws.com\"},\"Action\":\"sts:AssumeRole\",\"Condition\":{\"StringEquals\":{\"aws:SourceAccount\":\"${ACCOUNT}\"}}}]}" >/dev/null
  sleep 10
fi
# このサーバーの起動・停止だけを許可（暗号化EBSの起動に必要なKMS権限はEC2経由に限定）
aws iam put-role-policy --role-name "$ROLE" --policy-name ${NAME}-startstop --policy-document "{
  \"Version\":\"2012-10-17\",\"Statement\":[
   {\"Effect\":\"Allow\",\"Action\":[\"ec2:StartInstances\",\"ec2:StopInstances\"],\"Resource\":\"arn:aws:ec2:${REGION}:${ACCOUNT}:instance/${INSTANCE}\"},
   {\"Effect\":\"Allow\",\"Action\":[\"kms:CreateGrant\",\"kms:Decrypt\",\"kms:GenerateDataKeyWithoutPlaintext\"],\"Resource\":\"*\",\"Condition\":{\"StringEquals\":{\"kms:ViaService\":\"ec2.${REGION}.amazonaws.com\"}}}]}"
sleep 5
ROLE_ARN="arn:aws:iam::${ACCOUNT}:role/${ROLE}"

upsert() { # name cron api
  local target="{\"Arn\":\"arn:aws:scheduler:::aws-sdk:ec2:$3\",\"RoleArn\":\"${ROLE_ARN}\",\"Input\":\"{\\\"InstanceIds\\\":[\\\"${INSTANCE}\\\"]}\",\"RetryPolicy\":{\"MaximumRetryAttempts\":3}}"
  local args=(--name "$1" --schedule-expression "$2" --schedule-expression-timezone "$TZ_NAME" --flexible-time-window Mode=OFF --target "$target" --state ENABLED)
  if aws scheduler get-schedule --name "$1" >/dev/null 2>&1; then aws scheduler update-schedule "${args[@]}" >/dev/null
  else aws scheduler create-schedule "${args[@]}" >/dev/null; fi
}
upsert ${NAME}-start "cron(0 ${START_HOUR} * * ? *)" startInstances
upsert ${NAME}-stop "cron(0 ${STOP_HOUR} * * ? *)" stopInstances
echo "自動起動 ${START_HOUR}:00 / 自動停止 ${STOP_HOUR}:00（${TZ_NAME}）を設定しました（対象 ${INSTANCE}）"
