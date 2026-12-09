/**
 * シーンパックJSONをDBへ一括取り込みする（サーバー上のコマンド用）。画面の取込と同じ検証・取込処理を使う。
 *   npx tsx scripts/import-packs.ts [ディレクトリ or ファイル...]   （既定: content/scene-packs/packs）
 * 同じ packId + version が取り込み済みならスキップ。新しい version は旧版を superseded にして有効化する。
 */
import { PrismaClient } from "@prisma/client";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { validatePackText } from "../src/lib/scene-pack/validate";
import { importPack } from "../src/lib/scene-pack/importer";

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const files = (args.length ? args : ["content/scene-packs/packs"]).flatMap((p) =>
    statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith(".json")).sort().map((f) => join(p, f)) : [p]);
  let bad = 0;
  for (const f of files) {
    const r = validatePackText(readFileSync(f, "utf8"));
    if (!r.ok || !r.pack) { bad++; console.log(`NG    ${f}: ${JSON.stringify(r.errors.slice(0, 5))}`); continue; }
    const pack = r.pack;
    const exists = await prisma.scenarioPack.findUnique({ where: { packKey_version: { packKey: pack.packId, version: pack.version } } });
    if (exists) { console.log(`skip  ${pack.packId}@${pack.version}（取り込み済み）`); continue; }
    await prisma.$transaction((tx) => importPack(tx, pack, { checksum: r.checksum, source: "library" }), { timeout: 120_000 });
    console.log(`import ${pack.packId}@${pack.version}  シーン${pack.scenarios.length}`);
  }
  if (bad) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
