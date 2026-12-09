"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z", book: "M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v3", replay: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5", bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  x: "M6 6l12 12M18 6 6 18", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4", check: "M5 12.5 10 17 19 7", edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", upload: "M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3", alert: "M12 3 2 20h20zM12 10v4M12 17v.5",
  wifioff: "M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.8M19 13a10 10 0 0 0-2.3-1.7M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01", kb: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
  ask: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01", slow: "M4 15a8 8 0 1 1 16 0M12 15l-3.5-4",
  brain: "M12 5a3 3 0 0 0-5.6 1.5A3 3 0 0 0 4.5 11a3 3 0 0 0 1.3 5A3 3 0 0 0 12 18.5zM12 5a3 3 0 0 1 5.6 1.5A3 3 0 0 1 19.5 11a3 3 0 0 1-1.3 5A3 3 0 0 1 12 18.5M12 5v14", pack: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 6 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-6-3.5-9s1-6.5 3.5-9z", shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10", vol: "M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12", filter: "M4 6h16M7 12h10M10 18h4", send: "M5 12h14M13 6l6 6-6 6",
  tr: "M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c-1 4-4 7-6 8M13 21l4-9 4 9M14.5 18h5", meter: "M4 15a8 8 0 1 1 16 0M12 15l4-4", stop: "M7 7h10v10H7z", pause: "M8 5v14M16 5v14",
};
export function Icon({ n, c = "" }: { n: keyof typeof P | string; c?: string }) {
  return <svg className={`i ${c}`} viewBox="0 0 24 24" aria-hidden="true"><path d={P[n]} /></svg>;
}
export const PlayIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>;

export function Wave({ n = 14 }: { n?: number }) {
  return <span className="wave">{Array.from({ length: n }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 137) % 900 / 1000}s` }} />)}</span>;
}

export function Top({ title = "", back, right }: { title?: string; back?: string | (() => void); right?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="top">
      {back ? <button className="ib" aria-label="戻る" onClick={() => (typeof back === "function" ? back() : router.push(back))}><Icon n="left" /></button> : <span style={{ width: 44 }} />}
      <h2>{title}</h2>
      {right ?? <span style={{ width: 44 }} />}
    </div>
  );
}

const TABS = [["/", "ホーム", "home"], ["/library", "練習", "book"], ["/history", "履歴", "clock"], ["/settings", "設定", "gear"]] as const;
export function TabBar() {
  const path = usePathname();
  const active = path === "/" ? "/" : TABS.find(([h]) => h !== "/" && path.startsWith(h))?.[0] ?? (path.startsWith("/memory") || path.startsWith("/packs") ? "/settings" : "");
  return (
    <nav className="tab" aria-label="メインナビ">
      {TABS.map(([h, l, i]) => <Link key={h} href={h} className={active === h ? "on" : ""} aria-current={active === h ? "page" : undefined} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, fontSize: 11, fontWeight: 600, minHeight: 48, justifyContent: "center", color: active === h ? "var(--pri)" : "var(--faint)" }}><Icon n={i} />{l}</Link>)}
    </nav>
  );
}

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true"><div className="grab" />{children}</div>
    </div>
  );
}

const CAT: Record<string, [string, string, string]> = { travel: ["旅行", "#2b45f5", "var(--pri2)"], daily: ["日常", "#11895a", "var(--ok2)"], business: ["ビジネス", "#5a3fd6", "light-dark(#eee9ff,#2a2342)"], academic: ["学術", "#b87400", "var(--mid2)"], custom: ["カスタム", "#c2185b", "light-dark(#fde7ef,#3a1a28)"] };
export const catLabel = (c: string) => CAT[c]?.[0] ?? c;
const MOT: Record<string, string> = { travel: "M5 18h14M6 18v-2a6 6 0 0 1 12 0v2M12 8V6M10 6h4", daily: "M4 5h16v10H9l-5 4zM8 9h8M8 12h5", business: "M4 8h16v11H4zM9 8V5h6v3M4 13h16", academic: "M4 5h7v14H4zM13 5h7v14h-7", custom: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" };
export function Thumb({ cat, title = "" }: { cat: string; title?: string }) {
  const c = CAT[cat] ?? CAT.custom;
  const motif = /空港|flight|airport/i.test(title) ? "M3 13l7-2 4-7h2l-2 7 5 1 2-2h1l-1 4 1 4h-1l-2-2-5 1 2 7h-2l-4-7-7-2z" : /レストラン|注文|食/.test(title) ? "M7 3v7a2 2 0 0 0 4 0V3M9 10v11M16 3c-2 2-2 6 0 8v10" : MOT[cat] ?? MOT.custom;
  return <span className="thumb" style={{ background: c[2], color: c[1] }}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={motif} /></svg></span>;
}

export function Switch({ on }: { on: boolean }) {
  return <span className={`sw ${on ? "on" : ""}`} role="switch" aria-checked={on} />;
}

export function Loading({ label = "読み込み中…" }: { label?: string }) {
  return <div className="center"><span className="spin" />{label}</div>;
}

export function ErrorBox({ msg, retry }: { msg: string; retry?: () => void }) {
  return <div className="banner err" role="alert" style={{ margin: 16 }}><Icon n="alert" c="s" /><div>{msg}{retry && <><br /><button className="link" onClick={retry}>再試行</button></>}</div></div>;
}
