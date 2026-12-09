import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { startConversation } from "@/lib/conversation/service";

const Schema = z.object({ scenarioId: z.string().uuid(), mode: z.enum(["voice", "quiet", "review"]).default("voice"), durationMin: z.union([z.literal(3), z.literal(5), z.literal(10)]).default(5), seed: z.number().int().optional() });

export const POST = authed(async (req, { user, requestId }) => {
  const input = await body(req, Schema);
  return ok(await startConversation(user.id, requestId, input), 201);
});

export const GET = authed(async (req, { user }) => {
  const scenarioId = req.nextUrl.searchParams.get("scenarioId");
  const list = await prisma.conversationSession.findMany({
    where: { userId: user.id, ...(scenarioId ? { scenarioId } : {}) },
    orderBy: { startedAt: "desc" }, take: 50,
    include: { scenario: { select: { title: true, category: true } }, _count: { select: { turns: true } } },
  });
  return ok({ conversations: list.map((c) => ({ id: c.id, title: c.scenario.title, category: c.scenario.category, status: c.status, outcome: c.outcome, summary: c.summary, startedAt: c.startedAt, endedAt: c.endedAt, turns: c._count.turns, hintCount: c.hintCount })) });
});
