import { NextResponse } from "next/server";
import { z } from "zod";
import { body, open } from "@/lib/api";
import { authProvider } from "@/lib/auth/provider";
import { createSession, sessionCookies } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

const Schema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });

export const POST = open(async (req) => {
  const input = await body(req, Schema, 10_000);
  const { userId } = await authProvider.authenticate(input);
  const s = await createSession(userId);
  await prisma.auditEvent.create({ data: { userId, action: "auth.login", entityType: "user", entityId: userId } });
  const res = NextResponse.json({ ok: true });
  for (const c of sessionCookies(s)) res.cookies.set(c);
  return res;
});
