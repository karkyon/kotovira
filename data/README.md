# data/

- `ejdict.tsv.gz` — 英和辞書データ EJDict-hand（kujirahand/EJDict、**パブリックドメイン CC0**）。
  単語タップ辞書（`src/lib/dictionary.ts`）がサーバー内で読み込む。外部の辞書APIは使わない（通信・費用・プライバシーのため）。
  更新: `src/*.txt` を連結して `awk -F'\t' 'NF>=2'` → `gzip -9`。
