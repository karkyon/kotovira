import { z } from "zod";
import { authed, body, noContent, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";

export const PATCH = authed<{ id: string }>(async (req, { user, params }) => {
  const data = await body(req, z.object({ content: z.string().min(1).max(300).optional(), importance: z.number().int().min(1).max(3).optional() }).strict());
  const r = await prisma.learningMemory.updateMany({ where: { id: params.id, userId: user.id }, data });
  if (!r.count) throw new ApiError("NOT_FOUND", "記憶が見つかりません。");
  return ok(await prisma.learningMemory.findFirst({ where: { id: params.id, userId: user.id } }));
});

export const DELETE = authed<{ id: string }>(async (_req, { user, params }) => {
  const r = await prisma.learningMemory.deleteMany({ where: { id: params.id, userId: user.id } });
  if (!r.count) throw new ApiError("NOT_FOUND", "記憶が見つかりません。");
  return noContent();
});
