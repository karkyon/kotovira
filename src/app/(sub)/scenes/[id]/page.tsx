"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ClientError, speak } from "@/lib/client";
import { ErrorBox, Icon, Loading, PlayIcon, Sheet, Top, catLabel } from "@/components/ui";

type Detail = {
  scenario: { id: string; sceneKey: string; title: string; category: string; level: string; estimatedMinutes: number; goal: string; aiRole: { name: string; description: string; languageStyle: string; accent?: string }; successConditions: Array<{ id: string; description: string }>; pack: { title: string; version: string }; phrases: Array<{ id: string; sourceText: string; targetText: string; audioText: string | null }> };
  memories: Array<{ id: string; type: string; content: string }>;
};
const LV: Record<string, string> = { beginner: "初級", elementary: "初中級", intermediate: "中級", advanced: "上級" };
const STYLE: Record<string, string> = { casual: "くだけた", neutral: "ふつう", polite: "丁寧", formal: "改まった" };
const ACC: Record<string, string> = { "en-US": "アメリカ英語", "en-GB": "イギリス英語", "en-AU": "オーストラリア英語" };

function Hero({ hotel }: { hotel: boolean }) {
  if (!hotel) return null;
  return (
    <div className="hero"><svg viewBox="0 0 390 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs><linearGradient id="hw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3550ff" /><stop offset="1" stopColor="#2238d6" /></linearGradient></defs>
      <rect width="390" height="200" fill="url(#hw)" />
      <g fill="#fff" opacity=".08">{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={20 + i * 64} y="20" width="44" height="64" rx="4" />)}</g>
      <rect x="236" y="30" width="110" height="26" rx="6" fill="#fff" opacity=".16" /><text x="291" y="48" textAnchor="middle" fontFamily="Inter" fontWeight="700" fontSize="12" fill="#fff" opacity=".85">RECEPTION</text>
      <circle cx="278" cy="98" r="20" fill="#ffd9b8" /><path d="M258 92c2-16 38-18 40 0-6-6-30-6-40 0z" fill="#1c1f2b" />
      <path d="M244 150c0-22 15-34 34-34s34 12 34 34z" fill="#14161c" /><path d="M270 118l8 14 8-14z" fill="#fff" />
      <rect x="0" y="140" width="390" height="60" fill="#121a5e" /><rect x="0" y="134" width="390" height="12" fill="#ffffff" opacity=".22" />
      <g transform="translate(118 118)"><path d="M0 20a18 18 0 0 1 36 0z" fill="#ffd84a" /><rect x="-4" y="19" width="44" height="5" rx="2.5" fill="#e0b52c" /><circle cx="18" cy="0" r="3" fill="#ffd84a" /></g>
      <g transform="translate(60 124) rotate(-8)"><rect width="38" height="22" rx="4" fill="#fff" /><text x="19" y="15" textAnchor="middle" fontFamily="Inter" fontWeight="800" fontSize="10" fill="#2238d6">1204</text></g>
    </svg></div>
  );
}

export default function ScenePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState("voice");
  const [dur, setDur] = useState(5);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(false);

  useEffect(() => { api<Detail>(`/scenarios/${id}`).then((x) => { setD(x); setDur(x.scenario.estimatedMinutes >= 10 ? 10 : x.scenario.estimatedMinutes <= 3 ? 3 : 5); }).catch((e) => setErr(e.message)); }, [id]);

  async function start() {
    setBusy(true);
    try {
      const c = await api<{ id: string }>("/conversations", { json: { scenarioId: id, mode, durationMin: dur } });
      router.push(`/talk/${c.id}${mode === "quiet" ? "?text=1" : ""}`);
    } catch (e) {
      setBusy(false);
      if (e instanceof ClientError && e.code === "COST_LIMIT_REACHED") setLimit(true); else setErr((e as Error).message);
    }
  }

  if (err && !d) return <><Top back="/library" /><ErrorBox msg={err} /></>;
  if (!d) return <><Top back="/library" /><Loading /></>;
  const s = d.scenario;
  const struggle = d.memories.find((m) => m.type === "struggle");
  return (
    <>
      <Top back="/library" right={<button className="ib" aria-label="フレーズのお手本をまとめて再生" onClick={() => speak(s.phrases.map((p) => p.audioText ?? p.targetText).join(" ... "))}><Icon n="vol" /></button>} />
      <div className="body">
        <Hero hotel={/hotel/.test(s.sceneKey)} />
        <div style={{ display: "flex", gap: 6, marginTop: 14, flexWrap: "wrap" }}><span className="tag pri">{catLabel(s.category)}</span><span className="tag">{LV[s.level]}</span><span className="tag">約{s.estimatedMinutes}分</span><span className="tag">{s.pack.title} v{s.pack.version}</span></div>
        <h1 className="lt" style={{ fontSize: 25, marginTop: 8 }}>{s.title}</h1>
        <p style={{ margin: "8px 0 0", fontSize: 15 }}>{s.goal}</p>
        <div className="soft" style={{ marginTop: 14, display: "flex", gap: 12, alignItems: "center" }}><span className="ava" style={{ background: "#14161c", color: "#fff" }}>AI</span><div><b style={{ fontSize: 15 }}>相手：{s.aiRole.name}</b><div className="small muted">{s.aiRole.description} {STYLE[s.aiRole.languageStyle] ?? ""}・{ACC[s.aiRole.accent ?? "en-US"] ?? s.aiRole.accent}。毎回、質問の順番と言い方が変わります</div></div></div>
        <div className="sec"><h3>この会話のゴール</h3></div>
        <div className="slots">{s.successConditions.map((c) => <div className="slot" key={c.id}><i />{c.description}</div>)}</div>
        {struggle && <div className="banner info" style={{ marginTop: 14 }}><Icon n="brain" c="s" /><div>前回うまく言えなかった <b className="en">{struggle.content}</b> を、今回の会話で使えるようにします。</div></div>}
        <div className="sec"><h3>定番フレーズ</h3><button className="link" onClick={() => router.push(`/scenes/${id}/phrases`)}>練習する</button></div>
        <div className="card" style={{ padding: "2px 14px" }}>{s.phrases.map((p) => (
          <div className="ph" key={p.id}><button className="play" aria-label="お手本を再生" onClick={() => speak(p.audioText ?? p.targetText)}><PlayIcon /></button><div className="tx"><div className="en">{p.targetText}</div><div className="ja">{p.sourceText}</div></div></div>
        ))}</div>
        <div className="sec"><h3>話し方</h3></div>
        <div className="modes">{([["voice", "mic", "声を出せる", "押して話す・音声と字幕"], ["quiet", "kb", "声を出しにくい", "文字入力で会話・聞き取りはタップ選択"], ["review", "vol", "静かな復習", "短い音声とフレーズの反復"]] as const).map(([k, i, t, dsc]) => (
          <button key={k} className={`mode ${mode === k ? "on" : ""}`} aria-pressed={mode === k} onClick={() => setMode(k)}><Icon n={i} /><span className="tx"><b>{t}</b><span>{dsc}</span></span><span className="radio" /></button>
        ))}</div>
        <div className="sec"><h3>時間</h3></div>
        <div className="seg" role="group" aria-label="時間">{[3, 5, 10].map((m) => <button key={m} className={dur === m ? "on" : ""} onClick={() => setDur(m)}>{m}分</button>)}</div>
        <p className="small muted" style={{ margin: "10px 2px 0" }}>最大20ターン。会話中の訂正は控えめにし、終了後にまとめて振り返ります。</p>
        {err && <ErrorBox msg={err} />}
      </div>
      <div className="dock"><div className="row2">
        <button className="btn g" onClick={() => router.push(`/scenes/${id}/phrases${mode === "quiet" ? "?dir=en-ja" : ""}`)}><Icon n="book" c="s" />フレーズ練習</button>
        <button className="btn p" disabled={busy} onClick={() => (mode === "review" ? router.push(`/scenes/${id}/phrases?dir=en-ja`) : start())}>{busy ? <span className="spin" /> : <Icon n="mic" c="s" />}会話を始める</button>
      </div></div>
      {limit && <Sheet onClose={() => setLimit(false)}><h3>今日のAI利用上限に達しました</h3><p>追加の料金がかかる会話AIは呼び出しません。フレーズ練習とお手本再生は使えます。</p><div style={{ display: "grid", gap: 8 }}><button className="btn p" onClick={() => router.push(`/scenes/${id}/phrases`)}>テキストでフレーズ練習</button><button className="btn g" onClick={() => setLimit(false)}>閉じる</button></div></Sheet>}
    </>
  );
}
