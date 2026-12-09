import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { MAX_PACK_BYTES, validatePackText } from "@/lib/scene-pack/validate";
import { importPack } from "@/lib/scene-pack/importer";

/** 検証済みのJSONを明示操作で取り込む。サーバー側で必ず再検証し、部分取込はしない。 */
export const POST = authed(async (req, { user }) => {
  let filename = "pack.json";
  try { filename = decodeURIComponent(req.headers.get("x-filename") ?? "pack.json").slice(0, 200); } catch { /* keep default */ }
  const text = await req.text();
  if (text.length > MAX_PACK_BYTES * 2) throw new ApiError("VALIDATION_ERROR", "ファイルが大きすぎます。");
  const r = validatePackText(text);
  const dupImport = await prisma.packImport.findFirst({ where: { userId: user.id, checksum: r.checksum, status: "imported" } });
  if (dupImport) throw new ApiError("CONFLICT", "同じ内容のファイルはすでに取り込み済みです。");
  if (!r.ok || !r.pack) {
    await prisma.packImport.create({ data: { userId: user.id, filename, checksum: r.checksum, status: "rejected", validationReport: { errors: r.errors, warnings: r.warnings } } });
    throw new ApiError("SCENARIO_PACK_VALIDATION_FAILED", "JSONパックの検証に失敗しました。", r.errors);
  }
  const pack = r.pack;
  const exists = await prisma.scenarioPack.findUnique({ where: { packKey_version: { packKey: pack.packId, version: pack.version } } });
  if (exists) throw new ApiError("CONFLICT", `${pack.packId} の ${pack.version} はすでに取り込み済みです。`, [{ path: "version", reason: "duplicate" }]);
  const created = await prisma.$transaction(async (tx) => {
    const c = await importPack(tx, pack, { checksum: r.checksum, createdBy: user.id });
    await tx.packImport.create({ data: { userId: user.id, filename, packKey: pack.packId, version: pack.version, checksum: r.checksum, status: "imported", validationReport: { errors: [], warnings: r.warnings } } });
    await tx.auditEvent.create({ data: { userId: user.id, action: "pack.import", entityType: "scenario_pack", entityId: c.id, metadata: { packId: pack.packId, version: pack.version } } });
    return c;
  });
  return ok({ id: created.id, packId: pack.packId, version: pack.version }, 201);
});
