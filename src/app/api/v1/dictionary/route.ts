import { authed, ok } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { lookup } from "@/lib/dictionary";

/** 単語タップ辞書（サーバー内の英和辞書。費用ゼロ） */
export const GET = authed(async (req) => {
  const word = (req.nextUrl.searchParams.get("word") ?? "").trim().slice(0, 40);
  if (!/^[A-Za-z][A-Za-z'’-]*$/.test(word)) throw new ApiError("VALIDATION_ERROR", "英単語を指定してください。");
  return ok({ word, entries: lookup(word) });
});
