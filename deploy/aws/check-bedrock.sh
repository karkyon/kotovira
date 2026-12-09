#!/usr/bin/env bash
# Amazon Bedrock の Nova がこのアカウント・リージョンで呼べるか確認する（CloudShell で実行。成功で exit 0）
set -uo pipefail
REGION="${REGION:-ap-northeast-1}"
MODEL="${BEDROCK_MODEL_ID:-amazon.nova-lite-v1:0}"
echo "== Bedrock（${MODEL} / ${REGION}）の利用可否を確認します"
OUT=$(aws bedrock-runtime converse --region "$REGION" --model-id "$MODEL" \
  --messages '[{"role":"user","content":[{"text":"Reply with the single word OK."}]}]' \
  --inference-config maxTokens=5 --query 'output.message.content[0].text' --output text 2>&1)
if [ $? -eq 0 ]; then
  echo "   OK（応答: ${OUT}）"
  exit 0
fi
echo "   Bedrock を呼べませんでした: ${OUT}" | head -c 600; echo
echo "   スタブAIのまま進めます。原因の例: 無料プランの制限、モデルが未提供のリージョン、一時的な制限"
exit 1
