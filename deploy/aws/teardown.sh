#!/usr/bin/env bash
# Kotovira の AWS リソースを削除する（CloudShell で実行）。S3バックアップは残す（必要なら手動で削除）。
set -euo pipefail
REGION="${REGION:-ap-northeast-1}"; export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
NAME=kotovira
read -rp "EC2・Elastic IP・セキュリティグループ・IAMロール・自動起動停止・パラメータを削除します。よろしければ delete と入力: " OK
[ "$OK" = "delete" ] || { echo "中止しました"; exit 1; }
INSTANCE=$(aws ec2 describe-instances --filters Name=tag:Name,Values=$NAME Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
if [ "$INSTANCE" != "None" ]; then aws ec2 terminate-instances --instance-ids "$INSTANCE" >/dev/null; aws ec2 wait instance-terminated --instance-ids "$INSTANCE"; fi
ALLOC=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=$NAME --query 'Addresses[0].AllocationId' --output text)
[ "$ALLOC" != "None" ] && aws ec2 release-address --allocation-id "$ALLOC"
aws cloudwatch delete-alarms --alarm-names $NAME-auto-recover || true
SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=$NAME-web --query 'SecurityGroups[0].GroupId' --output text)
[ "$SG" != "None" ] && aws ec2 delete-security-group --group-id "$SG"
aws iam remove-role-from-instance-profile --instance-profile-name $NAME-ec2 --role-name $NAME-ec2 2>/dev/null || true
aws iam delete-instance-profile --instance-profile-name $NAME-ec2 2>/dev/null || true
aws iam delete-role-policy --role-name $NAME-ec2 --policy-name $NAME-app 2>/dev/null || true
for p in AmazonSSMManagedInstanceCore CloudWatchAgentServerPolicy; do aws iam detach-role-policy --role-name $NAME-ec2 --policy-arn arn:aws:iam::aws:policy/$p 2>/dev/null || true; done
aws iam delete-role --role-name $NAME-ec2 2>/dev/null || true
for s in start stop; do aws scheduler delete-schedule --name $NAME-$s 2>/dev/null || true; done
aws iam delete-role-policy --role-name $NAME-scheduler --policy-name $NAME-startstop 2>/dev/null || true
aws iam delete-role --role-name $NAME-scheduler 2>/dev/null || true
for n in db_password seed_user_email seed_user_password seed_user_name openai_api_key ai_provider bedrock_model_id; do aws ssm delete-parameter --name /kotovira/$n 2>/dev/null || true; done
echo "削除しました（S3バケット kotovira-backup-* は残しています）"
