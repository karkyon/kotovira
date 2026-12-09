import type { ConversationSession, ConversationTurn } from "@prisma/client";
import { prisma } from "../db";
import { ApiError } from "../errors";
import { providers, type SlotState, type Variant, type ReviewOutput } from "../ai";
import { makeVariant } from "../ai/stub";
import { assertWithinLimit, recordUsage } from "../cost";
import { selectMemories } from "../memory";
import { toCtx } from "../scenario";

type StoredState = SlotState & { ui?: { hints: string[]; suggestion?: string }; shouldEnd?: boolean };
const MAX_TURNS_CAP = 20;

async function loadOwned(userId: string, id: string) {
  // 所有者条件を必ず付ける（UUIDだけで認可しない）
  const s = await prisma.conversationSession.findFirst({
    where: { id, userId },
    include: { scenario: { include: { phrases: true, pack: true } }, turns: { orderBy: { sequenceNo: "asc" } } },
  });
  if (!s) throw new ApiError("NOT_FOUND", "会話が見つかりません。");
  return s;
}

export function view(s: Awaited<ReturnType<typeof loadOwned>>) {
  const st = s.state as StoredState;
  const conds = toCtx(s.scenario).successConditions;
  const endsAt = s.startedAt.getTime() + s.durationMin * 60_000;
  return {
    id: s.id, status: s.status, mode: s.mode, packVersion: s.packVersion,
    scenario: { id: s.scenario.id, title: s.scenario.title, level: s.scenario.level, aiRoleName: (s.scenario.aiRole as { name: string }).name, category: s.scenario.category },
    conditions: conds.map((c) => ({ ...c, achieved: !!st.achieved?.[c.id] })),
    turns: s.turns.map((t) => ({ seq: t.sequenceNo, speaker: t.speaker, text: t.text, translation: t.translation, correctedText: t.correctedText, confidence: t.sttConfidence })),
    hints: st.ui?.hints ?? [], suggestion: st.ui?.suggestion ?? null, shouldEnd: !!st.shouldEnd,
    remainingSec: Math.max(0, Math.round((endsAt - Date.now()) / 1000)),
    hintCount: s.hintCount, repeatCount: s.repeatCount,
    startedAt: s.startedAt, endedAt: s.endedAt, outcome: s.outcome, summary: s.summary,
    feedback: s.feedbackJson as ReviewOutput | null, memoryIds: s.memoryIds,
  };
}

export async function getConversation(userId: string, id: string) { return view(await loadOwned(userId, id)); }

export async function startConversation(userId: string, requestId: string, input: { scenarioId: string; mode: string; durationMin: number; seed?: number }) {
  const sc = await prisma.scenario.findFirst({ where: { id: input.scenarioId, pack: { status: "active" } }, include: { phrases: true, pack: true } });
  if (!sc) throw new ApiError("NOT_FOUND", "場面が見つかりません。");
  await assertWithinLimit(userId);
  const ctx = toCtx(sc);
  const pref = await prisma.userPreference.findUnique({ where: { userId } });
  const variant: Variant = makeVariant(ctx, input.seed);
  const memories = await selectMemories(userId, sc.pack.language, sc.sceneKey, sc.category);
  const { llm } = providers();
  const { output, usage } = await llm.converse({ scenario: ctx, state: { achieved: {} }, variant, memories: memories.map((m) => ({ type: m.memoryType, content: m.content, example: m.example })), history: [], userUtterance: "", kind: "start", slow: !!pref?.slowSpeech, level: pref?.level });
  const state: StoredState = { ...(output.statePatch as SlotState), achieved: output.statePatch.achieved ?? {}, ui: { hints: output.hints, suggestion: output.suggestion } };
  const session = await prisma.$transaction(async (tx) => {
    const s = await tx.conversationSession.create({
      data: {
        userId, scenarioId: sc.id, packVersion: sc.pack.version, mode: input.mode, durationMin: input.durationMin,
        state, variant, memoryIds: memories.map((m) => m.id), costEstimate: usage.costUsd, outputChars: output.replyText.length,
        turns: { create: { sequenceNo: 1, speaker: "ai", text: output.replyText, translation: output.replyTranslation } },
      },
    });
    if (memories.length) await tx.learningMemory.updateMany({ where: { id: { in: memories.map((m) => m.id) }, userId }, data: { lastUsedAt: new Date(), useCount: { increment: 1 } } });
    await tx.auditEvent.create({ data: { userId, action: "conversation.start", entityType: "conversation", entityId: s.id, metadata: { scenario: sc.sceneKey, packVersion: sc.pack.version } } });
    return s;
  });
  await recordUsage(userId, requestId, usage);
  return getConversation(userId, session.id);
}

export async function takeTurn(userId: string, requestId: string, id: string, input: { text: string; kind: "answer" | "repeat"; idempotencyKey: string; confidence?: number; inputSeconds?: number }) {
  const s = await loadOwned(userId, id);
  const dup = s.turns.find((t) => t.idempotencyKey === input.idempotencyKey);
  if (dup) return view(s); // 再送は冪等に扱う
  if (s.status !== "active") throw new ApiError("CONFLICT", "この会話は終了しています。");
  const st = s.state as StoredState;
  if (st.shouldEnd) throw new ApiError("CONFLICT", "会話は完了しています。レビューへ進んでください。");
  if (Date.now() > s.startedAt.getTime() + (s.durationMin + 2) * 60_000) throw new ApiError("CONFLICT", "時間切れです。会話を終了してレビューを見てください。");
  const rules = toCtx(s.scenario).rules;
  const userTurns = s.turns.filter((t) => t.speaker === "user").length;
  if (userTurns >= Math.min(rules.maxTurns ?? 16, MAX_TURNS_CAP)) throw new ApiError("CONFLICT", "ターン数の上限に達しました。会話を終了してください。");
  await assertWithinLimit(userId);

  const pref = await prisma.userPreference.findUnique({ where: { userId } });
  const memories = s.memoryIds.length ? await prisma.learningMemory.findMany({ where: { id: { in: s.memoryIds }, userId } }) : [];
  const text = input.kind === "repeat" ? "Sorry, could you say that again?" : input.text.trim().slice(0, 500);
  if (!text) throw new ApiError("VALIDATION_ERROR", "発話が空です。");
  const { llm } = providers();
  const { output, usage } = await llm.converse({
    scenario: toCtx(s.scenario), state: st, variant: s.variant as Variant,
    memories: memories.map((m) => ({ type: m.memoryType, content: m.content, example: m.example })),
    history: s.turns.slice(-12).map((t: ConversationTurn) => ({ speaker: t.speaker as "ai" | "user", text: t.text })),
    userUtterance: text, kind: input.kind, slow: !!pref?.slowSpeech, level: pref?.level,
  });
  const achieved = { ...(st.achieved ?? {}), ...((output.statePatch as SlotState).achieved ?? {}) };
  const next: StoredState = { ...st, ...(output.statePatch as SlotState), achieved, ui: { hints: output.hints, suggestion: output.suggestion }, shouldEnd: output.shouldEnd };
  const seq = (s.turns.at(-1)?.sequenceNo ?? 0) + 1;
  try {
    await prisma.$transaction([
      prisma.conversationTurn.create({ data: { sessionId: s.id, sequenceNo: seq, speaker: "user", text, idempotencyKey: input.idempotencyKey, sttConfidence: input.confidence ?? null } }),
      prisma.conversationTurn.create({ data: { sessionId: s.id, sequenceNo: seq + 1, speaker: "ai", text: output.replyText, translation: output.replyTranslation } }),
      prisma.conversationSession.update({ where: { id: s.id }, data: {
        state: next, costEstimate: { increment: usage.costUsd }, outputChars: { increment: output.replyText.length },
        inputSeconds: { increment: input.inputSeconds ?? 0 }, repeatCount: input.kind === "repeat" ? { increment: 1 } : undefined,
      } }),
    ]);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return getConversation(userId, id);
    throw e;
  }
  await recordUsage(userId, requestId, usage);
  return getConversation(userId, id);
}

export async function useHint(userId: string, id: string) {
  const s = await loadOwned(userId, id);
  if (s.status !== "active") throw new ApiError("CONFLICT", "この会話は終了しています。");
  await prisma.conversationSession.update({ where: { id: s.id }, data: { hintCount: { increment: 1 } } });
  return getConversation(userId, id);
}

export async function finishConversation(userId: string, requestId: string, id: string, discard = false) {
  const s = await loadOwned(userId, id);
  if (s.status === "finished" && s.feedbackJson) return view(s);
  if (discard) {
    await prisma.conversationSession.delete({ where: { id: s.id } });
    return null;
  }
  const st = s.state as StoredState;
  const memories = s.memoryIds.length ? await prisma.learningMemory.findMany({ where: { id: { in: s.memoryIds }, userId } }) : [];
  const { llm } = providers();
  let review: ReviewOutput;
  try {
    await assertWithinLimit(userId);
    const r = await llm.review({ scenario: toCtx(s.scenario), state: st, turns: s.turns.map((t) => ({ speaker: t.speaker as "ai" | "user", text: t.text })), hintCount: s.hintCount, repeatCount: s.repeatCount, memories: memories.map((m) => ({ type: m.memoryType, content: m.content })) });
    review = r.output;
    await recordUsage(userId, requestId, r.usage);
  } catch {
    // 上限到達・AI障害時でも記録は残す（簡易レビュー）
    const { StubLlm } = await import("../ai/stub");
    review = (await new StubLlm().review({ scenario: toCtx(s.scenario), state: st, turns: s.turns.map((t) => ({ speaker: t.speaker as "ai" | "user", text: t.text })), hintCount: s.hintCount, repeatCount: s.repeatCount, memories: [] })).output;
  }
  const outcome = review.outcome;
  await prisma.conversationSession.update({ where: { id: s.id }, data: { status: "finished", endedAt: new Date(), outcome, summary: review.summary, feedbackJson: review } });
  await prisma.auditEvent.create({ data: { userId, action: "conversation.finish", entityType: "conversation", entityId: s.id, metadata: { outcome } } });
  return getConversation(userId, id);
}

export type ConversationView = ReturnType<typeof view>;
export type { ConversationSession };
