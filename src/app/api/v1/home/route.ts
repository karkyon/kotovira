import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { usageSummary, tokyoBoundaries } from "@/lib/cost";

export const GET = authed(async (_req, { user }) => {
  const last = await prisma.conversationSession.findFirst({ where: { userId: user.id }, orderBy: { startedAt: "desc" }, include: { scenario: true } });
  const weekAgo = new Date(tokyoBoundaries().day.getTime() - 6 * 86400_000);
  const [recentSessions, attempts, fixes, usage, prefs, suggestions] = await Promise.all([
    prisma.conversationSession.findMany({ where: { userId: user.id, startedAt: { gte: weekAgo } }, select: { startedAt: true, outcome: true, status: true } }),
    prisma.phraseAttempt.count({ where: { userId: user.id, attemptedAt: { gte: weekAgo }, OR: [{ selfRating: "言えた" }, { correctness: { gte: 0.9 } }] } }),
    prisma.learningMemory.findMany({ where: { userId: user.id, memoryType: "struggle" }, orderBy: [{ importance: "desc" }, { createdAt: "desc" }], take: 3 }),
    usageSummary(user.id),
    prisma.userPreference.findUnique({ where: { userId: user.id } }),
    prisma.scenario.findMany({ where: { pack: { status: "active" } }, include: { pack: true }, take: 3, orderBy: { title: "asc" } }),
  ]);
  const days = recentSessions.map((s) => new Date(s.startedAt.getTime() + 9 * 3600_000).toISOString().slice(0, 10));
  const finished = recentSessions.filter((s) => s.status === "finished");
  return ok({
    user, dailyMinutes: prefs?.dailyMinutes ?? 5,
    continue: last ? { scenarioId: last.scenarioId, title: last.scenario.title, outcome: last.outcome, conversationId: last.status === "active" ? last.id : null } : null,
    fixes: fixes.map((m) => ({ id: m.id, content: m.content, example: m.example })),
    week: { days: Array.from(new Set(days)), achieved: finished.filter((s) => s.outcome === "achieved").length, finished: finished.length, phrasesOk: attempts },
    usage, suggestions: suggestions.map((s) => ({ id: s.id, title: s.title, category: s.category, level: s.level, estimatedMinutes: s.estimatedMinutes })),
  });
});
