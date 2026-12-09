import { NextResponse } from "next/server";
import { open } from "@/lib/api";
import { CSRF_COOKIE, SESSION_COOKIE, getSessionFromRequest, revokeSession } from "@/lib/auth/session";
import { ApiError } from "@/lib/errors";

export const POST = open(async (req) => {
  const s = await getSessionFromRequest(req);
  if (s) {
    if (req.headers.get("x-csrf-token") !== s.csrfToken) throw new ApiError("FORBIDDEN", "不正なリクエストです（CSRF）。");
    await revokeSession(s.id);
  }
  const res = new NextResponse(null, { status: 204 });
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(CSRF_COOKIE);
  return res;
});
