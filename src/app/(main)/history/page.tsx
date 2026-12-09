"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, OUTCOME } from "@/lib/client";
import { ErrorBox, Loading, Thumb } from "@/components/ui";

type C = { id: string; title: string; category: string; status: string; outcome: string | null; summary: string | null; startedAt: string; endedAt: string | null; turns: number; hintCount: number };

export default function History() {
  const [list, setList] = useState<C[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ conversations: C[] }>("/conversations").then((r) => setList(r.conversations)).catch((e) => setErr(e.message)); }, []);
  const groups = new Map<string, C[]>();
  for (const c of list ?? []) {
    const d = new Date(c.startedAt);
    const key = `${d.getMonth() + 1}月${d.getDate()}日（${"日月火水木金土"[d.getDay()]}）`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return (
    <div className="body">
      <h1 className="lt" style={{ marginTop: 8 }}>会話履歴</h1>
      {err && <ErrorBox msg={err} />}
      {!list ? <Loading /> : list.length === 0 ? <div className="soft" style={{ marginTop: 16, textAlign: "center" }}><b>まだ会話の記録はありません</b><p className="small muted">場面を選んでAIと会話すると、ここに逐語録と要約が残ります。</p><Link className="btn p sm" style={{ display: "inline-flex" }} href="/library">場面を選ぶ</Link></div> : [...groups].map(([day, items]) => (
        <div key={day}><div className="day">{day}</div>{items.map((c) => {
          const dur = c.endedAt ? Math.round((+new Date(c.endedAt) - +new Date(c.startedAt)) / 1000) : 0;
          const o = c.status === "active" ? ["途中", "pri"] : OUTCOME[c.outcome ?? ""] ?? ["-", ""];
          return <Link key={c.id} className="hcard" href={c.status === "active" ? `/talk/${c.id}` : `/history/${c.id}`}><Thumb cat={c.category} title={c.title} /><span className="tx"><b>{c.title}</b><p>{c.summary ?? "会話の途中です。タップで再開できます。"}</p><span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}><span className={`tag ${o[1]}`}>{o[0]}</span><span className="small muted num">{dur ? `${Math.floor(dur / 60)}分${dur % 60}秒・` : ""}{Math.floor(c.turns / 2)}ターン・ヒント{c.hintCount}回</span></span></span></Link>;
        })}</div>
      ))}
      <p className="small muted" style={{ textAlign: "center", marginTop: 16 }}>保存期間は設定で変更できます</p>
    </div>
  );
}
