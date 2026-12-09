import { prisma } from "./db";
import { ApiError } from "./errors";
import { providers, type Variation } from "./ai";
import { assertWithinLimit, recordUsage } from "./cost";
import { paraphraseRules } from "./language-rules";

/**
 * 言い回しの多様化。フレーズごとに AI で別表現を1回だけ作り、DBに保存して全員で使い回す（2回目以降は費用ゼロ）。
 * AIが使えない・上限到達のときはルールで作った別表現を返す（保存しない）。
 */
export async function getVariations(phraseId: string, userId: string, requestId: string): Promise<{ base: string; alternatives: string[]; variations: Variation[]; source: string }> {
  const phrase = await prisma.phrase.findUnique({ where: { id: phraseId }, include: { variation: true, scenario: { select: { title: true } } } });
  if (!phrase) throw new ApiError("NOT_FOUND", "フレーズが見つかりません。");
  const alternatives = ((phrase.alternatives as string[]) ?? []).filter(Boolean);
  if (phrase.variation) return { base: phrase.targetText, alternatives, variations: phrase.variation.variations as Variation[], source: phrase.variation.model };
  const known = alternatives;
  const fallback = () => ({ base: phrase.targetText, alternatives, variations: paraphraseRules(phrase.targetText, known), source: "rules" });
  try { await assertWithinLimit(userId); } catch (e) { if (e instanceof ApiError && e.code === "COST_LIMIT_REACHED") return fallback(); throw e; }
  const { llm } = providers();
  try {
    const r = await llm.paraphrase({ english: phrase.targetText, japanese: phrase.sourceText, known, scene: phrase.scenario.title });
    await recordUsage(userId, requestId, r.usage);
    const variations = r.output.length ? r.output : paraphraseRules(phrase.targetText, known);
    await prisma.phraseVariation.upsert({ where: { phraseId }, create: { phraseId, variations, model: `${llm.name}:${r.usage.model}` }, update: {} });
    return { base: phrase.targetText, alternatives, variations, source: llm.name };
  } catch (e) {
    console.error("[variations]", (e as Error).name);
    return fallback();
  }
}

/** 採点で正解として扱う表現（お手本・言い換え・保存済みの別表現） */
export async function acceptedExpressions(phraseId: string): Promise<string[]> {
  const v = await prisma.phraseVariation.findUnique({ where: { phraseId } });
  return ((v?.variations as Variation[] | undefined) ?? []).map((x) => x.text);
}
