"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, OUTCOME, relDate } from "@/lib/client";
import { ErrorBox, Icon, Loading, Thumb, catLabel } from "@/components/ui";

type S = { id: string; title: string; category: string; level: string; estimatedMinutes: number; pack: string; last: { startedAt: string; outcome: string | null } | null };
const LV: Record<string, string> = { beginner: "初級", elementary: "初中級", intermediate: "中級", advanced: "上級" };
const CATS = [["all", "すべて"], ["travel", "旅行"], ["daily", "日常"], ["business", "ビジネス"], ["academic", "学術"], ["custom", "カスタム"]];

export default function Library() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [level, setLevel] = useState("all");
  const [maxMin, setMaxMin] = useState(0);
  const [list, setList] = useState<S[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ category: cat, level, ...(q ? { q } : {}), ...(maxMin ? { maxMinutes: String(maxMin) } : {}) });
      api<{ scenarios: S[] }>(`/scenarios?${p}`).then((r) => setList(r.scenarios)).catch((e) => setErr(e.message));
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, cat, level, maxMin]);

  const recent = (list ?? []).filter((s) => s.last).sort((a, b) => +new Date(b.last!.startedAt) - +new Date(a.last!.startedAt)).slice(0, 5);
  const lastLabel = (s: S) => (s.last ? `${relDate(s.last.startedAt)}・${OUTCOME[s.last.outcome ?? ""]?.[0] ?? "途中"}` : "未実施");
  return (
    <div className="body">
      <h1 className="lt" style={{ marginTop: 8 }}>練習する場面</h1>
      <label style={{ position: "relative", display: "block", margin: "14px 0 12px" }}>
        <span style={{ position: "absolute", left: 14, top: 14, color: "var(--faint)" }}><Icon n="search" c="s" /></span>
        <input className="inp" style={{ paddingLeft: 42, background: "var(--bg2)", borderColor: "transparent" }} placeholder="場面やフレーズで検索" value={q} onChange={(e) => setQ(e.target.value)} aria-label="場面を検索" />
      </label>
      <div className="chips">{CATS.map(([k, l]) => <button key={k} className={`chip ${cat === k ? "on" : ""}`} onClick={() => setCat(k)} aria-pressed={cat === k}>{l}</button>)}</div>
      <div className="chips" style={{ marginTop: 8 }}>
        <label className="chip" style={{ borderStyle: "dashed" }}><Icon n="filter" c="s" /><select aria-label="難易度" value={level} onChange={(e) => setLevel(e.target.value)} style={{ border: 0, background: "none", fontWeight: 600 }}><option value="all">難易度：すべて</option>{Object.entries(LV).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="chip" style={{ borderStyle: "dashed" }}><select aria-label="所要時間" value={maxMin} onChange={(e) => setMaxMin(Number(e.target.value))} style={{ border: 0, background: "none", fontWeight: 600 }}><option value={0}>所要：すべて</option><option value={3}>3分以内</option><option value={5}>5分以内</option><option value={10}>10分以内</option></select></label>
        <span className="chip" style={{ borderStyle: "dashed" }}>学習言語：英語</span>
      </div>
      {err && <ErrorBox msg={err} />}
      {!list ? <Loading /> : <>
        {cat === "all" && !q && recent.length > 0 && <>
          <div className="sec"><h3>最近の練習</h3></div>
          <div className="chips">{recent.map((s) => <Link key={s.id} href={`/scenes/${s.id}`} className="card" style={{ flex: "none", width: 200, padding: 12 }}><Thumb cat={s.category} title={s.title} /><b style={{ display: "block", fontSize: 14.5, marginTop: 8, lineHeight: 1.35 }}>{s.title}</b><span className="small muted">{lastLabel(s)}</span></Link>)}</div>
        </>}
        <div className="sec"><h3>{list.length ? `${list.length}件の場面` : "見つかりませんでした"}</h3></div>
        {list.length ? <div className="list">{list.map((s) => (
          <Link key={s.id} className="li" href={`/scenes/${s.id}`}><Thumb cat={s.category} title={s.title} /><span className="tx"><b>{s.title}</b><span>{catLabel(s.category)}・{LV[s.level]}・{s.estimatedMinutes}分　{lastLabel(s)}</span></span><Icon n="right" c="s" /></Link>
        ))}</div> : (
          <div className="soft" style={{ textAlign: "center", padding: "28px 16px" }}><b>{q ? `「${q}」の場面はまだありません` : "この条件の場面はありません"}</b><p className="small muted" style={{ margin: "6px 0 14px" }}>シーンパック（JSON）を取り込むと、自分で場面を追加できます。</p><Link className="btn p sm" href="/packs" style={{ margin: "0 auto", display: "inline-flex" }}><Icon n="upload" c="s" />シーンパックを追加</Link></div>
        )}
        <Link className="btn o" style={{ marginTop: 14 }} href="/packs"><Icon n="pack" c="s" />シーンパックを管理</Link>
      </>}
    </div>
  );
}
