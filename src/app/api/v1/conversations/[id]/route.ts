import { authed, noContent, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { getConversation } from "@/lib/conversation/service";

export const GET = authed<{ id: string }>(async (_req, { user, params }) => ok(await getConversation(user.id, params.id)));

export const DELETE = authed<{ id: string }>(async (_req, { user, params }) => {
  const r = await prisma.conversationSession.deleteMany({ where: { id: params.id, userId: user.id } });
  if (!r.count) throw new ApiError("NOT_FOUND", "会話が見つかりません。");
  await prisma.auditEvent.create({ data: { userId: user.id, action: "conversation.delete", entityType: "conversation", entityId: params.id } });
  return noContent();
});
