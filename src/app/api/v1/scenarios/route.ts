import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export const GET = authed(async (req, { user }) => {
  const u = req.nextUrl.searchParams;
  const q = u.get("q")?.trim().slice(0, 50);
  const category = u.get("category");
  const level = u.get("level");
  const maxMin = Number(u.get("maxMinutes") || 0);
  const language = u.get("language") || "en-US";
  const list = await prisma.scenario.findMany({
    where: {
      pack: { status: "active", language },
      ...(category && category !== "all" ? { category } : {}),
      ...(level && level !== "all" ? { level } : {}),
      ...(maxMin ? { estimatedMinutes: { lte: maxMin } } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { goal: { contains: q, mode: "insensitive" } }, { phrases: { some: { OR: [{ targetText: { contains: q, mode: "insensitive" } }, { sourceText: { contains: q } }] } } }] } : {}),
    },
    include: { pack: true },
    orderBy: [{ category: "asc" }, { title: "asc" }],
  });
  const last = await prisma.conversationSession.findMany({ where: { userId: user.id, scenarioId: { in: list.map((s) => s.id) } }, orderBy: { startedAt: "desc" }, select: { scenarioId: true, startedAt: true, outcome: true } });
  const lastBy = new Map<string, { startedAt: Date; outcome: string | null }>();
  for (const l of last) if (!lastBy.has(l.scenarioId)) lastBy.set(l.scenarioId, l);
  return ok({
    scenarios: list.map((s) => ({ id: s.id, title: s.title, category: s.category, level: s.level, estimatedMinutes: s.estimatedMinutes, pack: `${s.pack.title} v${s.pack.version}`, last: lastBy.get(s.id) ?? null })),
  });
});
