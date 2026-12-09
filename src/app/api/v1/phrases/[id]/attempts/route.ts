import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { bestMatch } from "@/lib/phrase-eval";
import { acceptedExpressions } from "@/lib/variations";
import { providers } from "@/lib/ai";
import { assertWithinLimit, recordUsage } from "@/lib/cost";
import { judgeJapanese } from "@/lib/language-rules";

const Schema = z.object({
  direction: z.enum(["ja-en", "en-ja"]),
  response: z.string().max(500).optional(),
  recognizedText: z.string().max(500).optional(),
  choiceCorrect: z.boolean().optional(),
  selfRating: z.enum(["言えた", "もう少し", "言えなかった"]).optional(),
  hintUsed: z.boolean().optional(),
  latencyMs: z.number().int().min(0).max(600000).optional(),
});

export const POST = authed<{ id: string }>(async (req, { user, params, requestId }) => {
  const input = await body(req, Schema);
  const phrase = await prisma.phrase.findUnique({ where: { id: params.id } });
  if (!phrase) throw new ApiError("NOT_FOUND", "フレーズが見つかりません。");
  let result: { score: number; verdict: string; missing: string[]; matched: string; tokens: Array<{ w: string; missing: boolean }>; comment?: string } | null = null;
  const said = input.response ?? input.recognizedText;
  if (input.direction === "ja-en" && said) {
    // お手本・言い換え・AIの別表現のどれに近いかで採点（言い回しの多様化）
    const accepted = [...((phrase.alternatives as string[]) ?? []), ...(await acceptedExpressions(phrase.id))];
    const m = bestMatch(said, phrase.targetText, accepted);
    result = { score: m.r.score, verdict: m.r.verdict, missing: m.r.missing, matched: m.t, tokens: m.r.targetTokens };
  }
  if (input.direction === "en-ja" && said) {
    // 中級・上級：聞いた英語の意味を日本語で答える。AIで意味の一致を採点し、使えなければ文字の近さで判定
    let j = judgeJapanese(phrase.sourceText, said);
    try {
      await assertWithinLimit(user.id);
      const r = await providers().llm.judgeTranslation({ english: phrase.targetText, reference: phrase.sourceText, answer: said });
      await recordUsage(user.id, requestId, r.usage);
      j = r.output;
    } catch { /* 予備の判定を使う */ }
    result = { score: j.score, verdict: j.verdict, missing: [], matched: phrase.sourceText, tokens: [], comment: j.comment };
  }
  const correctness = result ? result.score / 100 : input.choiceCorrect === undefined ? null : input.choiceCorrect ? 1 : 0;
  const attempt = await prisma.phraseAttempt.create({
    data: { userId: user.id, phraseId: phrase.id, direction: input.direction, recognizedText: input.recognizedText, correctedText: input.response, correctness, selfRating: input.selfRating, hintUsed: !!input.hintUsed, latencyMs: input.latencyMs },
  });
  return ok({ attemptId: attempt.id, result, target: phrase.targetText }, 201);
});


