import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { ZodError, type ZodType } from "zod";
import { ApiError } from "./errors";
import { getSessionFromRequest, type SessionUser } from "./auth/session";

export type Ctx<P = Record<string, string>> = { user: SessionUser; params: P; requestId: string };

function errorResponse(e: unknown, requestId: string) {
  if (e instanceof ApiError) {
    return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details ?? [], requestId } }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "入力内容が正しくありません。", details: e.issues.map((i) => ({ path: i.path.join("."), reason: i.message })), requestId } }, { status: 400 });
  }
  // 内容（発話・音声）をログに出さない
  console.error(`[api] ${requestId} internal error`, e instanceof Error ? e.name + ": " + e.message.slice(0, 200) : "unknown");
  return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "サーバーでエラーが発生しました。", details: [], requestId } }, { status: 500 });
}

/** 認証必須のAPI。GET以外は CSRF トークン（ヘッダー）を検証する。 */
export function authed<P = Record<string, string>>(handler: (req: NextRequest, ctx: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    const requestId = randomUUID();
    try {
      const session = await getSessionFromRequest(req);
      if (!session) throw new ApiError("UNAUTHENTICATED", "ログインが必要です。");
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        const token = req.headers.get("x-csrf-token");
        if (!token || token !== session.csrfToken) throw new ApiError("FORBIDDEN", "不正なリクエストです（CSRF）。");
      }
      const params = (await route?.params) ?? ({} as P);
      return await handler(req, { user: session.user, params, requestId });
    } catch (e) {
      return errorResponse(e, requestId);
    }
  };
}

export function open(handler: (req: NextRequest, requestId: string) => Promise<Response>) {
  return async (req: NextRequest) => {
    const requestId = randomUUID();
    try { return await handler(req, requestId); } catch (e) { return errorResponse(e, requestId); }
  };
}

export async function body<T>(req: NextRequest, schema: ZodType<T>, maxBytes = 1_048_576): Promise<T> {
  const text = await req.text();
  if (text.length > maxBytes) throw new ApiError("VALIDATION_ERROR", "リクエストが大きすぎます。");
  let raw: unknown;
  try { raw = text ? JSON.parse(text) : {}; } catch { throw new ApiError("VALIDATION_ERROR", "JSONとして読み込めません。"); }
  return schema.parse(raw);
}

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const noContent = () => new NextResponse(null, { status: 204 });
