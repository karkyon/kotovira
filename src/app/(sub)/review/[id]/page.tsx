"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, speak } from "@/lib/client";
import { ErrorBox, Icon, Loading, PlayIcon, Top } from "@/components/ui";

type Review = {
  outcome: "achieved" | "partial" | "not_achieved"; summary: string;
  conditions: Array<{ id: string; description: string; status: string; evidence: string }>;
  natural: Array<{ you: string; better: string; why: string }>;
  listening: Array<{ text: string; note: string }>;
  memoryCandidates: Array<{ type: string; content: string; example?: string; tags: string[]; requiresApproval: boolean }>;
  nextPractice: string[];
};
type Conv = { id: string; status: string; scenario: { id: string; title: string }; turns: Array<{ speaker: string }>; hintCount: number; repeatCount: number; startedAt: string; endedAt: string | null; feedback: Review | null; conditions: Array<{ id: string }> };
const ST: Record<string, [string, string]> = { achieved: ["達成", "ok"], partial: ["部分", "mid"], not_achieved: ["未達成", "rec"] };
const HEAD: Record<string, [string, string]> = { achieved: ["ゴール達成", "var(--ok)"], partial: ["あと少し", "var(--mid)"], not_achieved: ["もう一度挑戦", "var(--rec)"] };
const TYPE: Record<string, string> = { struggle: "苦手表現", mastered: "習得済み", preference: "好み", personal_fact: "本人の事実（承認が必要）" };

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = useState<Conv | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<boolean[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        let conv = await api<Conv>(`/conversations/${id}`);
        if (conv.status === "active") conv = await api<Conv>(`/conversations/${id}/finish`, { json: {} });
        setC(conv);
        setSel((conv.feedback?.memoryCandidates ?? []).map((m) => !m.requiresApproval));
      } catch (e) { setErr((e as Error).message); }
    })();
  }, [id]);

  async function save() {
    if (!c?.feedback) return;
    const items = c.feedback.memoryCandidates.map((m, i) => ({ ...m, approved: sel[i] })).filter((_, i) => sel[i]);
    try {
      if (items.length) await api("/memories", { json: { evidenceSessionId: c.id, items: items.map((m) => ({ type: m.type, content: m.content, example: m.example, tags: m.tags, approved: m.approved })) } });
      setSaved(true);
    } catch (e) { setErr((e as Error).message); }
  }

  if (err && !c) return <><Top back="/" /><ErrorBox msg={err} /></>;
  if (!c || !c.feedback) return <><Top title="会話レビュー" back="/" /><Loading label="レビューを作成中…" /></>;
  const f = c.feedback;
  const dur = c.endedAt ? Math.max(0, Math.round((+new Date(c.endedAt) - +new Date(c.startedAt)) / 1000)) : 0;
  const achieved = f.conditions.filter((x) => x.status !== "not_achieved").length;
  const d = new Date(c.startedAt);
  return (
    <>
      <Top title="会話レビュー" back="/history" right={<button className="ib" aria-label="閉じる" onClick={() => router.push("/")}><Icon n="x" /></button>} />
      <div className="body">
        <div className="verdict" style={{ background: HEAD[f.outcome][1] }}><span className="small b" style={{ opacity: 0.9 }}>{c.scenario.title}・{d.getHours()}:{String(d.getMinutes()).padStart(2, "0")}</span><h3 data-testid="outcome">{HEAD[f.outcome][0]}</h3><div className="stamp">GOAL<br />{achieved}/{f.conditions.length}</div>
          <div className="vstats"><div><b className="num">{Math.floor(dur / 60)}:{String(dur % 60).padStart(2, "0")}</b><span>会話時間</span></div><div><b className="num">{c.turns.filter((t) => t.speaker === "user").length}</b><span>あなたの発話</span></div><div><b className="num">{c.hintCount}</b><span>ヒント</span></div></div></div>
        <p style={{ fontSize: 14.5, margin: "12px 2px 0" }}>{f.summary}</p>
        <div className="sec"><h3>伝わったこと</h3></div>
        <div className="list">{f.conditions.map((x) => <div className="li" key={x.id}><span className="tx"><b>{x.description}</b><span className="en">{x.evidence ? `“${x.evidence}”` : x.status === "not_achieved" ? "まだ伝えられていません" : "会話の流れの中で完了"}</span></span><span className={`tag ${ST[x.status]?.[1] ?? ""}`}>{ST[x.status]?.[0] ?? x.status}</span></div>)}</div>
        <div className="sec"><h3>より自然な言い方</h3><span className="small muted">最大3つ</span></div>
        <div className="card" style={{ padding: "2px 16px" }}>{f.natural.length ? f.natural.map((n, i) => (
          <div className="pair" key={i}><div className="you">{n.you}</div><div className="bet"><span style={{ flex: 1 }}>{n.better}</span><button className="play" style={{ width: 36, height: 36 }} aria-label="再生" onClick={() => speak(n.better)}><PlayIcon /></button></div><div className="why">{n.why}</div></div>
        )) : <p className="small muted">大きな改善点はありませんでした。この調子です。</p>}</div>
        {f.listening.length > 0 && <>
          <div className="sec"><h3>聞き取り・発音</h3></div>
          {f.listening.map((l, i) => <div className="card" key={i} style={{ marginBottom: 8 }}><div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}><Icon n="vol" /><div><b className="en" style={{ fontSize: 15 }}>“{l.text}”</b><div className="small muted" style={{ marginTop: 2 }}>{l.note}</div></div></div><button className="btn g sm" style={{ marginTop: 12, width: "100%" }} onClick={() => speak(l.text, { rate: 0.7 })}><Icon n="slow" c="s" />ゆっくり聞き直す</button></div>)}
        </>}
        {f.memoryCandidates.length > 0 && <>
          <div className="sec"><h3>次回に持ち越す</h3><span className="small muted">学習記憶に保存</span></div>
          <div className="card" style={{ padding: "2px 16px" }}>{f.memoryCandidates.map((m, i) => (
            <button className="save" key={i} disabled={saved} onClick={() => setSel(sel.map((v, k) => (k === i ? !v : v)))} aria-pressed={sel[i]}><span className={`cb ${sel[i] ? "on" : ""}`}>{sel[i] && <Icon n="check" c="s" />}</span><span><b className="en" style={{ display: "block", fontSize: 15 }}>{m.content}</b><span className="small muted">{TYPE[m.type] ?? m.type}</span></span></button>
          ))}</div>
          <button className="btn g" style={{ marginTop: 10 }} disabled={saved} onClick={save}>{saved ? <><Icon n="check" c="s" />保存しました</> : "選んだ項目を保存"}</button>
        </>}
        <p className="small muted" style={{ margin: "10px 2px 0" }}>AIの評価は練習の目安です。資格試験の判定ではありません。</p>
        {err && <ErrorBox msg={err} />}
        <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
          <button className="btn p" onClick={() => router.push(`/scenes/${c.scenario.id}`)}><Icon n="replay" c="s" />別の展開でもう一度</button>
          <button className="btn g" onClick={() => router.push(`/history/${c.id}`)}>逐語録を見る</button>
        </div>
      </div>
    </>
  );
}
