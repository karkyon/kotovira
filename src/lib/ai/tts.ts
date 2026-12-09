import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from "@aws-sdk/client-polly";
import { ApiError } from "../errors";
import type { Usage } from "./types";

/**
 * 読み上げ（Amazon Polly のニューラル音声）。AI_PROVIDER=bedrock か TTS_PROVIDER=polly のときだけ有効。
 * 無効なときは null を返し、ブラウザ側は端末の読み上げ（speechSynthesis）に切り替える。
 */
export type Accent = "en-US" | "en-GB" | "en-AU";
const VOICES: Record<Accent, { female: VoiceId; male: VoiceId }> = {
  "en-US": { female: "Joanna", male: "Matthew" },
  "en-GB": { female: "Amy", male: "Brian" },
  "en-AU": { female: "Olivia", male: "Olivia" },
};
const ENGINE = () => (process.env.POLLY_ENGINE || "neural") as Engine;
const PRICE_PER_M_CHARS = () => Number(process.env.POLLY_PRICE_PER_M_CHARS ?? 16);
const REGION = () => process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";

export const ttsEnabled = () => (process.env.TTS_PROVIDER || (process.env.AI_PROVIDER === "bedrock" ? "polly" : "none")) === "polly";

export function pickVoice(accent?: string, gender?: string): VoiceId {
  const a = (["en-US", "en-GB", "en-AU"].includes(accent ?? "") ? accent : "en-US") as Accent;
  return VOICES[a][gender === "male" ? "male" : "female"];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
/** 速度は SSML の prosody で指定（0.7〜1.2倍） */
export function toSsml(text: string, rate: number) {
  const pct = Math.round(Math.min(1.2, Math.max(0.7, rate)) * 100);
  return `<speak><prosody rate="${pct}%">${esc(text)}</prosody></speak>`;
}

// 同じ文の再生は課金せずに返す（会話中の「もう一度」など）。最大300件、プロセス内のみ
const cache = new Map<string, Buffer>();
const CACHE_MAX = 300;

let client: PollyClient | null = null;
export async function synthesize(text: string, opts: { rate: number; voice: VoiceId }): Promise<{ audio: Buffer; usage: Usage | null }> {
  const key = `${opts.voice}|${opts.rate}|${text}`;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return { audio: hit, usage: null }; }
  client ??= new PollyClient({ region: REGION() });
  try {
    const r = await client.send(new SynthesizeSpeechCommand({ Engine: ENGINE(), OutputFormat: "mp3", SampleRate: "24000", TextType: "ssml", Text: toSsml(text, opts.rate), VoiceId: opts.voice }), { abortSignal: AbortSignal.timeout(15_000) });
    const audio = Buffer.from(await r.AudioStream!.transformToByteArray());
    cache.set(key, audio);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
    const chars = r.RequestCharacters ?? text.length;
    return { audio, usage: { provider: "polly", model: `${ENGINE()}:${opts.voice}`, operation: "tts", inputUnits: chars, outputUnits: audio.length, costUsd: (chars * PRICE_PER_M_CHARS()) / 1e6 } };
  } catch (e) {
    console.error("[polly]", (e as Error).name, (e as Error).message?.slice(0, 200));
    throw new ApiError("PROVIDER_UNAVAILABLE", "音声を作れませんでした。端末の読み上げに切り替えます。");
  }
}
