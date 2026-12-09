import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { StubLlm, makeVariant } from "@/lib/ai/stub";
import type { ScenarioCtx, SlotState } from "@/lib/ai/types";

const pack = JSON.parse(readFileSync("tests/fixtures/hotel-v1.json", "utf8"));
const s = pack.scenarios[0];
const ctx: ScenarioCtx = { sceneKey: s.scenarioId, title: s.title, goal: s.goal, level: s.level, language: "en-US", aiRole: s.aiRole, facts: s.facts, successConditions: s.successConditions, rules: s.conversationRules, phrases: s.phrases.map((p: { intent: string; sourceText: string; targetText: string; tags: string[] }) => ({ ...p })) };
const llm = new StubLlm();

async function play(seed: number, lines: string[]) {
  const variant = makeVariant(ctx, seed);
  let state: SlotState = { achieved: {} };
  const ai: string[] = [];
  let r = await llm.converse({ scenario: ctx, state, variant, memories: [], history: [], userUtterance: "", kind: "start", slow: false });
  ai.push(r.output.replyText); state = r.output.statePatch as SlotState;
  for (const l of lines) {
    r = await llm.converse({ scenario: ctx, state, variant, memories: [], history: [], userUtterance: l, kind: "answer", slow: false });
    ai.push(r.output.replyText); state = { ...state, ...(r.output.statePatch as SlotState) };
    if (r.output.shouldEnd) break;
  }
  return { ai, state, end: r.output.shouldEnd };
}

describe("stub conversation engine", () => {
  it("completes check-in when the user gives name, guests and nights", async () => {
    const { state, end } = await play(7, ["I'd like to check in, please.", "I have a reservation under the name Arima.", "It's for two guests for two nights.", "Yes, please.", "Thank you."]);
    expect(end).toBe(true);
    expect(state.achieved).toMatchObject({ reservation_name: true, guest_count: true, nights: true, checkin_complete: true });
  });
  it("adapts to the user's answer (mismatched guest count triggers a confirmation)", async () => {
    const { ai } = await play(3, ["I'd like to check in.", "Under Arima.", "Three guests."]);
    expect(ai.join(" ")).toMatch(/Did you say 3\?/);
  });
  it("varies wording across sessions", async () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++) seen.add((await play(seed, ["I'd like to check in, please."])).ai.join("|"));
    expect(seen.size).toBeGreaterThan(2);
  });
  it("asks for clarification when the answer is not understood", async () => {
    const { ai } = await play(5, ["I'd like to check in.", "Hmm."]);
    expect(ai.at(-1)).toMatch(/didn't quite get that/);
  });
  it("reviews with at most 3 natural expressions and plural correction", async () => {
    const r = await llm.review({ scenario: ctx, state: { achieved: { reservation_name: true, guest_count: true, nights: true, checkin_complete: true } }, turns: [{ speaker: "user", text: "It's for two night." }, { speaker: "user", text: "I want quiet room." }, { speaker: "user", text: "Arima." }, { speaker: "user", text: "Yes." }], hintCount: 1, repeatCount: 0, memories: [] });
    expect(r.output.natural.length).toBeLessThanOrEqual(3);
    expect(r.output.natural[0].better).toBe("It's for two nights.");
    expect(r.output.memoryCandidates.every((m) => m.type !== "personal_fact")).toBe(true);
  });
});
