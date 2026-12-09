"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { ErrorBox, Icon, Loading, Sheet, Switch, Top } from "@/components/ui";

type M = { id: string; memoryType: string; content: string; example: string | null; importance: number; useCount: number; createdAt: string; lastUsedAt: string | null };
const MT: Record<string, [string, string]> = { struggle: ["苦手表現", "mid"], mastered: ["習得済み", "ok"], preference: ["好み", "pri"], personal_fact: ["本人の事実", ""] };
const IMP = ["", "低", "中", "高"];

export default function Memory() {
  const [list, setList] = useState<M[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [filter, setFilter] = useState("all");
  const [edit, setEdit] = useState<M | null>(null);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api<{ enabled: boolean; memories: M[] }>("/memories").then((r) => { setList(r.memories); setEnabled(r.enabled); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function toggle() { const v = !enabled; setEnabled(v); await api("/me/preferences", { method: "PATCH", json: { memoryEnabled: v } }); }
  async function del(id: string) { await api(`/memories/${id}`, { method: "DELETE" }); load(); }
  async function save() { if (!edit) return; await api(`/memories/${edit.id}`, { method: "PATCH", json: { content: edit.content, importance: edit.importance } }); setEdit(null); load(); }
  async function delAll() { await api("/memories", { method: "DELETE" }); setAll(false); load(); }
  const shown = (list ?? []).filter((m) => filter === "all" || m.memoryType === filter);
  return (
    <>
      <Top title="学習記憶" back="/settings" />
      <div className="body">
        <p className="muted" style={{ fontSize: 14.5, margin: "0 0 14px" }}>会話のたびに全履歴を送らず、ここにある記憶から関連する<b>最大3件</b>だけをAIに渡します。</p>
        <div className="list"><button className="li" onClick={toggle}><span className="tx"><b>記憶を会話に使う</b><span>{enabled ? "オン：苦手表現を次の会話で再登場させます" : "オフ：過去の記録を会話に使いません"}</span></span><Switch on={enabled} /></button></div>
        {!enabled && <div className="banner warn" style={{ marginTop: 10 }}><Icon n="alert" c="s" /><div>記憶は削除されずに残っています。オンに戻すとまた使われます。</div></div>}
        {err && <ErrorBox msg={err} />}
        {!list ? <Loading /> : <>
          <div className="chips" style={{ marginTop: 14 }}><button className={`chip ${filter === "all" ? "on" : ""}`} onClick={() => setFilter("all")}>すべて {list.length}</button>{Object.entries(MT).map(([k, v]) => <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{v[0]} {list.filter((m) => m.memoryType === k).length}</button>)}</div>
          <div style={{ marginTop: 10, opacity: enabled ? 1 : 0.5 }}>
            {shown.length === 0 && <p className="small muted">まだ記憶はありません。会話レビューの「次回に持ち越す」から保存できます。</p>}
            {shown.map((m) => <div className="card" key={m.id} style={{ marginBottom: 8, padding: 14 }} data-testid="memory">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><span className={`tag ${MT[m.memoryType]?.[1] ?? ""}`}>{MT[m.memoryType]?.[0] ?? m.memoryType}</span><span className="small muted">重要度 {IMP[m.importance] ?? m.importance}</span></div>
              <div className="en" style={{ fontSize: 15.5, fontWeight: 600, margin: "8px 0 4px" }}>{m.content}</div>
              <div className="small muted">{m.example ? <>元の発話：<span className="en">{m.example}</span>・</> : null}{m.useCount ? `会話で${m.useCount}回使用` : "未使用"}</div>
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}><button className="btn g sm" onClick={() => setEdit(m)}><Icon n="edit" c="s" />編集</button><button className="btn d sm" onClick={() => del(m.id)}><Icon n="trash" c="s" />削除</button></div>
            </div>)}
          </div>
          <p className="small muted">「本人の事実」は、あなたが承認したものだけ保存されます。推測で保存することはありません。</p>
          {list.length > 0 && <button className="btn d" style={{ marginTop: 8 }} onClick={() => setAll(true)}>記憶をすべて削除</button>}
        </>}
      </div>
      {edit && <Sheet onClose={() => setEdit(null)}><h3>記憶を編集</h3><label className="field"><span>内容</span><textarea className="inp" rows={3} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} /></label><div className="field"><span className="small muted b">重要度</span><div className="seg">{[1, 2, 3].map((v) => <button key={v} className={edit.importance === v ? "on" : ""} onClick={() => setEdit({ ...edit, importance: v })}>{IMP[v]}</button>)}</div></div><div style={{ display: "grid", gap: 8 }}><button className="btn p" onClick={save} disabled={!edit.content.trim()}>保存</button><button className="btn g" onClick={() => setEdit(null)}>キャンセル</button></div></Sheet>}
      {all && <Sheet onClose={() => setAll(false)}><h3>記憶をすべて削除しますか？</h3><p>苦手表現・好み・本人の事実がすべて消えます。会話履歴は残ります。</p><div style={{ display: "grid", gap: 8 }}><button className="btn d" onClick={delAll}>すべて削除</button><button className="btn g" onClick={() => setAll(false)}>キャンセル</button></div></Sheet>}
    </>
  );
}
