"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, speak } from "@/lib/client";
import { ErrorBox, Icon, Loading, Sheet, Thumb, Top } from "@/components/ui";

type Conv = { id: string; status: string; packVersion: string; scenario: { id: string; title: string; category: string; aiRoleName: string }; turns: Array<{ seq: number; speaker: string; text: string; translation: string | null }>; summary: string | null; startedAt: string; endedAt: string | null; feedback: { natural: Array<{ you: string; better: string }> } | null };

export default function HistoryDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = useState<Conv | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  useEffect(() => { api<Conv>(`/conversations/${id}`).then(setC).catch((e) => setErr(e.message)); }, [id]);
  async function remove() { await api(`/conversations/${id}`, { method: "DELETE" }); router.push("/history"); }
  if (err) return <><Top back="/history" /><ErrorBox msg={err} /></>;
  if (!c) return <><Top back="/history" /><Loading /></>;
  const fixes = new Map((c.feedback?.natural ?? []).map((n) => [n.you, n.better]));
  const d = new Date(c.startedAt);
  const dur = c.endedAt ? Math.round((+new Date(c.endedAt) - +new Date(c.startedAt)) / 1000) : 0;
  return (
    <>
      <Top title="会話の記録" back="/history" right={<button className="ib" aria-label="この会話を削除" onClick={() => setDel(true)}><Icon n="trash" /></button>} />
      <div className="body">
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 4 }}><Thumb cat={c.scenario.category} title={c.scenario.title} /><div><b style={{ fontSize: 17 }}>{c.scenario.title}</b><div className="small muted">{d.getMonth() + 1}月{d.getDate()}日 {d.getHours()}:{String(d.getMinutes()).padStart(2, "0")}・{Math.floor(dur / 60)}分{dur % 60}秒・パック v{c.packVersion}</div></div></div>
        {c.summary && <div className="soft" style={{ marginTop: 14 }}><div className="small b muted">要約</div><div style={{ fontSize: 14.5, marginTop: 4 }}>{c.summary}</div></div>}
        <div className="sec"><h3>逐語録</h3><button className="link" onClick={() => speak(c.turns.filter((t) => t.speaker === "ai").map((t) => t.text).join(" ... "))}><Icon n="vol" c="s" />相手の発話を再生</button></div>
        <div className="trans" data-testid="transcript">{c.turns.map((t) => <div className={`r ${t.speaker === "user" ? "me" : "ai"}`} key={t.seq}><span className="w">{t.speaker === "ai" ? "AI" : "あなた"}</span><span className="en">{t.text}{fixes.get(t.text) && <span className="fixd">→ {fixes.get(t.text)}</span>}</span></div>)}</div>
        <div style={{ display: "grid", gap: 8, marginTop: 20 }}>
          <button className="btn p" onClick={() => router.push(`/scenes/${c.scenario.id}`)}><Icon n="replay" c="s" />この場面に再挑戦</button>
          {c.status === "finished" && <button className="btn g" onClick={() => router.push(`/review/${c.id}`)}>レビューを見る</button>}
        </div>
      </div>
      {del && <Sheet onClose={() => setDel(false)}><h3>この会話を削除しますか？</h3><p>逐語録・要約・レビューが削除されます。この会話から作られた学習記憶は残ります（学習記憶から個別に削除できます）。</p><div style={{ display: "grid", gap: 8 }}><button className="btn d" onClick={remove}>削除する</button><button className="btn g" onClick={() => setDel(false)}>キャンセル</button></div></Sheet>}
    </>
  );
}
