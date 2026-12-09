import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export const GET = authed(async () => {
  const packs = await prisma.scenarioPack.findMany({ where: { status: { in: ["active", "disabled"] } }, orderBy: { title: "asc" }, include: { scenarios: { include: { _count: { select: { phrases: true } } } } } });
  return ok({ packs: packs.map((p) => ({ id: p.id, packKey: p.packKey, title: p.title, version: p.version, status: p.status, source: p.source, scenes: p.scenarios.length, phrases: p.scenarios.reduce((a, s) => a + s._count.phrases, 0) })) });
});
