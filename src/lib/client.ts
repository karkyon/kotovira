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
export function speak(text: string, opts: { rate?: number; lang?: string; onEnd?: () => void } = {}) {
  try {
    if (!("speechSynthesis" in window)) { opts.onEnd?.(); return false; }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = opts.lang ?? "en-US";
    u.rate = opts.rate ?? 1;
    if (!voices.length) voices = speechSynthesis.getVoices();
    const v = voices.find((x) => x.lang === u.lang) ?? voices.find((x) => x.lang.startsWith(u.lang.slice(0, 2)));
    if (v) u.voice = v;
    u.onend = () => opts.onEnd?.();
    u.onerror = () => opts.onEnd?.();
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  } catch { opts.onEnd?.(); return false; }
}
export const stopSpeak = () => { try { speechSynthesis.cancel(); } catch { /* noop */ } };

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
