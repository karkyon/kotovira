import { authed, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { selectMemories } from "@/lib/memory";

export const GET = authed<{ id: string }>(async (_req, { user, params }) => {
  const s = await prisma.scenario.findFirst({ where: { id: params.id }, include: { pack: true, phrases: { orderBy: { sortOrder: "asc" } } } });
  if (!s) throw new ApiError("NOT_FOUND", "場面が見つかりません。");
  const memories = await selectMemories(user.id, s.pack.language, s.sceneKey, s.category);
  const last = await prisma.conversationSession.findFirst({ where: { userId: user.id, scenarioId: s.id }, orderBy: { startedAt: "desc" } });
  return ok({
    scenario: {
      id: s.id, sceneKey: s.sceneKey, title: s.title, category: s.category, level: s.level, estimatedMinutes: s.estimatedMinutes, goal: s.goal,
      aiRole: s.aiRole, successConditions: s.successConditions, pack: { title: s.pack.title, version: s.pack.version, status: s.pack.status },
      phrases: s.phrases.map((p) => ({ id: p.id, intent: p.intent, sourceText: p.sourceText, targetText: p.targetText, alternatives: p.alternatives, notes: p.notes, audioText: p.audioText })),
    },
    memories: memories.map((m) => ({ id: m.id, type: m.memoryType, content: m.content })),
    last: last ? { outcome: last.outcome, startedAt: last.startedAt } : null,
  });
});
