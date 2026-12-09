import { authed, ok } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { providers } from "@/lib/ai";
import { assertWithinLimit, recordUsage } from "@/lib/cost";

const MAX_BYTES = 2_000_000; // 約30秒
const MAX_SEC = 30;

export const POST = authed(async (req, { user, requestId }) => {
  const fd = await req.formData();
  const file = fd.get("audio");
  const language = ["en-US", "en-GB", "en-AU", "ja-JP"].includes(String(fd.get("language"))) ? String(fd.get("language")) : "en-US";
  const durationSec = Number(fd.get("durationSec") ?? 0);
  const expectedText = fd.get("expectedText") ? String(fd.get("expectedText")).slice(0, 300) : undefined;
  if (!(file instanceof Blob)) throw new ApiError("VALIDATION_ERROR", "音声がありません。");
  if (file.size > MAX_BYTES || durationSec > MAX_SEC + 1) throw new ApiError("AUDIO_TOO_LONG", "録音は30秒以内にしてください。");
  await assertWithinLimit(user.id);
  // 音声はメモリ上だけで扱い、保存しない（store_audio=false）
  const audio = Buffer.from(await file.arrayBuffer());
  const { stt } = providers();
  const r = await stt.transcribe({ audio, mimeType: file.type || "audio/webm", language, durationSec, expectedText });
  audio.fill(0);
  await recordUsage(user.id, requestId, r.usage);
  return ok({ text: r.text, confidence: r.confidence, lowConfidence: r.confidence < 0.7 });
});
