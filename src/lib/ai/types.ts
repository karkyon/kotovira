export type Usage = { provider: string; model: string; operation: string; inputUnits: number; outputUnits: number; costUsd: number };

export type ScenarioCtx = {
  sceneKey: string; title: string; goal: string; level: string; language: string;
  aiRole: { name: string; description: string; languageStyle: string; accent?: string };
  facts: string[];
  successConditions: Array<{ id: string; description: string; required: boolean }>;
  rules: { maxTurns?: number; correctionTiming?: string; endCondition?: string; allowHints?: boolean };
  phrases: Array<{ intent: string; sourceText: string; targetText: string; tags: string[] }>;
};

export type SlotState = { achieved: Record<string, boolean>; asking?: string | null; pendingConfirm?: string | null; extras?: Record<string, string>; twistDone?: boolean };
export type Variant = { seed: number; order: string[]; greeting: number; twist: boolean };
export type Turn = { speaker: "ai" | "user"; text: string };
export type MemoryCtx = { type: string; content: string; example?: string | null };

export type ConverseInput = {
  scenario: ScenarioCtx; state: SlotState; variant: Variant; memories: MemoryCtx[];
  history: Turn[]; userUtterance: string; kind: "start" | "answer" | "repeat"; slow: boolean;
  /** 学習者のレベル（設定画面）。話し方の難しさを変える */
  level?: string;
};
export type ConverseOutput = {
  replyText: string; replyTranslation: string; statePatch: Partial<SlotState>; intent: string;
  shouldEnd: boolean; hints: string[]; suggestion?: string; feedbackFlags: string[];
};

export type ReviewInput = { scenario: ScenarioCtx; state: SlotState; turns: Turn[]; hintCount: number; repeatCount: number; memories: MemoryCtx[] };
export type ConditionResult = { id: string; description: string; status: "achieved" | "partial" | "not_achieved"; evidence: string };
export type ReviewOutput = {
  outcome: "achieved" | "partial" | "not_achieved";
  conditions: ConditionResult[];
  summary: string;
  natural: Array<{ you: string; better: string; why: string }>;
  listening: Array<{ text: string; note: string }>;
  memoryCandidates: Array<{ type: "struggle" | "mastered" | "preference" | "personal_fact"; content: string; example?: string; tags: string[]; requiresApproval: boolean }>;
  nextPractice: string[];
};

/** 言い回しの多様化：同じ意図の別表現 */
export type Variation = { text: string; nuance: string; note: string };
export type ParaphraseInput = { english: string; japanese: string; known: string[]; scene: string };
/** 英→日（中級・上級）：学習者の日本語訳の採点 */
export type JudgeInput = { english: string; reference: string; answer: string };
export type JudgeOutput = { score: number; verdict: "perfect" | "understood" | "retry"; comment: string };
/** 単語タップ：文脈での意味 */
export type ExplainInput = { word: string; sentence: string };
export type ExplainOutput = { meaning: string; note: string };

export interface LlmProvider {
  readonly name: string;
  converse(input: ConverseInput): Promise<{ output: ConverseOutput; usage: Usage }>;
  review(input: ReviewInput): Promise<{ output: ReviewOutput; usage: Usage }>;
  paraphrase(input: ParaphraseInput): Promise<{ output: Variation[]; usage: Usage }>;
  judgeTranslation(input: JudgeInput): Promise<{ output: JudgeOutput; usage: Usage }>;
  explainWord(input: ExplainInput): Promise<{ output: ExplainOutput; usage: Usage }>;
}

export interface SttProvider {
  readonly name: string;
  transcribe(input: { audio: Buffer; mimeType: string; language: string; durationSec: number; expectedText?: string }): Promise<{ text: string; confidence: number; usage: Usage }>;
}
