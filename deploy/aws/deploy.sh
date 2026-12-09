#!/usr/bin/env bash
# Kotovira を AWS に一括デプロイする（AWS CloudShell で実行）。
#   curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/feature/app-mvp/deploy/aws/deploy.sh -o deploy.sh && bash deploy.sh
# 何度実行しても同じ構成になる（既にあるリソースは再利用）。
set -euo pipefail

REGION="${REGION:-ap-northeast-1}"
BRANCH="${BRANCH:-feature/app-mvp}"
INSTANCE_TYPE="${INSTANCE_TYPE:-t4g.micro}"
NAME=kotovira
export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""

say() { printf '\n\033[1;34m== %s\033[0m\n' "$*"; }
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
say "アカウント ${ACCOUNT} / リージョン ${REGION} にデプロイします"

# ---- 0. 入力（初回のみ。2回目以降は保存済みの値を使う） ----
param() { aws ssm get-parameter --name "/kotovira/$1" --with-decryption --query Parameter.Value --output text 2>/dev/null || true; }
put() { aws ssm put-parameter --name "/kotovira/$1" --type SecureString --value "$2" --overwrite >/dev/null; }
if [ -z "$(param seed_user_email)" ]; then
  read -rp "ログインに使うメールアドレス: " EMAIL
  while :; do read -rsp "ログインパスワード（10文字以上）: " PW; echo; [ ${#PW} -ge 10 ] && break; echo "10文字以上にしてください"; done
  read -rp "表示名（例: Arima）: " DNAME
  put seed_user_email "$EMAIL"; put seed_user_password "$PW"; put seed_user_name "${DNAME:-User}"
  put openai_api_key none
fi
# ---- 0b. AI（Amazon Bedrock の Nova。AWSクレジットで支払える自社モデル） ----
if [ "${AI_PROVIDER:-bedrock}" = "bedrock" ] && [ "$(param ai_provider)" != "openai" ]; then
  if bash <(curl -fsSL "https://raw.githubusercontent.com/karkyon/kotovira/${BRANCH}/deploy/aws/check-bedrock.sh"); then
    put ai_provider bedrock
  else
    [ -z "$(param ai_provider)" ] && put ai_provider stub
  fi
fi
[ -z "$(param db_password)" ] && put db_password "$(openssl rand -hex 24)"

# ---- 1. S3（バックアップ用、非公開・暗号化・バージョニング） ----
BUCKET="${NAME}-backup-${ACCOUNT}-${REGION}"
say "S3バケット ${BUCKET}"
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  aws s3api create-bucket --bucket "$BUCKET" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket "$BUCKET" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{"Rules":[{"ID":"expire","Status":"Enabled","Filter":{"Prefix":"daily/"},"Expiration":{"Days":14},"NoncurrentVersionExpiration":{"NoncurrentDays":7}}]}'

# ---- 2. IAM ロール（SSM接続・CloudWatch・このバケットとパラメータだけ） ----
ROLE=${NAME}-ec2
say "IAMロール ${ROLE}"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
  aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name ${NAME}-app --policy-document "{
  \"Version\":\"2012-10-17\",\"Statement\":[
   {\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\",\"s3:GetObject\",\"s3:ListBucket\"],\"Resource\":[\"arn:aws:s3:::${BUCKET}\",\"arn:aws:s3:::${BUCKET}/*\"]},
   {\"Effect\":\"Allow\",\"Action\":[\"ssm:GetParameter\",\"ssm:GetParameters\"],\"Resource\":\"arn:aws:ssm:${REGION}:${ACCOUNT}:parameter/kotovira/*\"},
   {\"Effect\":\"Allow\",\"Action\":[\"bedrock:InvokeModel\",\"bedrock:InvokeModelWithResponseStream\"],\"Resource\":[\"arn:aws:bedrock:*::foundation-model/amazon.nova-*\",\"arn:aws:bedrock:*:${ACCOUNT}:inference-profile/*amazon.nova-*\"]},
   {\"Effect\":\"Allow\",\"Action\":[\"transcribe:StartStreamTranscription\",\"polly:SynthesizeSpeech\"],\"Resource\":\"*\"}]}"
if ! aws iam get-instance-profile --instance-profile-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-instance-profile --instance-profile-name "$ROLE" >/dev/null
  aws iam add-role-to-instance-profile --instance-profile-name "$ROLE" --role-name "$ROLE"
  sleep 15   # IAMの反映待ち
fi

# ---- 3. ネットワーク（既定VPC、443/80のみ開放。SSHは開けない） ----
VPC=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
[ "$VPC" = "None" ] && { echo "既定VPCがありません。aws ec2 create-default-vpc を実行してから再実行してください"; exit 1; }
SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=${NAME}-web Name=vpc-id,Values="$VPC" --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG" = "None" ]; then
  SG=$(aws ec2 create-security-group --group-name ${NAME}-web --description "Kotovira HTTPS" --vpc-id "$VPC" --query GroupId --output text)
  aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}]' 'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}]' >/dev/null
fi
say "セキュリティグループ ${SG}（443/80のみ）"

# ---- 4. Elastic IP ----
ALLOC=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=${NAME} --query 'Addresses[0].AllocationId' --output text)
if [ "$ALLOC" = "None" ]; then
  ALLOC=$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=${NAME}}]" --query AllocationId --output text)
fi
EIP=$(aws ec2 describe-addresses --allocation-ids "$ALLOC" --query 'Addresses[0].PublicIp' --output text)
say "Elastic IP ${EIP}"

# ---- 5. EC2（Ubuntu 24.04 arm64、IMDSv2必須、暗号化EBS 20GB） ----
INSTANCE=$(aws ec2 describe-instances --filters Name=tag:Name,Values=${NAME} Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
if [ "$INSTANCE" = "None" ]; then
  AMI=$(aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id --query Parameter.Value --output text)
  USERDATA=$(mktemp)
  curl -fsSL "https://raw.githubusercontent.com/karkyon/kotovira/${BRANCH}/deploy/aws/bootstrap.sh" \
    | sed -e "s|__REGION__|${REGION}|" -e "s|__EIP__|${EIP}|" -e "s|__BRANCH__|${BRANCH}|" -e "s|__BUCKET__|${BUCKET}|" > "$USERDATA"
  INSTANCE=$(aws ec2 run-instances --image-id "$AMI" --instance-type "$INSTANCE_TYPE" \
    --iam-instance-profile Name="$ROLE" --security-group-ids "$SG" \
    --metadata-options HttpTokens=required,HttpEndpoint=enabled,HttpPutResponseHopLimit=2 \
    --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=20,VolumeType=gp3,Encrypted=true}' \
    --user-data "file://${USERDATA}" \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=${NAME}}]" \
    --query 'Instances[0].InstanceId' --output text)
  say "EC2 ${INSTANCE} を起動しました（${INSTANCE_TYPE}）"
  aws ec2 wait instance-running --instance-ids "$INSTANCE"
else
  say "既存のEC2 ${INSTANCE} を使います"
  aws ec2 start-instances --instance-ids "$INSTANCE" >/dev/null || true
  aws ec2 wait instance-running --instance-ids "$INSTANCE"
fi
# コンテナ内のアプリが IAM ロールの認証情報を取れるよう、IMDSv2 のホップ数を 2 にする（既存EC2にも適用）
aws ec2 modify-instance-metadata-options --instance-id "$INSTANCE" --http-tokens required --http-endpoint enabled --http-put-response-hop-limit 2 >/dev/null
aws ec2 associate-address --instance-id "$INSTANCE" --allocation-id "$ALLOC" --allow-reassociation >/dev/null

# ---- 6. 監視（EC2の状態異常で自動復旧） ----
aws cloudwatch put-metric-alarm --alarm-name ${NAME}-auto-recover --namespace AWS/EC2 --metric-name StatusCheckFailed_System \
  --dimensions Name=InstanceId,Value="$INSTANCE" --statistic Maximum --period 60 --evaluation-periods 2 --threshold 1 \
  --comparison-operator GreaterThanOrEqualToThreshold --alarm-actions "arn:aws:automate:${REGION}:ec2:recover" >/dev/null

# ---- 6b. 自動起動・停止（既定 JST 6:00〜20:00。SCHEDULE=off で常時稼働） ----
say "自動起動・停止の設定"
bash <(curl -fsSL "https://raw.githubusercontent.com/karkyon/kotovira/${BRANCH}/deploy/aws/schedule.sh")

# ---- 7. 起動完了を待つ（Dockerビルドを含め 10〜30分） ----
say "サーバーの初期化を待っています（Docker ビルドを含め 10〜30分）"
for i in $(seq 1 135); do
  if curl -fsS --max-time 5 "https://${EIP}/api/v1/health/ready" >/dev/null 2>&1; then
    say "完了しました"
    echo "  URL:       https://${EIP}/"
    echo "  ログイン:  $(param seed_user_email)（パスワードは入力したもの）"
    echo "  iPhone:    Safariで開き、共有 →「ホーム画面に追加」"
    echo "  バックアップ: s3://${BUCKET}/daily/（毎日 19:30 JST）"
    echo "  稼働時間:  毎日 ${START_HOUR:-6}:00〜${STOP_HOUR:-20}:00（JST。時間外は停止）"
    exit 0
  fi
  printf '.'; sleep 20
done
echo
echo "45分以内に応答がありませんでした。初期化ログを確認します:"
CMD=$(aws ssm send-command --instance-ids "$INSTANCE" --document-name AWS-RunShellScript --parameters 'commands=["tail -n 60 /var/log/kotovira-bootstrap.log"]' --query Command.CommandId --output text)
sleep 8
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$INSTANCE" --query StandardOutputContent --output text
exit 1
