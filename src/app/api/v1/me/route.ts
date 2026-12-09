import { NextResponse } from "next/server";
import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { CSRF_COOKIE, SESSION_COOKIE } from "@/lib/auth/session";

export const GET = authed(async (_req, { user }) => {
  const prefs = await prisma.userPreference.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  const [memories, packs] = await Promise.all([
    prisma.learningMemory.count({ where: { userId: user.id } }),
    prisma.scenarioPack.count({ where: { status: { in: ["active", "disabled"] } } }),
  ]);
  return ok({ user, preferences: prefs, counts: { memories, packs } });
});

/** アカウント削除（会話・記憶・試行・セッションはカスケード削除） */
export const DELETE = authed(async (req, { user }) => {
  const { confirm } = await body(req, z.object({ confirm: z.string() }));
  if (confirm !== "削除") throw new ApiError("VALIDATION_ERROR", "確認のため「削除」と入力してください。");
  await prisma.auditEvent.create({ data: { userId: null, action: "account.delete", entityType: "user", entityId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
  const res = new NextResponse(null, { status: 204 });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(CSRF_COOKIE);
  return res;
});
