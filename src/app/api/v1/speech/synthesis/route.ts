import { NextResponse } from "next/server";
import { z } from "zod";
import { authed, body } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { assertWithinLimit, recordUsage } from "@/lib/cost";
import { pickVoice, synthesize, ttsEnabled } from "@/lib/ai/tts";

const Body = z.object({ text: z.string().trim().min(1).max(600), rate: z.number().min(0.7).max(1.2).default(1), accent: z.string().max(10).optional(), gender: z.enum(["female", "male"]).optional() }).strict();

/** 英文を自然な音声（mp3）にする。無効な環境では 501 を返し、ブラウザは端末の読み上げを使う。 */
export const POST = authed(async (req, { user, requestId }) => {
  if (!ttsEnabled()) throw new ApiError("NOT_IMPLEMENTED", "サーバー音声は無効です。");
  const b = await body(req, Body, 4096);
  await assertWithinLimit(user.id);
  const rate = Math.round(b.rate * 20) / 20; // 0.05 刻みにそろえてキャッシュを効かせる
  const r = await synthesize(b.text, { rate, voice: pickVoice(b.accent, b.gender) });
  if (r.usage) await recordUsage(user.id, requestId, r.usage);
  return new NextResponse(new Uint8Array(r.audio), { status: 200, headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=86400" } });
});
