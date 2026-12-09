import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { bestMatch } from "@/lib/phrase-eval";

const Schema = z.object({
  direction: z.enum(["ja-en", "en-ja"]),
  response: z.string().max(500).optional(),
  recognizedText: z.string().max(500).optional(),
  choiceCorrect: z.boolean().optional(),
  selfRating: z.enum(["言えた", "もう少し", "言えなかった"]).optional(),
  hintUsed: z.boolean().optional(),
  latencyMs: z.number().int().min(0).max(600000).optional(),
});

export const POST = authed<{ id: string }>(async (req, { user, params }) => {
  const input = await body(req, Schema);
  const phrase = await prisma.phrase.findUnique({ where: { id: params.id } });
  if (!phrase) throw new ApiError("NOT_FOUND", "フレーズが見つかりません。");
  let result: { score: number; verdict: string; missing: string[]; matched: string; tokens: Array<{ w: string; missing: boolean }> } | null = null;
  const said = input.response ?? input.recognizedText;
  if (input.direction === "ja-en" && said) {
    const m = bestMatch(said, phrase.targetText, (phrase.alternatives as string[]) ?? []);
    result = { score: m.r.score, verdict: m.r.verdict, missing: m.r.missing, matched: m.t, tokens: m.r.targetTokens };
  }
  const correctness = result ? result.score / 100 : input.choiceCorrect === undefined ? null : input.choiceCorrect ? 1 : 0;
  const attempt = await prisma.phraseAttempt.create({
    data: { userId: user.id, phraseId: phrase.id, direction: input.direction, recognizedText: input.recognizedText, correctedText: input.response, correctness, selfRating: input.selfRating, hintUsed: !!input.hintUsed, latencyMs: input.latencyMs },
  });
  return ok({ attemptId: attempt.id, result, target: phrase.targetText }, 201);
});


