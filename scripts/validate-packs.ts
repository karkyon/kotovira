/**
 * シーンパックJSONを、アプリ本体と同じ検証ロジック（src/lib/scene-pack/validate.ts）で一括検証する。
 *   npx tsx scripts/validate-packs.ts [ディレクトリ or ファイル...]   （既定: content/scene-packs/packs）
 * エラーが1件でもあれば終了コード1。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { validatePackText } from "../src/lib/scene-pack/validate";

const args = process.argv.slice(2);
const targets = (args.length ? args : ["content/scene-packs/packs"]).flatMap((p) =>
  statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith(".json")).sort().map((f) => join(p, f)) : [p]);

let failed = 0, scenes = 0, phrases = 0;
const ids = new Map<string, string>();
for (const file of targets) {
  const text = readFileSync(file, "utf8");
  const r = validatePackText(text);
  if (!r.ok || !r.pack) {
    failed++;
    console.log(`NG  ${file}`);
    for (const e of r.errors.slice(0, 20)) console.log(`    ${e.path}: ${e.reason}`);
    continue;
  }
  const dup = ids.get(r.pack.packId);
  if (dup) { failed++; console.log(`NG  ${file}: packId ${r.pack.packId} が ${dup} と重複`); continue; }
  ids.set(r.pack.packId, file);
  const n = r.pack.scenarios.length, p = r.pack.scenarios.reduce((a, s) => a + s.phrases.length, 0);
  scenes += n; phrases += p;
  console.log(`OK  ${file}  ${r.pack.packId}@${r.pack.version}  シーン${n}  フレーズ${p}  警告${r.warnings.length}  ${(Buffer.byteLength(text) / 1024).toFixed(0)}KB`);
}
console.log(`\n${targets.length}ファイル  シーン合計${scenes}  フレーズ合計${phrases}  NG${failed}`);
process.exit(failed ? 1 : 0);
