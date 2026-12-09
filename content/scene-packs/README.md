# Kotovira シーンライブラリ（旅行150・日常150＝300シーン）

アプリにそのまま取り込めるシーンパックJSON（正式schema `docs/design/02_scene-pack.schema.json` 準拠）です。
一覧は [CATALOG.md](CATALOG.md) を参照してください。

| 区分 | パック（packId） | シーン数 |
|---|---|---|
| 旅行 | travel-airport 2.0.0 / travel-transport 1.0.0 / travel-hotel-checkin 2.0.0 / travel-restaurant 2.0.0 / travel-sightseeing 1.0.0 / travel-shopping 1.0.0 / travel-trouble 1.0.0 | 150 |
| 日常 | daily-smalltalk 2.0.0 / daily-shopping 1.0.0 / daily-services 1.0.0 / daily-health 1.0.0 / daily-home-community 1.0.0 / daily-work-school 1.0.0 / daily-leisure 1.0.0 | 150 |

- 既存のスターターパック4つ（travel-airport / travel-hotel-checkin / travel-restaurant / daily-smalltalk）は **同じ packId の 2.0.0** として拡充しています。
  取り込むと 1.0.0 は「旧版（superseded）」になり、過去の会話記録は 1.0.0 を参照したままです。
  既存シーン（hotel-checkin-standard など）の scenarioId と成功条件IDは維持しています（スタブAIでも基本の流れは動きます）。
- business-basics は対象外のため変更していません。
- `prisma/packs/`（起動時に自動投入されるスターター）は変更していません。E2Eテストが 1.0.0 の内容を前提にしているためです。

## 各シーンに入っている情報

| 項目 | 内容 |
|---|---|
| aiRole | 相手役の名前・口調（casual〜formal）・性格や振る舞い |
| facts | 相手役が知っている具体情報（料金、時間、ルール、在庫など）。AIはこれを根拠に答えます |
| Twist（facts内） | 会話ごとに1つ（最大2つ）選ばれる「想定外の展開」。満室・遅延・請求ミス・アップグレード提案など |
| successConditions | 達成すべき行動（`required: true` が必須、それ以外は加点要素） |
| conversationRules | レベル別の最大ターン数（初級12〜上級24）、訂正は会話後、終了条件 |
| phrases | シーン固有の表現（日本語・英語・言い換え・使い方メモ）＋共通表現（聞き返し、支払い、電話、道案内など） |

### 会話を毎回変える仕組み（現行schemaの範囲）

schemaを変えずに、`facts` の末尾に次の形式で入れています。

```
Variation rule: use variantSeed to pick ONE twist below (at most two) and to vary names, prices, times
and availability a little each session. ...
Twist 1: ...
Twist 2: ...
```

アプリはAIに `facts` と `variantSeed`（会話ごとの乱数）を渡しているので（`src/lib/ai/json-llm.ts`）、
AI（Bedrock / OpenAI）はこのルールに従って毎回違う展開を作ります。スタブAI（`AI_PROVIDER=stub`）はこの情報を使いません。

## 取り込み方法

### A. CloudShell から一括取り込み（おすすめ）

```bash
curl -fsSL https://raw.githubusercontent.com/karkyon/kotovira/claude/project-thread-cwsksi/deploy/aws/import-packs.sh -o import-packs.sh && bash import-packs.sh
```

サーバー上でこのブランチのJSONだけを取り出し、アプリと同じ検証・取込処理で登録します。何度実行しても重複しません。
本体ブランチにマージした後は `PACK_BRANCH=feature/app-mvp bash import-packs.sh` で同じことができます。

### B. 画面から取り込み

1. GitHub の `content/scene-packs/packs/` から JSON をダウンロード
2. アプリの「設定 → シーンパック管理」（または場面ライブラリ下部の「シーンパックを管理」、/packs）でファイルを選ぶ → 検証結果と差分を確認 → 取り込む
3. 14ファイル分くり返す（1ファイル1MB以下、最大218KB）

### C. 開発環境

```bash
npx tsx scripts/validate-packs.ts          # 全ファイルを検証（アプリと同じ validate.ts を使用）
DATABASE_URL=... npx tsx scripts/import-packs.ts   # DBへ一括取り込み
```

## シーンの追加・修正

JSONを直接編集せず、`src/*.txt`（簡易記法）を編集して生成します。

```bash
python3 content/scene-packs/build.py      # src/*.txt → packs/*.json と CATALOG.md を生成（長さ・ID・件数を事前チェック）
npx tsx scripts/validate-packs.ts         # 正式な検証
```

修正したパックは `@version` を上げてください（同じ version は取り込めません）。

記法（1行1項目、`#` 始まりはコメント）:

```
@pack travel-hotel-checkin          ← packId
@version 2.0.0
@title 旅行：ホテル（…）
@desc パックの説明
@category travel                     ← travel / daily / business / academic / custom
@prefix ホテル                       ← シーン名の頭に【ホテル】を付ける（一覧で分類ごとに並ぶ）
@tags hotel                          ← フレーズのタグ

## hotel-checkin-standard            ← scenarioId（英小文字・数字・-）
title: シーン名
level: beginner | 10                 ← レベル | 目安の分数
role: 英語の役名 | polite | 役の説明（日本語）
goal: 学習者の目標
fact: 相手役が知っている事実（英語、何行でも。Twistと合わせて20件以内）
twist: 想定外の展開（英語）
cond: *condition_id | 説明         ← * 付きは必須条件
end: 終了条件
libs: repair, pay                    ← 共通フレーズ集（src/_libs.txt）。省略時は repair のみ
p: intent | 日本語 | 英語 | 言い換え1 / 言い換え2 | 使い方メモ
```

注意: 本文に `<script` や `on〜=` のような文字列は使えません（アプリの安全チェックで拒否されます）。

## schema 拡張の提案（未実施）

現行schemaの範囲で作りましたが、次の項目があるとAIの変化の付け方や画面表示がよくなります。本体の変更が必要なため提案に留めます。

1. `variations: [{ id, description, weight, unlockLevel }]` … Twist を facts から分離。画面で「今回の展開」を後から振り返れる
2. `learnerProfile: { name, partySize, budget, ... }` … 学習者側の設定を facts から分離し、ユーザーが書き換え可能に
3. `subcategory`（例: hotel, airport）… 一覧の絞り込み。現在はタイトルの【】で代用
4. `phrases[].level` / `phrases[].group` … 共通表現とシーン固有表現の区別、初級者向けだけ表示など
5. `aiRole.traits` / `aiRole.speakingRate` … 早口・訛り・不機嫌など相手役の難易度調整
