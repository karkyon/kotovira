import type { Phrase, Scenario, ScenarioPack } from "@prisma/client";
import type { ScenarioCtx } from "./ai/types";

export const LEVEL_JA: Record<string, string> = { beginner: "初級", elementary: "初中級", intermediate: "中級", advanced: "上級" };
export const CATEGORY_JA: Record<string, string> = { travel: "旅行", daily: "日常", business: "ビジネス", academic: "学術", custom: "カスタム" };

export function toCtx(s: Scenario & { phrases: Phrase[]; pack: ScenarioPack }): ScenarioCtx {
  return {
    sceneKey: s.sceneKey, title: s.title, goal: s.goal, level: s.level, language: s.pack.language,
    aiRole: s.aiRole as ScenarioCtx["aiRole"], facts: (s.facts as string[]) ?? [],
    successConditions: s.successConditions as ScenarioCtx["successConditions"],
    rules: (s.rules as ScenarioCtx["rules"]) ?? {},
    phrases: s.phrases.sort((a, b) => a.sortOrder - b.sortOrder).map((p) => ({ intent: p.intent, sourceText: p.sourceText, targetText: p.targetText, tags: p.tags })),
  };
}
