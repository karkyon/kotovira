import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { BedrockRuntimeClient } from "@aws-sdk/client-bedrock-runtime";
import { TranscribeStreamingClient } from "@aws-sdk/client-transcribe-streaming";
import { BedrockLlm, TranscribeStt, parseWav, toConverse } from "@/lib/ai/bedrock";
import { extractJson } from "@/lib/ai/json-llm";
import { encodeWav } from "@/components/useRecorder";
import { makeVariant } from "@/lib/ai/stub";
import type { ScenarioCtx } from "@/lib/ai/types";

const pack = JSON.parse(readFileSync("tests/fixtures/hotel-v1.json", "utf8"));
const s = pack.scenarios[0];
const ctx: ScenarioCtx = { sceneKey: s.scenarioId, title: s.title, goal: s.goal, level: s.level, language: "en-US", aiRole: s.aiRole, facts: s.facts, successConditions: s.successConditions, rules: s.conversationRules, phrases: [] };

afterEach(() => vi.restoreAllMocks());

describe("json extraction", () => {
  it("accepts plain, fenced and prefixed JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Here you go: {"a":3} done')).toEqual({ a: 3 });
    expect(() => extractJson("no json")).toThrow();
  });
});

describe("converse message mapping", () => {
  it("collects system prompts and merges consecutive roles", () => {
    const r = toConverse([{ role: "system", content: "S1" }, { role: "system", content: "S2" }, { role: "user", content: "U1" }, { role: "assistant", content: "A" }, { role: "user", content: "U2" }, { role: "user", content: "U3" }]);
    expect(r.system).toEqual([{ text: "S1" }, { text: "S2" }]);
    expect(r.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(r.messages[2].content).toHaveLength(2);
  });
});

describe("BedrockLlm", () => {
  it("parses Nova output and records token cost", async () => {
    const send = vi.spyOn(BedrockRuntimeClient.prototype, "send").mockResolvedValue({
      output: { message: { role: "assistant", content: [{ text: '```json\n{"replyText":"Welcome! Do you have a reservation?","replyTranslation":"ようこそ","statePatch":{},"intent":"greet","shouldEnd":false,"hints":["名前を伝える"]}\n```' }] } },
      usage: { inputTokens: 1000, outputTokens: 100, totalTokens: 1100 },
    } as never);
    const r = await new BedrockLlm().converse({ scenario: ctx, state: { achieved: {} }, variant: makeVariant(ctx, 1), memories: [], history: [], userUtterance: "", kind: "start", slow: false });
    expect(r.output.replyText).toContain("reservation");
    expect(r.usage).toMatchObject({ provider: "bedrock", model: "amazon.nova-lite-v1:0", inputUnits: 1000, outputUnits: 100 });
    expect(r.usage.costUsd).toBeCloseTo((1000 * 0.06 + 100 * 0.24) / 1e6, 10);
    const cmd = send.mock.calls[0][0] as unknown as { input: { modelId: string; messages: Array<{ role: string }> } };
    expect(cmd.input.modelId).toBe("amazon.nova-lite-v1:0");
    expect(cmd.input.messages[0].role).toBe("user");
  });
  it("maps AccessDenied to a Japanese provider error", async () => {
    vi.spyOn(BedrockRuntimeClient.prototype, "send").mockRejectedValue(Object.assign(new Error("denied"), { name: "AccessDeniedException" }) as never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(new BedrockLlm().converse({ scenario: ctx, state: { achieved: {} }, variant: makeVariant(ctx, 1), memories: [], history: [], userUtterance: "", kind: "start", slow: false })).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });
});

describe("WAV recording and Transcribe", () => {
  const tone = (rate: number, sec: number) => { const a = new Float32Array(rate * sec); for (let i = 0; i < a.length; i++) a[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate); return a; };
  it("encodes 48kHz float audio to 16kHz 16bit mono WAV that the server can parse", async () => {
    const blob = encodeWav([tone(48000, 1)], 48000);
    const w = parseWav(Buffer.from(await blob.arrayBuffer()));
    expect(w?.sampleRate).toBe(16000);
    expect(w?.pcm.length).toBe(16000 * 2);
  });
  it("rejects non-WAV input", () => { expect(parseWav(Buffer.from("not a wav file at all, definitely not a wav file"))).toBeNull(); });
  it("streams PCM to Transcribe and joins final results", async () => {
    const send = vi.spyOn(TranscribeStreamingClient.prototype, "send").mockImplementation((async (cmd: { input: { AudioStream: AsyncIterable<unknown>; MediaSampleRateHertz: number } }) => {
      let chunks = 0;
      for await (const _ of cmd.input.AudioStream) chunks++;
      expect(chunks).toBeGreaterThan(1);
      expect(cmd.input.MediaSampleRateHertz).toBe(16000);
      async function* stream() {
        yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: true, Alternatives: [{ Transcript: "I'd" }] }] } } };
        yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: "I'd like to check in.", Items: [{ Type: "pronunciation", Confidence: 0.9 }, { Type: "pronunciation", Confidence: 0.7 }] }] }] } } };
      }
      return { TranscriptResultStream: stream() };
    }) as never);
    const audio = Buffer.from(await encodeWav([tone(16000, 2)], 16000).arrayBuffer());
    const r = await new TranscribeStt().transcribe({ audio, mimeType: "audio/wav", language: "en-US", durationSec: 2 });
    expect(send).toHaveBeenCalledOnce();
    expect(r.text).toBe("I'd like to check in.");
    expect(r.confidence).toBeCloseTo(0.8);
    expect(r.usage.costUsd).toBeCloseTo((15 / 60) * 0.024); // 最低15秒課金
  });
});
