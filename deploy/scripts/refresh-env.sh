#!/usr/bin/env bash
# SSM Parameter Store（/kotovira/*）から .env と .env.production を作り直す。使い方: refresh-env.sh <region>
set -euo pipefail
REGION="${1:-ap-northeast-1}"
cd "$(dirname "$0")/../.."
p() { aws ssm get-parameter --region "$REGION" --with-decryption --name "/kotovira/$1" --query Parameter.Value --output text 2>/dev/null || true; }
DB_PASS=$(p db_password)
KEY=$(p openai_api_key); [ "$KEY" = "none" ] && KEY=""
umask 077
printf 'POSTGRES_PASSWORD=%s\n' "$DB_PASS" > .env
cat > .env.production <<ENV
DATABASE_URL=postgresql://kotovira:${DB_PASS}@db:5432/kotovira
COOKIE_SECURE=true
AI_PROVIDER=$(p ai_provider)
AWS_REGION=${REGION}
BEDROCK_MODEL_ID=$(p bedrock_model_id)
OPENAI_API_KEY=${KEY}
USD_JPY=155
SEED_USER_EMAIL=$(p seed_user_email)
SEED_USER_PASSWORD=$(p seed_user_password)
SEED_USER_NAME=$(p seed_user_name)
ENV
echo "env refreshed"
