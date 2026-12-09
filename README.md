# Kotovira

通勤などのすき間時間に、AIとの実践的な会話を通して発音・聞き取り・応答力を鍛える英会話トレーニングWebアプリ（iPhone Safari / PWA 主対象）。

## 構成
- Next.js 16（App Router）+ React 19 + TypeScript strict
- PostgreSQL 16 + Prisma 6
- AI接続部はアダプター方式：`AI_PROVIDER=stub`（開発・テスト用、費用ゼロ）/ `bedrock`（本番既定：Amazon Nova + Amazon Transcribe、IAMロール認証）/ `openai`
- 画面デザインは `mockup/index.html` を移植（`src/app/globals.css`）

## ローカル開発
```bash
cp .env.example .env   # DATABASE_URL などを設定、AI_PROVIDER=stub
npm ci
npx prisma migrate deploy
npm run db:seed        # スターターパック5種 + SEED_USER_* のユーザー
npm run dev
```

## テスト
```bash
npm run typecheck
npm test               # 単体テスト（Vitest）
npm run build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
npm run test:e2e       # E2E（Playwright、毎回新しいテスト用DBを作成して実行後に削除）
```

## ドキュメント
- 設計資料: [`docs/design/`](docs/design/)
- AWSデプロイ手順: [`docs/deploy-aws.md`](docs/deploy-aws.md)
- UIモックアップ: [`mockup/`](mockup/)
