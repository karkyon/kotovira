"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type RecState = "idle" | "recording" | "denied" | "unsupported";
const MAX_SEC = 30;

/** 押して話す録音。MediaRecorder（iOS Safari は audio/mp4）。ユーザー操作の後にだけマイクを開く。 */
export function useRecorder() {
  const [state, setState] = useState<RecState>("idle");
  const [sec, setSec] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const resolver = useRef<((v: { blob: Blob; durationSec: number } | null) => void) | null>(null);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
  };
  useEffect(() => cleanup, []);

  const start = useCallback(async () => {
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setState("unsupported"); return false; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m));
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        const durationSec = Math.min(MAX_SEC, (Date.now() - started.current) / 1000);
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        cleanup();
        setState("idle");
        resolver.current?.({ blob, durationSec });
        resolver.current = null;
      };
      rec.current = r;
      started.current = Date.now();
      r.start(250);
      setSec(0);
      setState("recording");
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - started.current) / 1000);
        setSec(s);
        if (s >= MAX_SEC) stop();
      }, 250);
      return true;
    } catch {
      setState("denied");
      return false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = useCallback(() => new Promise<{ blob: Blob; durationSec: number } | null>((resolve) => {
    if (!rec.current || rec.current.state === "inactive") { resolve(null); return; }
    resolver.current = resolve;
    rec.current.stop();
  }), []);

  const cancel = useCallback(() => { resolver.current = null; if (rec.current && rec.current.state !== "inactive") { rec.current.onstop = null; rec.current.stop(); } cleanup(); setState("idle"); }, []);

  return { state, sec, start, stop, cancel, setState };
}

export async function transcribe(blob: Blob, durationSec: number, expectedText?: string) {
  const { api } = await import("@/lib/client");
  const fd = new FormData();
  fd.append("audio", blob, "speech");
  fd.append("language", "en-US");
  fd.append("durationSec", String(Math.round(durationSec * 10) / 10));
  if (expectedText) fd.append("expectedText", expectedText);
  return api<{ text: string; confidence: number; lowConfidence: boolean }>("/speech/transcriptions", { method: "POST", body: fd });
}
