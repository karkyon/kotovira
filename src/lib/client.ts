"use client";

export class ClientError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: unknown) { super(message); }
}

const csrf = () => document.cookie.split("; ").find((c) => c.startsWith("kv_csrf="))?.split("=")[1] ?? "";

export async function api<T = unknown>(path: string, opts: { method?: string; json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}): Promise<T> {
  const method = opts.method ?? (opts.json !== undefined || opts.body ? "POST" : "GET");
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (method !== "GET") headers["x-csrf-token"] = decodeURIComponent(csrf());
  if (opts.json !== undefined) headers["content-type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { method, headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body, credentials: "same-origin" });
  } catch {
    throw new ClientError("NETWORK", "通信できませんでした。電波の良い場所で再試行してください。", 0);
  }
  if (res.status === 401 && !path.startsWith("/auth/login")) { location.href = "/login"; throw new ClientError("UNAUTHENTICATED", "ログインが必要です。", 401); }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ClientError(data?.error?.code ?? "ERROR", data?.error?.message ?? "エラーが発生しました。", res.status, data?.error?.details);
  return data as T;
}

let voices: SpeechSynthesisVoice[] = [];
/** 端末の読み上げ（サーバー音声が使えないときの予備）。iOS では高品質音声（Premium/Enhanced）を優先 */
function browserSpeak(text: string, opts: SpeakOpts) {
  try {
    if (!("speechSynthesis" in window)) { opts.onEnd?.(); return false; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = opts.lang ?? voicePrefs.accent ?? "en-US";
    u.rate = opts.rate ?? voicePrefs.baseRate;
    if (!voices.length) voices = speechSynthesis.getVoices();
    const same = voices.filter((x) => x.lang === u.lang);
    const v = same.find((x) => /premium|enhanced|natural|neural/i.test(x.name)) ?? same.find((x) => /samantha|daniel|karen|google/i.test(x.name)) ?? same[0] ?? voices.find((x) => x.lang.startsWith(u.lang.slice(0, 2)));
    if (v) u.voice = v;
    u.onend = () => opts.onEnd?.();
    u.onerror = () => opts.onEnd?.();
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  } catch { opts.onEnd?.(); return false; }
}

export type SpeakOpts = { rate?: number; lang?: string; onEnd?: () => void };
/** 読み上げの既定値（設定画面のレベル・アクセントから）。LEVEL_RATE はレベル別の速さ */
export const LEVEL_RATE: Record<string, number> = { beginner: 0.85, elementary: 0.85, intermediate: 1, advanced: 1.05 };
const voicePrefs: { accent?: string; baseRate: number; loaded: boolean } = { baseRate: 1, loaded: false };
export function configureVoice(p: { accent?: string; level?: string }) {
  if (p.accent) voicePrefs.accent = p.accent;
  if (p.level) voicePrefs.baseRate = LEVEL_RATE[p.level] ?? 1;
  voicePrefs.loaded = true;
}
export const baseRate = () => voicePrefs.baseRate;

// サーバー音声（Amazon Polly）。iOS は「ユーザー操作中に一度再生した audio 要素」なら後から自動再生できるので、1つの要素を使い回す
let serverTts: boolean | null = null;
let audioEl: HTMLAudioElement | null = null;
let unlocked = false;
let seq = 0;
const urlCache = new Map<string, string>();
function el() {
  if (!audioEl && typeof window !== "undefined") { audioEl = new Audio(); audioEl.preload = "auto"; }
  return audioEl;
}
function silentUrl() {
  const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}
/** 最初のタップで audio 要素を有効化する（画面のどこを触っても1回だけ） */
export function installAudioUnlock() {
  if (typeof window === "undefined" || unlocked) return;
  const go = () => {
    const a = el();
    if (!a || unlocked) return;
    unlocked = true;
    if (!a.src || a.paused) { a.src = silentUrl(); a.play().catch(() => { unlocked = false; }); }
  };
  window.addEventListener("pointerdown", go, { capture: true, passive: true });
  window.addEventListener("touchend", go, { capture: true, passive: true });
}
async function loadPrefs() {
  if (voicePrefs.loaded) return;
  try { const me = await api<{ preferences: { accent?: string; level?: string } }>("/me"); configureVoice(me.preferences); } catch { voicePrefs.loaded = true; }
}
async function ttsUrl(text: string, rate: number) {
  const key = `${voicePrefs.accent ?? ""}|${rate}|${text}`;
  const hit = urlCache.get(key);
  if (hit) return hit;
  const res = await fetch("/api/v1/speech/synthesis", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": decodeURIComponent(csrf()) }, body: JSON.stringify({ text: text.slice(0, 600), rate, accent: voicePrefs.accent }) });
  if (res.status === 501) { serverTts = false; throw new Error("disabled"); }
  if (!res.ok) throw new Error("tts " + res.status);
  serverTts = true;
  const url = URL.createObjectURL(await res.blob());
  urlCache.set(key, url);
  if (urlCache.size > 60) { const [k, u] = urlCache.entries().next().value!; URL.revokeObjectURL(u); urlCache.delete(k); }
  return url;
}

/** 英文を読み上げる。サーバーの自然な音声を使い、失敗したら端末の読み上げに切り替える。戻り値 false は「音声を出せない」 */
export function speak(text: string, opts: SpeakOpts = {}) {
  if (typeof window === "undefined") return false;
  if (opts.lang && !opts.lang.startsWith("en")) return browserSpeak(text, opts);
  if (serverTts === false) return browserSpeak(text, opts);
  const my = ++seq;
  try { speechSynthesis.cancel(); } catch { /* noop */ }
  el()?.pause();
  (async () => {
    await loadPrefs();
    const rate = Math.round(Math.min(1.2, Math.max(0.7, opts.rate ?? voicePrefs.baseRate)) * 20) / 20;
    const url = await ttsUrl(text, rate);
    if (my !== seq) return;
    const a = el()!;
    a.onended = () => { if (my === seq) opts.onEnd?.(); };
    a.onerror = () => { if (my === seq) browserSpeak(text, opts); };
    a.src = url;
    await a.play();
  })().catch(() => { if (my === seq) browserSpeak(text, opts); });
  return true;
}
export const stopSpeak = () => {
  seq++;
  try { audioEl?.pause(); } catch { /* noop */ }
  try { speechSynthesis.cancel(); } catch { /* noop */ }
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export function relDate(iso: string | Date) {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400_000);
  if (days <= 0) return "今日";
  if (days === 1) return "昨日";
  if (days < 7) return `${days}日前`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
export const OUTCOME: Record<string, [string, string]> = { achieved: ["達成", "ok"], partial: ["部分達成", "mid"], not_achieved: ["未達成", "rec"] };
