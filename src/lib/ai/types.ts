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

export interface LlmProvider {
  readonly name: string;
  converse(input: ConverseInput): Promise<{ output: ConverseOutput; usage: Usage }>;
  review(input: ReviewInput): Promise<{ output: ReviewOutput; usage: Usage }>;
}

export interface SttProvider {
  readonly name: string;
  transcribe(input: { audio: Buffer; mimeType: string; language: string; durationSec: number; expectedText?: string }): Promise<{ text: string; confidence: number; usage: Usage }>;
}
