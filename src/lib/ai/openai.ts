import type { SttProvider, Usage } from "./types";
import { JsonChatLlm } from "./json-llm";
import { ApiError } from "../errors";

/**
 * OpenAI 接続（fetch のみ、SDK不使用）。モデル名と単価は環境変数で上書きする。
 * 単価は利用開始日に公式料金表で確認して設定すること（既定値は目安）。
 */
const CHAT_MODEL = () => process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";
const STT_MODEL = () => process.env.OPENAI_STT_MODEL || "gpt-4o-mini-transcribe";
const PRICE_IN = () => Number(process.env.OPENAI_PRICE_IN_PER_M ?? 0.15);
const PRICE_OUT = () => Number(process.env.OPENAI_PRICE_OUT_PER_M ?? 0.6);
const PRICE_STT_MIN = () => Number(process.env.OPENAI_PRICE_STT_PER_MIN ?? 0.003);
const TIMEOUT_MS = 20_000;

async function call(path: string, init: RequestInit) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new ApiError("PROVIDER_UNAVAILABLE", "AIプロバイダが設定されていません。");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.openai.com/v1${path}`, { ...init, signal: ctrl.signal, headers: { Authorization: `Bearer ${key}`, ...(init.headers ?? {}) } });
    if (!res.ok) throw new ApiError("PROVIDER_UNAVAILABLE", `AIプロバイダでエラーが発生しました（${res.status}）。`);
    return res.json();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error).name === "AbortError") throw new ApiError("PROVIDER_TIMEOUT", "AIの応答が時間内に返りませんでした。");
    throw new ApiError("PROVIDER_UNAVAILABLE", "AIプロバイダに接続できません。");
  } finally { clearTimeout(t); }
}

export class OpenAiLlm extends JsonChatLlm {
  constructor() {
    super("openai", async (messages, operation) => {
      const r = await call("/chat/completions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: CHAT_MODEL(), messages, response_format: { type: "json_object" }, temperature: 0.8 }) });
      const u = r.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
      const usage: Usage = { provider: "openai", model: CHAT_MODEL(), operation, inputUnits: u.prompt_tokens, outputUnits: u.completion_tokens, costUsd: (u.prompt_tokens * PRICE_IN() + u.completion_tokens * PRICE_OUT()) / 1e6 };
      return { text: String(r.choices?.[0]?.message?.content ?? ""), usage };
    });
  }
}

export class OpenAiStt implements SttProvider {
  readonly name = "openai";
  async transcribe(input: { audio: Buffer; mimeType: string; language: string; durationSec: number }) {
    const ext = input.mimeType.includes("mp4") || input.mimeType.includes("m4a") ? "m4a" : input.mimeType.includes("ogg") ? "ogg" : input.mimeType.includes("wav") ? "wav" : "webm";
    const fd = new FormData();
    fd.append("file", new Blob([new Uint8Array(input.audio)], { type: input.mimeType }), `speech.${ext}`);
    fd.append("model", STT_MODEL());
    fd.append("language", input.language.slice(0, 2));
    const r = await call("/audio/transcriptions", { method: "POST", body: fd });
    const text = String(r.text ?? "").trim();
    return { text, confidence: text ? 0.8 : 0, usage: { provider: "openai", model: STT_MODEL(), operation: "transcribe", inputUnits: input.durationSec, outputUnits: text.length, costUsd: (input.durationSec / 60) * PRICE_STT_MIN() } };
  }
}
