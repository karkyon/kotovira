"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { ErrorBox, Icon, Loading, Sheet, Thumb, catLabel } from "@/components/ui";

type Home = {
  user: { displayName: string }; dailyMinutes: number;
  continue: { scenarioId: string; title: string; outcome: string | null; conversationId: string | null } | null;
  fixes: Array<{ id: string; content: string; example: string | null }>;
  week: { days: string[]; achieved: number; finished: number; phrasesOk: number };
  usage: { todayJpy: number; dailyLimitJpy: number; monthJpy: number; monthlyLimitJpy: number; limited: boolean };
  suggestions: Array<{ id: string; title: string; category: string; level: string; estimatedMinutes: number }>;
};
const LV: Record<string, string> = { beginner: "初級", elementary: "初中級", intermediate: "中級", advanced: "上級" };

export default function HomePage() {
  const router = useRouter();
  const [d, setD] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mins, setMins] = useState(5);
  const [limitSheet, setLimitSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);

  const load = () => api<Home>("/home").then((x) => { setD(x); setMins(x.dailyMinutes === 3 || x.dailyMinutes === 10 ? x.dailyMinutes : 5); }).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    const on = () => setOffline(!navigator.onLine);
    on(); addEventListener("online", on); addEventListener("offline", on);
    return () => { removeEventListener("online", on); removeEventListener("offline", on); };
  }, []);

  async function startTalk(scenarioId: string) {
    if (d?.usage.limited) { setLimitSheet(true); return; }
    setBusy(true);
    try {
      const c = await api<{ id: string }>("/conversations", { json: { scenarioId, mode: "voice", durationMin: mins === 3 ? 3 : mins } });
      router.push(`/talk/${c.id}`);
    } catch (e) {
      setBusy(false);
      if (e instanceof ClientError && e.code === "COST_LIMIT_REACHED") setLimitSheet(true); else setErr((e as Error).message);
    }
  }

  if (err && !d) return <div className="body"><ErrorBox msg={err} retry={() => { setErr(null); load(); }} /></div>;
  if (!d) return <div className="body"><Loading /></div>;
  const today = new Date(Date.now() + 9 * 3600_000);
  const monday = new Date(today); monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => { const x = new Date(monday); x.setUTCDate(monday.getUTCDate() + i); return x.toISOString().slice(0, 10); });
  const todayKey = today.toISOString().slice(0, 10);
  const target = d.continue?.scenarioId ?? d.suggestions[0]?.id;
  const pct = Math.min(100, (d.usage.todayJpy / Math.max(1, d.usage.dailyLimitJpy)) * 100);

  return (
    <>
      {offline && <div className="offline"><Icon n="wifioff" c="s" />オフラインです。通信が戻るとAI会話を再開できます</div>}
      <div className="body">
        <div className="hello"><div><p className="muted small" style={{ margin: "8px 0 0" }}>{today.getUTCMonth() + 1}月{today.getUTCDate()}日（{"日月火水木金土"[today.getUTCDay()]}）</p><h1 className="lt">今日の練習</h1></div><span className="ava">{(d.user.displayName || "U").slice(0, 2).toUpperCase()}</span></div>
        {d.continue ? (
          <div className="cont">
            <svg className="scene" viewBox="0 0 170 120" aria-hidden="true"><rect x="10" y="78" width="160" height="42" rx="6" fill="#fff" opacity=".16" /><rect x="10" y="74" width="160" height="10" rx="3" fill="#fff" opacity=".3" /><circle cx="62" cy="64" r="11" fill="#ffd84a" /><circle cx="118" cy="34" r="13" fill="#fff" opacity=".9" /><path d="M98 74c0-14 9-24 20-24s20 10 20 24z" fill="#fff" opacity=".9" /></svg>
            <span className="tag" style={{ background: "rgba(255,255,255,.2)", color: "#fff" }}>続きから</span>
            <h4>{d.continue.title}</h4>
            <p>{d.continue.outcome === "achieved" ? "前回は達成。別の展開で練習しましょう。" : d.continue.outcome === "partial" ? "前回は部分達成。言えなかった表現を会話の中で使います。" : "前回の続きから練習します。"}</p>
            {d.continue.conversationId
              ? <Link className="btn" href={`/talk/${d.continue.conversationId}`}><Icon n="mic" c="s" />会話を再開</Link>
              : <button className="btn" disabled={busy} onClick={() => startTalk(d.continue!.scenarioId)}><Icon n="mic" c="s" />会話を始める　{mins}分</button>}
          </div>
        ) : (
          <div className="cont"><span className="tag" style={{ background: "rgba(255,255,255,.2)", color: "#fff" }}>はじめての練習</span><h4>場面を選んで会話してみましょう</h4><p>まずはホテルのチェックインがおすすめです。</p><Link className="btn" href="/library">場面を選ぶ</Link></div>
        )}
        <div className="sec"><h3>今日はどれくらい？</h3></div>
        <div className="mins">{([[3, "フレーズだけ\nサッと復習"], [5, "フレーズ＋\n短い会話"], [10, "会話を\nじっくり"]] as const).map(([m, t]) => (
          <button key={m} className={mins === m ? "on" : ""} aria-pressed={mins === m} onClick={() => setMins(m)}><b>{m}<small>分</small></b><span style={{ whiteSpace: "pre-line" }}>{t}</span></button>
        ))}</div>
        <button className="btn p" style={{ marginTop: 10 }} disabled={busy || !target} onClick={() => (mins === 3 ? router.push(`/scenes/${target}/phrases`) : startTalk(target!))}>{mins}分のおすすめを始める</button>
        <div className="sec"><h3>前回の改善点</h3><Link className="link" href="/memory">学習記憶</Link></div>
        <div className="card" style={{ padding: "4px 16px 14px" }}>
          {d.fixes.length ? d.fixes.map((f, i) => <div className="fix" key={f.id}><span className="n">{i + 1}</span><div>{f.example && <div className="small muted en">{f.example}</div>}<div className="en">{f.content}</div></div></div>)
            : <p className="small muted" style={{ margin: "10px 0 0" }}>会話のレビューで保存した苦手表現がここに出ます。</p>}
        </div>
        <div className="sec"><h3>今週の記録</h3>{d.week.finished > 0 && <span className="small muted">会話 {d.week.finished}回</span>}</div>
        <div className="card">
          <div className="stamps">{week.map((k, i) => <div key={k} className={`${d.week.days.includes(k) ? "d" : ""}${k === todayKey ? " t" : ""}`}>{"月火水木金土日"[i]}</div>)}</div>
          <div className="row2" style={{ marginTop: 14 }}>
            <div><div className="small muted">会話の達成</div><div className="num b" style={{ fontSize: 22 }}>{d.week.achieved}<span className="small muted"> / {d.week.finished}回</span></div></div>
            <div><div className="small muted">言えたフレーズ</div><div className="num b" style={{ fontSize: 22 }}>{d.week.phrasesOk}<span className="small muted"> 個</span></div></div>
          </div>
        </div>
        <div className="sec"><h3>今日のAI利用</h3><Link className="link" href="/settings">上限を変更</Link></div>
        <div className="card" data-testid="usage">
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}><span>日次上限 ¥{d.usage.dailyLimitJpy} のうち</span><b className="num">¥{d.usage.todayJpy}</b></div>
          <div className="meter" style={{ marginTop: 8 }}><i style={{ width: `${pct}%`, background: d.usage.limited ? "var(--rec)" : undefined }} /></div>
          <div className="small muted" style={{ marginTop: 8 }}>{d.usage.limited ? "上限に達しました。テキスト練習とお手本再生は引き続き使えます。" : "上限に達すると有料のAIは呼び出しません。"}</div>
        </div>
        <div className="sec"><h3>おすすめの場面</h3><Link className="link" href="/library">すべて</Link></div>
        <div className="list">{d.suggestions.map((s) => (
          <Link key={s.id} className="li" href={`/scenes/${s.id}`}><Thumb cat={s.category} title={s.title} /><span className="tx"><b>{s.title}</b><span>{catLabel(s.category)}・{LV[s.level]}・{s.estimatedMinutes}分</span></span><Icon n="right" c="s" /></Link>
        ))}</div>
      </div>
      {limitSheet && (
        <Sheet onClose={() => setLimitSheet(false)}>
          <h3>今日のAI利用上限に達しました</h3>
          <p>追加の料金がかかる会話AIは呼び出しません。次の方法で練習を続けられます。</p>
          <div style={{ display: "grid", gap: 8 }}>
            <button className="btn p" onClick={() => router.push(`/scenes/${target}/phrases`)}><Icon n="kb" c="s" />テキストでフレーズ練習</button>
            <button className="btn g" onClick={() => router.push(`/scenes/${target}`)}><Icon n="vol" c="s" />お手本音声を聞く</button>
            <button className="btn o" onClick={() => setLimitSheet(false)}>明日 0:00 に再開</button>
          </div>
          <p className="small" style={{ marginTop: 12 }}>上限は設定から変更できます。</p>
        </Sheet>
      )}
    </>
  );
}
