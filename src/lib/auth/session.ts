import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "../db";

export const SESSION_COOKIE = "kv_session";
export const CSRF_COOKIE = "kv_csrf";
const TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14日

export type SessionUser = { id: string; email: string | null; displayName: string };
export type Session = { id: string; csrfToken: string; user: SessionUser };

const secure = () => process.env.COOKIE_SECURE === "true";

export async function createSession(userId: string) {
  const id = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await prisma.authSession.create({ data: { id, userId, csrfToken, expiresAt } });
  return { id, csrfToken, expiresAt };
}

export function sessionCookies(s: { id: string; csrfToken: string; expiresAt: Date }) {
  const base = { path: "/", sameSite: "lax" as const, secure: secure(), expires: s.expiresAt };
  return [
    { name: SESSION_COOKIE, value: s.id, httpOnly: true, ...base },
    { name: CSRF_COOKIE, value: s.csrfToken, httpOnly: false, ...base },
  ];
}

async function load(id: string | undefined): Promise<Session | null> {
  if (!id) return null;
  const s = await prisma.authSession.findUnique({ where: { id }, include: { user: true } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  return { id: s.id, csrfToken: s.csrfToken, user: { id: s.user.id, email: s.user.email, displayName: s.user.displayName } };
}

export const getSessionFromRequest = (req: NextRequest) => load(req.cookies.get(SESSION_COOKIE)?.value);

/** Server Component 用 */
export async function currentSession() {
  const c = await cookies();
  return load(c.get(SESSION_COOKIE)?.value);
}

export async function revokeSession(id: string) {
  await prisma.authSession.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
}
