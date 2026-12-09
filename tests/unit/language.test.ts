import { describe, expect, it } from "vitest";
import { connectedSpeech } from "@/lib/pronunciation";
import { lemmaCandidates, lookup } from "@/lib/dictionary";
import { judgeJapanese, paraphraseRules } from "@/lib/language-rules";
import { StubLlm } from "@/lib/ai/stub";
import { toSsml, pickVoice } from "@/lib/ai/tts";

const find = (s: string, span: string) => connectedSpeech(s).find((n) => n.span.toLowerCase() === span.toLowerCase());

describe("connected speech notes", () => {
  it("finds common chunks with katakana guides", () => {
    expect(find("Could you check in for me?", "Could you")).toMatchObject({ kind: "assimilation", sounds: "クッジュ" });
    expect(find("Could you check in for me?", "check in")).toMatchObject({ kind: "linking", sounds: "チェッキン" });
    expect(find("I'm going to the station.", "going to")?.kind).toBe("reduction");
  });
  it("applies generic rules: linking, flap (US only), elision, assimilation, h-drop, silent letters", () => {
    expect(find("I have a reservation.", "have a")?.kind).toBe("linking");
    expect(find("What about it? Let me get up.", "get up")?.kind).toBe("flap");
    expect(connectedSpeech("Let me get up.", { accent: "en-GB" }).some((n) => n.kind === "flap")).toBe(false);
    expect(find("See you next week.", "next week")?.kind).toBe("elision");
    expect(find("Nice to meet you.", "meet you")?.kind).toBe("assimilation");
    expect(find("Please tell him now.", "tell him")?.kind).toBe("h-drop");
    expect(find("Can I have a receipt?", "receipt")?.kind).toBe("silent");
    expect(find("I need twenty dollars.", "twenty")?.sounds).toBe("tweny");
  });
  it("does not split across punctuation and summarises weak forms once", () => {
    expect(find("I'd like to check in, please.", "in, please")).toBeUndefined();
    const weak = connectedSpeech("It's for two guests for two nights.").filter((n) => n.kind === "weak");
    expect(weak).toHaveLength(1);
  });
});

describe("dictionary", () => {
  it("maps inflections to headwords", () => {
    expect(lemmaCandidates("stopped")).toContain("stop");
    expect(lemmaCandidates("cities")).toContain("city");
    expect(lemmaCandidates("making")).toContain("make");
  });
  it("looks up EJDict (public domain) entries", () => {
    expect(lookup("breakfast")[0].senses[0]).toContain("朝食");
    expect(lookup("went")[0]).toMatchObject({ headword: "go" });
    expect(lookup("reservations")[0].headword).toBe("reservation");
    expect(lookup("zzzzqx")).toEqual([]);
  });
});

describe("variations and Japanese judging without AI", () => {
  it("creates different natural expressions with nuance labels", () => {
    const v = paraphraseRules("I'd like to check in, please.");
    expect(v.length).toBeGreaterThanOrEqual(2);
    expect(v.map((x) => x.text)).toContain("Could I check in, please?");
    expect(v.every((x) => x.nuance && x.text !== "I'd like to check in, please.")).toBe(true);
    expect(paraphraseRules("Could you call a taxi?").map((x) => x.text)).toContain("Would you mind calling a taxi?");
  });
  it("judges Japanese meaning by closeness", () => {
    expect(judgeJapanese("予約しています。", "予約してます").verdict).toBe("perfect");
    expect(judgeJapanese("チェックインをお願いします。", "まったく違う話").verdict).toBe("retry");
  });
  it("stub LLM exposes the same operations", async () => {
    const llm = new StubLlm();
    expect((await llm.paraphrase({ english: "Can I pay by card?", japanese: "カードで払えますか", known: [], scene: "shop" })).output.length).toBeGreaterThan(0);
    expect((await llm.judgeTranslation({ english: "x", reference: "朝食は何時ですか", answer: "朝食は何時から" })).output.verdict).not.toBe("retry");
    expect((await llm.explainWord({ word: "breakfast", sentence: "Breakfast is at seven." })).output.meaning).toContain("朝食");
  });
});

describe("natural voice (Polly)", () => {
  it("builds escaped SSML with clamped rate and picks voices by accent", () => {
    expect(toSsml("Tom & Jerry <3", 0.5)).toBe('<speak><prosody rate="70%">Tom &amp; Jerry &lt;3</prosody></speak>');
    expect(pickVoice("en-GB")).toBe("Amy");
    expect(pickVoice("xx")).toBe("Joanna");
  });
});
