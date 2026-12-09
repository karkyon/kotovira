import { z } from "zod";
import { authed, body, noContent, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";

export const GET = authed(async (req, { user }) => {
  const type = req.nextUrl.searchParams.get("type");
  const list = await prisma.learningMemory.findMany({ where: { userId: user.id, ...(type ? { memoryType: type } : {}) }, orderBy: [{ memoryType: "asc" }, { importance: "desc" }, { createdAt: "desc" }] });
  const pref = await prisma.userPreference.findUnique({ where: { userId: user.id } });
  return ok({ enabled: pref?.memoryEnabled ?? true, memories: list });
});

const Create = z.object({
  evidenceSessionId: z.string().uuid().optional(),
  items: z.array(z.object({ type: z.enum(["struggle", "mastered", "preference", "personal_fact"]), content: z.string().min(1).max(300), example: z.string().max(300).optional(), tags: z.array(z.string().max(40)).max(10).default([]), approved: z.boolean().default(false) })).max(10),
});

/** レビューの保存候補から記憶を作る。personal_fact は本人の承認（approved）が必須。 */
export const POST = authed(async (req, { user }) => {
  const input = await body(req, Create);
  if (input.evidenceSessionId) {
    const own = await prisma.conversationSession.count({ where: { id: input.evidenceSessionId, userId: user.id } });
    if (!own) throw new ApiError("NOT_FOUND", "会話が見つかりません。");
  }
  const items = input.items.filter((i) => i.type !== "personal_fact" || i.approved);
  const created = await prisma.$transaction(items.map((i) => prisma.learningMemory.create({ data: { userId: user.id, memoryType: i.type, language: "en-US", content: i.content, example: i.example, tags: i.tags, evidenceSessionId: input.evidenceSessionId, importance: i.type === "struggle" ? 3 : 2 } })));
  return ok({ created: created.length }, 201);
});

export const DELETE = authed(async (_req, { user }) => {
  await prisma.learningMemory.deleteMany({ where: { userId: user.id } });
  return noContent();
});
