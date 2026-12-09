import { BedrockRuntimeClient, ConverseCommand, type Message, type SystemContentBlock } from "@aws-sdk/client-bedrock-runtime";
import { TranscribeStreamingClient, StartStreamTranscriptionCommand, type AudioStream, type LanguageCode } from "@aws-sdk/client-transcribe-streaming";
import type { SttProvider, Usage } from "./types";
import { JsonChatLlm, type ChatMsg } from "./json-llm";
import { ApiError } from "../errors";

/**
 * Amazon Bedrock（会話・レビュー）と Amazon Transcribe（文字起こし）。
 * 認証は EC2 の IAM ロール（SDK の既定の認証チェーン）を使うため、APIキーは不要。
 * モデルID・単価は環境変数で上書きできる。単価の既定値は目安なので料金ページで確認すること。
 */
const REGION = () => process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-northeast-1";
const MODEL = () => process.env.BEDROCK_MODEL_ID || "amazon.nova-lite-v1:0";
const PRICE_IN = () => Number(process.env.BEDROCK_PRICE_IN_PER_M ?? 0.06);
const PRICE_OUT = () => Number(process.env.BEDROCK_PRICE_OUT_PER_M ?? 0.24);
const PRICE_STT_MIN = () => Number(process.env.TRANSCRIBE_PRICE_PER_MIN ?? 0.024);
const TIMEOUT_MS = 20_000;

let bedrock: BedrockRuntimeClient | null = null;
let transcribeClient: TranscribeStreamingClient | null = null;
const br = () => (bedrock ??= new BedrockRuntimeClient({ region: REGION() }));
const tc = () => (transcribeClient ??= new TranscribeStreamingClient({ region: REGION() }));

function mapError(e: unknown): never {
  if (e instanceof ApiError) throw e;
  const err = e as { name?: string; message?: string };
  if (err.name === "AbortError" || err.name === "TimeoutError") throw new ApiError("PROVIDER_TIMEOUT", "AIの応答が時間内に返りませんでした。");
  console.error("[bedrock]", err.name, err.message);
  if (err.name === "AccessDeniedException") throw new ApiError("PROVIDER_UNAVAILABLE", "AWSのAIを使う権限がありません（IAMロールかモデルの有効化を確認してください）。");
  if (err.name === "ThrottlingException") throw new ApiError("PROVIDER_UNAVAILABLE", "AIが混み合っています。少し待ってからもう一度お試しください。");
  throw new ApiError("PROVIDER_UNAVAILABLE", "AIプロバイダでエラーが発生しました。");
}

/** OpenAI 形式のメッセージを Converse API 形式へ。system はまとめ、user/assistant は交互になるよう連結する。 */
export function toConverse(messages: ChatMsg[]): { system: SystemContentBlock[]; messages: Message[] } {
  const system: SystemContentBlock[] = messages.filter((m) => m.role === "system").map((m) => ({ text: m.content }));
  const out: Message[] = [];
  for (const m of messages) {
    if (m.role === "system") continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content = [...(last.content ?? []), { text: m.content }];
    else out.push({ role: m.role, content: [{ text: m.content }] });
  }
  if (out[0]?.role !== "user") out.unshift({ role: "user", content: [{ text: "Begin." }] });
  return { system, messages: out };
}

export class BedrockLlm extends JsonChatLlm {
  constructor() {
    super("bedrock", async (msgs, operation) => {
      const { system, messages } = toConverse(msgs);
      try {
        const r = await br().send(
          new ConverseCommand({ modelId: MODEL(), system, messages, inferenceConfig: { maxTokens: operation === "review" ? 1500 : 500, temperature: operation === "review" ? 0.3 : 0.8 } }),
          { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
        );
        const text = (r.output?.message?.content ?? []).map((c) => ("text" in c ? c.text ?? "" : "")).join("");
        const inT = r.usage?.inputTokens ?? 0, outT = r.usage?.outputTokens ?? 0;
        const usage: Usage = { provider: "bedrock", model: MODEL(), operation, inputUnits: inT, outputUnits: outT, costUsd: (inT * PRICE_IN() + outT * PRICE_OUT()) / 1e6 };
        return { text, usage };
      } catch (e) { mapError(e); }
    });
  }
}

/** WAV（PCM 16bit モノラル）を解析して、サンプルレートと PCM 部分を返す。それ以外の形式は null。 */
export function parseWav(buf: Buffer): { sampleRate: number; pcm: Buffer } | null {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  let off = 12, sampleRate = 0, channels = 0, bits = 0, fmt = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") { fmt = buf.readUInt16LE(body); channels = buf.readUInt16LE(body + 2); sampleRate = buf.readUInt32LE(body + 4); bits = buf.readUInt16LE(body + 14); }
    else if (id === "data") {
      if (fmt !== 1 || channels !== 1 || bits !== 16 || !sampleRate) return null;
      return { sampleRate, pcm: buf.subarray(body, Math.min(buf.length, body + size)) };
    }
    off = body + size + (size % 2);
  }
  return null;
}

export class TranscribeStt implements SttProvider {
  readonly name = "transcribe";
  async transcribe(input: { audio: Buffer; mimeType: string; language: string; durationSec: number }) {
    const wav = parseWav(input.audio);
    if (!wav) throw new ApiError("VALIDATION_ERROR", "音声形式に対応していません。アプリを再読み込みしてください。");
    const { sampleRate, pcm } = wav;
    const CHUNK = Math.max(3200, Math.floor(sampleRate / 10) * 2); // 約100ms ごと
    async function* audioStream(): AsyncGenerator<AudioStream> {
      for (let i = 0; i < pcm.length; i += CHUNK) yield { AudioEvent: { AudioChunk: pcm.subarray(i, i + CHUNK) } };
    }
    const language = (["en-US", "en-GB", "en-AU", "en-IN", "ja-JP"].includes(input.language) ? input.language : "en-US") as LanguageCode;
    try {
      const r = await tc().send(
        new StartStreamTranscriptionCommand({ LanguageCode: language, MediaEncoding: "pcm", MediaSampleRateHertz: sampleRate, AudioStream: audioStream() }),
        { abortSignal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      const parts: string[] = [];
      const confs: number[] = [];
      for await (const ev of r.TranscriptResultStream ?? []) {
        for (const res of ev.TranscriptEvent?.Transcript?.Results ?? []) {
          if (res.IsPartial) continue;
          const alt = res.Alternatives?.[0];
          if (alt?.Transcript) parts.push(alt.Transcript);
          for (const it of alt?.Items ?? []) if (it.Type === "pronunciation" && typeof it.Confidence === "number") confs.push(it.Confidence);
        }
      }
      const text = parts.join(" ").trim();
      const confidence = text ? (confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0.8) : 0;
      const sec = pcm.length / 2 / sampleRate;
      // Transcribe ストリーミングは最低15秒分の課金
      const billedSec = Math.max(15, sec);
      return { text, confidence, usage: { provider: "transcribe", model: "transcribe-streaming", operation: "transcribe", inputUnits: Math.round(sec * 10) / 10, outputUnits: text.length, costUsd: (billedSec / 60) * PRICE_STT_MIN() } };
    } catch (e) { mapError(e); }
  }
}
