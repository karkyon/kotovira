"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type RecState = "idle" | "recording" | "denied" | "unsupported";
const MAX_SEC = 30;
const TARGET_RATE = 16000;

/** Float32 の連結サンプルを 16kHz・16bit・モノラルの WAV にする（Amazon Transcribe / OpenAI どちらでも読める形式） */
export function encodeWav(chunks: Float32Array[], inRate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Float32Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  const ratio = inRate / TARGET_RATE;
  const outLen = Math.floor(total / ratio);
  const buf = new ArrayBuffer(44 + outLen * 2);
  const v = new DataView(buf);
  const w = (p: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + outLen * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, TARGET_RATE, true); v.setUint32(28, TARGET_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, outLen * 2, true);
  for (let i = 0; i < outLen; i++) {
    // 区間平均で間引き（簡易ローパス）
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b && j < total; j++) s += all[j];
    const x = Math.max(-1, Math.min(1, s / (b - a)));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

type Ctx = { ctx: AudioContext; stream: MediaStream; node: ScriptProcessorNode; src: MediaStreamAudioSourceNode };

/** 押して話す録音。Web Audio で PCM を取り、停止時に WAV にまとめる。ユーザー操作の後にだけマイクを開く。 */
export function useRecorder() {
  const [state, setState] = useState<RecState>("idle");
  const [sec, setSec] = useState(0);
  const rec = useRef<Ctx | null>(null);
  const chunks = useRef<Float32Array[]>([]);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    r.node.onaudioprocess = null;
    try { r.src.disconnect(); r.node.disconnect(); } catch { /* noop */ }
    r.stream.getTracks().forEach((t) => t.stop());
    r.ctx.close().catch(() => undefined);
  };
  useEffect(() => cleanup, []);

  const stop = useCallback(async (): Promise<{ blob: Blob; durationSec: number } | null> => {
    const r = rec.current;
    if (!r) return null;
    const rate = r.ctx.sampleRate;
    const durationSec = Math.min(MAX_SEC, (Date.now() - started.current) / 1000);
    cleanup();
    setState("idle");
    const blob = encodeWav(chunks.current, rate);
    chunks.current = [];
    return { blob, durationSec };
  }, []);

  const start = useCallback(async () => {
    const AC: typeof AudioContext | undefined = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
    if (!AC || !navigator.mediaDevices?.getUserMedia) { setState("unsupported"); return false; }
    let ctxRef: AudioContext | null = null;
    try {
      // AudioContext はユーザー操作の中で作る（iOS Safari の自動再生制限）
      ctxRef = new AC();
      const ctx = ctxRef;
      const resumed = ctx.resume().catch(() => undefined);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      await resumed;
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      chunks.current = [];
      node.onaudioprocess = (e) => { chunks.current.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
      src.connect(node);
      node.connect(ctx.destination); // 出力は無音（出力バッファに書かない）
      rec.current = { ctx, stream, node, src };
      started.current = Date.now();
      setSec(0);
      setState("recording");
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - started.current) / 1000);
        setSec(s);
        if (s >= MAX_SEC) void stop();
      }, 250);
      return true;
    } catch {
      cleanup();
      ctxRef?.close().catch(() => undefined);
      setState("denied");
      return false;
    }
  }, [stop]);

  const cancel = useCallback(() => { chunks.current = []; cleanup(); setState("idle"); }, []);

  return { state, sec, start, stop, cancel, setState };
}

export async function transcribe(blob: Blob, durationSec: number, expectedText?: string, language = "en-US") {
  const { api } = await import("@/lib/client");
  const fd = new FormData();
  fd.append("audio", blob, "speech.wav");
  fd.append("language", language);
  fd.append("durationSec", String(Math.round(durationSec * 10) / 10));
  if (expectedText) fd.append("expectedText", expectedText);
  return api<{ text: string; confidence: number; lowConfidence: boolean }>("/speech/transcriptions", { method: "POST", body: fd });
}
