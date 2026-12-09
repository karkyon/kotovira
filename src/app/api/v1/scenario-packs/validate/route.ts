import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { MAX_PACK_BYTES, validatePackText } from "@/lib/scene-pack/validate";
import { diffAgainstLatest } from "@/lib/scene-pack/importer";

/** 本文はJSONそのもの（text）。ヘッダー x-filename でファイル名。 */
export const POST = authed(async (req) => {
  const text = await req.text();
  if (text.length > MAX_PACK_BYTES * 2) throw new ApiError("VALIDATION_ERROR", "ファイルが大きすぎます。");
  const r = validatePackText(text);
  if (r.ok && r.pack) {
    const dup = await prisma.scenarioPack.findUnique({ where: { packKey_version: { packKey: r.pack.packId, version: r.pack.version } } });
    if (dup) r.errors.push({ path: "version", reason: `${r.pack.packId} の ${r.pack.version} はすでに取り込み済みです。version を上げてください` });
  }
  const ok_ = r.ok && !r.errors.length;
  const p = r.pack;
  return ok({
    ok: ok_, errors: r.errors, warnings: r.warnings, checksum: r.checksum,
    preview: ok_ && p ? {
      packId: p.packId, version: p.version, title: p.title, language: p.language, supportLanguage: p.supportLanguage,
      scenes: p.scenarios.map((s) => ({ title: s.title, category: s.category, level: s.level, estimatedMinutes: s.estimatedMinutes, goal: s.goal, phrases: s.phrases.map((f) => ({ sourceText: f.sourceText, targetText: f.targetText })) })),
      diff: await diffAgainstLatest(prisma, p),
    } : null,
  });
});
