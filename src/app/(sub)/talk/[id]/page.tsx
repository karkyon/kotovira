"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api, baseRate, ClientError, configureVoice, speak, stopSpeak, uid } from "@/lib/client";
import { PronSheet, TapText, WordSheet } from "@/components/LangTools";
import { ErrorBox, Icon, Loading, Sheet, Wave } from "@/components/ui";
import { transcribe, useRecorder } from "@/components/useRecorder";

type Conv = {
  id: string; status: string; mode: string;
  scenario: { id: string; title: string; level: string; aiRoleName: string };
  conditions: Array<{ id: string; description: string; required: boolean; achieved: boolean }>;
  turns: Array<{ seq: number; speaker: "ai" | "user"; text: string; translation: string | null; confidence: number | null }>;
  hints: string[]; suggestion: string | null; shouldEnd: boolean; remainingSec: number; hintCount: number;
};
type St = "idle" | "ai" | "rec" | "stt" | "confirm" | "sending" | "text" | "error";
const LV: Record<string, string> = { beginner: "初級", elementary: "初級", intermediate: "中級", advanced: "上級" };
const STOP = new Set("i you he she it we they a an the to of for and or but in on at by with from is are am was were be been do does did have has had can could would will shall should may might must please my your me us our this that there here what how so just".split(" "));
/** 上級のヒント：例文そのものではなく、中身の単語だけ */
const keywords = (s: string) => [...new Set(s.toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))].slice(0, 4);

function Talk() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const [c, setC] = useState<Conv | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [st, setSt] = useState<St>(sp.get("text") === "1" ? "text" : "idle");
  const [textMode, setTextMode] = useState(sp.get("text") === "1");
  const [draft, setDraft] = useState("");
  const [lowConf, setLowConf] = useState(false);
  const [conf, setConf] = useState<number | undefined>();
  const [hint, setHint] = useState(false);
  const [tr, setTr] = useState(true);
  const [slow, setSlow] = useState(false);
  const [voice, setVoice] = useState(true);
  const [sheet, setSheet] = useState<null | "end" | "mic">(null);
  const [level, setLevel] = useState("beginner");
  const [word, setWord] = useState<{ w: string; s: string } | null>(null);
  const [pron, setPron] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [remain, setRemain] = useState(0);
  const [netErr, setNetErr] = useState<string | null>(null);
  const pending = useRef<{ text: string; kind: "answer" | "repeat"; key: string; confidence?: number; inputSeconds?: number } | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const rec = useRecorder();
  const recDur = useRef(0);

  const lastAi = c?.turns.filter((t) => t.speaker === "ai").at(-1);
  const say = useCallback((text: string, rate?: number) => {
    if (!voice) return;
    setSt((s) => (s === "text" ? s : "ai"));
    const ok = speak(text, { rate: rate ?? (slow ? 0.75 : baseRate()), onEnd: () => setSt((s) => (s === "ai" ? (textMode ? "text" : "idle") : s)) });
    if (!ok) setSt((s) => (s === "ai" ? (textMode ? "text" : "idle") : s));
  }, [voice, slow, textMode]);

  useEffect(() => {
    Promise.all([api<Conv>(`/conversations/${id}`), api<{ preferences: { voiceEnabled: boolean; showTranslation: boolean; slowSpeech: boolean; level: string; accent: string } }>("/me")])
      .then(([conv, me]) => {
        if (conv.status !== "active") { router.replace(`/review/${id}`); return; }
        configureVoice(me.preferences);
        const lv = me.preferences.level === "elementary" ? "beginner" : me.preferences.level;
        setLevel(lv);
        // 和訳：初級は常に表示、中級・上級はタップで表示
        setC(conv); setRemain(conv.remainingSec); setTr(me.preferences.showTranslation && lv === "beginner"); setSlow(me.preferences.slowSpeech); setVoice(me.preferences.voiceEnabled);
      }).catch((e) => setErr(e.message));
    return () => stopSpeak();
  }, [id, router]);
  useEffect(() => { const t = setInterval(() => setRemain((r) => Math.max(0, r - 1)), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { logRef.current?.scrollTo({ top: 1e6 }); }, [c?.turns.length, st, hint]);

  async function send(p: NonNullable<typeof pending.current>) {
    pending.current = p;
    setSt("sending"); setHint(false); setNetErr(null);
    try {
      const next = await api<Conv>(`/conversations/${id}/turns`, { json: { text: p.text, kind: p.kind, idempotencyKey: p.key, confidence: p.confidence, inputSeconds: p.inputSeconds } });
      pending.current = null; setDraft(""); setC(next);
      const ai = next.turns.filter((t) => t.speaker === "ai").at(-1);
      setSt(textMode ? "text" : "idle");
      if (ai) say(ai.text, p.kind === "repeat" ? 0.75 : undefined);
    } catch (e) {
      const ce = e as ClientError;
      if (ce.code === "COST_LIMIT_REACHED") { setNetErr(ce.message); setSt("error"); return; }
      if (ce.code === "CONFLICT") { setErr(ce.message); setSt(textMode ? "text" : "idle"); return; }
      setNetErr(ce.message); setSt("error");
    }
  }

  async function startRec() {
    stopSpeak();
    if (!(await rec.start())) { setTextMode(true); setSt("text"); setSheet(null); return; }
    setSt("rec");
  }
  async function stopRec() {
    const r = await rec.stop();
    if (!r) { setSt("idle"); return; }
    recDur.current = r.durationSec;
    setSt("stt");
    try {
      const t = await transcribe(r.blob, r.durationSec, c?.suggestion ?? undefined);
      setDraft(t.text); setConf(t.confidence); setLowConf(t.lowConfidence); setSt("confirm");
    } catch (e) {
      const ce = e as ClientError;
      setNetErr(ce.code === "COST_LIMIT_REACHED" ? ce.message : "文字起こしに失敗しました。文字入力で続けられます。");
      setSt("error");
    }
  }
  async function useHintNow() {
    if (hint) { setHint(false); return; }
    setHint(true);
    api(`/conversations/${id}/hint`, { method: "POST", json: {} }).catch(() => undefined);
  }
  async function finish(discard = false) {
    stopSpeak();
    setSheet(null);
    try {
      await api(`/conversations/${id}/finish`, { json: { discard } });
      router.push(discard ? "/" : `/review/${id}`);
    } catch (e) { setErr((e as Error).message); }
  }

  if (err && !c) return <ErrorBox msg={err} />;
  if (!c) return <Loading />;
  const mm = Math.floor(remain / 60), ss = String(remain % 60).padStart(2, "0");
  const current = c.conditions.find((x) => !x.achieved);
  const busy = st === "rec" || st === "stt" || st === "sending";
  const done = c.shouldEnd;

  const quick = (
    <div className="quick">
      <button disabled={busy} onClick={() => lastAi && say(lastAi.text)}><Icon n="replay" />もう一度</button>
      <button disabled={busy} className={slow ? "on" : ""} onClick={() => { setSlow(!slow); if (!slow && lastAi) say(lastAi.text, 0.75); }}><Icon n="slow" />ゆっくり</button>
      <button disabled={busy} onClick={() => send({ text: "", kind: "repeat", key: uid() })}><Icon n="ask" />聞き返す</button>
      <button disabled={busy} className={hint ? "on" : ""} onClick={useHintNow}><Icon n="bulb" />ヒント</button>
    </div>
  );

  let ctl: React.ReactNode;
  if (done) ctl = <div className="row2"><button className="btn g" onClick={() => router.push(`/scenes/${c.scenario.id}`)}>もう一度会話</button><button className="btn p" onClick={() => finish()}>レビューへ</button></div>;
  else if (st === "error") ctl = <><div className="banner err" role="alert" style={{ marginBottom: 10 }}><Icon n="wifioff" c="s" /><div><b>送信できませんでした</b><br />{netErr}</div></div><div className="row2"><button className="btn g" onClick={() => { setTextMode(true); setSt("text"); setDraft(pending.current?.text ?? draft); }}><Icon n="kb" c="s" />文字で続ける</button><button className="btn p" onClick={() => (pending.current ? send(pending.current) : setSt(textMode ? "text" : "idle"))}><Icon n="replay" c="s" />再送信</button></div></>;
  else if (st === "confirm") ctl = <><div className="confirm"><div className="small muted b" style={{ marginBottom: 6, display: "flex", justifyContent: "space-between" }}><span>この内容で送りますか？</span>{lowConf && <span style={{ color: "var(--mid)" }}>確かさ：低</span>}</div><textarea aria-label="認識結果を修正" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} /><div className="small muted" style={{ marginTop: 6 }}>タップして修正できます。</div></div><div className="row2"><button className="btn g" onClick={startRec}><Icon n="mic" c="s" />録り直す</button><button className="btn p" disabled={!draft.trim()} onClick={() => send({ text: draft.trim(), kind: "answer", key: uid(), confidence: conf, inputSeconds: recDur.current })}>送信</button></div></>;
  else if (st === "stt") ctl = <>{quick}<div style={{ display: "flex", alignItems: "center", gap: 12, justifyContent: "center", minHeight: 84 }}><span className="spin" /><b>文字起こし中…</b></div></>;
  else if (st === "text" || (textMode && st !== "rec")) ctl = <>
    {(rec.state === "denied" || rec.state === "unsupported") && <div className="banner warn" style={{ marginBottom: 10, fontSize: 13 }}><Icon n="mic" c="s" /><div>マイクが使えません。文字入力で続けられます。<br /><button className="link" style={{ minHeight: "auto" }} onClick={() => setSheet("mic")}>マイクを許可する方法</button></div></div>}
    {quick}
    <form className="textin" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) send({ text: draft.trim(), kind: "answer", key: uid() }); }}>
      <textarea aria-label="英語で返答" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="英語で返事を入力" disabled={st === "sending"} />
      <button className="send" aria-label="送信" disabled={st === "sending" || !draft.trim()}>{st === "sending" ? <span className="spin" /> : <Icon n="send" />}</button>
    </form>
    <button className="link" style={{ display: "block", margin: "6px auto 0" }} onClick={() => { setTextMode(false); setSt("idle"); }}>音声で話す</button>
  </>;
  else {
    const recording = st === "rec";
    ctl = <>{quick}<div className="micwrap">
      <button className="side" onClick={() => { setTextMode(true); setSt("text"); }}><span className="c"><Icon n="kb" c="s" /></span>文字入力</button>
      <button className={`mic ${recording ? "rec" : ""}`} disabled={st === "sending"} aria-label={recording ? "録音を終了" : "録音を開始"} onClick={recording ? stopRec : startRec}><Icon n={recording ? "stop" : "mic"} /></button>
      <button className="side" onClick={() => setTr(!tr)} aria-pressed={tr}><span className="c"><Icon n="tr" c="s" /></span>訳 {tr ? "ON" : "OFF"}</button>
    </div>
    <div className="miclabel" style={recording ? { color: "var(--rec)" } : undefined}>{recording ? <span className="recbar"><span className="dot" />録音中 <span className="num">0:{String(rec.sec).padStart(2, "0")}</span> / 0:30　タップで終了</span> : st === "sending" ? "送信中…" : st === "ai" ? "相手が話しています（タップで割り込めます）" : "タップして話す"}</div></>;
  }

  return (
    <>
      <div className="tk-top">
        <div className="tk-row"><button className="end" onClick={() => setSheet("end")}>終了</button><div className="t"><b>{c.scenario.title}</b><span>相手：{c.scenario.aiRoleName}・{LV[c.scenario.level]}</span></div><span className="timer" aria-label="残り時間"><Icon n="clock" c="s" />残り {mm}:{ss}</span></div>
        <div className="slotbar" aria-label="会話のゴール">{c.conditions.map((x) => <span key={x.id} className={`sl ${x.achieved ? "ok" : current?.id === x.id && !done ? "now" : ""}`} data-testid={`slot-${x.id}`} data-achieved={x.achieved}>{x.description}</span>)}</div>
      </div>
      <div className="log" ref={logRef} aria-live="polite">
        {c.turns.map((t, k) => t.speaker === "ai" ? (
          <div className="msg ai" key={t.seq}><div className="who">{c.scenario.aiRoleName}</div><div className="bub"><div className="en"><TapText text={t.text} onWord={(w) => setWord({ w, s: t.text })} /></div>{t.translation && (tr || revealed.has(t.seq) ? <div className="ja">{t.translation}</div> : <button className="reveal" onClick={() => setRevealed(new Set(revealed).add(t.seq))}>訳を見る</button>)}
            {k === c.turns.length - 1 && !done && <div className="acts"><button onClick={() => say(t.text)}><Icon n="replay" c="s" />もう一度</button><button onClick={() => say(t.text, 0.7)}><Icon n="slow" c="s" />ゆっくり</button><button onClick={() => setPron(t.text)}><Icon n="vol" c="s" />発音</button></div>}</div></div>
        ) : (
          <div className="msg me" key={t.seq}><div className="bub"><div className="en">{t.text}</div></div>{t.confidence != null && <div className="meta">認識の確かさ：{t.confidence >= 0.8 ? "高" : t.confidence >= 0.6 ? "中" : "低"}</div>}</div>
        ))}
        {st === "sending" && <div className="msg ai"><div className="who">{c.scenario.aiRoleName}</div><div className="bub"><div className="typing"><i /><i /><i /></div></div></div>}
        {st === "ai" && <div className="msg ai"><div className="who">{c.scenario.aiRoleName}・再生中</div><div className="bub" style={{ display: "flex", alignItems: "center", gap: 10, color: "var(--pri)" }}><Wave /><button className="btn sm g" style={{ minHeight: 34 }} onClick={() => { stopSpeak(); setSt(textMode ? "text" : "idle"); }}><Icon n="pause" c="s" />停止</button></div></div>}
        {done && <div className="donecard"><b style={{ fontSize: 17 }}>会話が完了しました</b><div className="small" style={{ margin: "4px 0 12px" }}>ゴール {c.conditions.filter((x) => x.achieved).length}/{c.conditions.length} 達成</div><button className="btn p" onClick={() => finish()}>レビューを見る</button></div>}
        {!done && remain === 0 && <div className="banner warn"><Icon n="clock" c="s" /><div>時間になりました。<button className="link" onClick={() => finish()}>終了してレビューを見る</button></div></div>}
        {err && <div className="banner err"><Icon n="alert" c="s" /><div>{err}</div></div>}
      </div>
      {hint && !done && <div className="hint" data-testid="hint"><b>ヒント</b>（使ったことは記録されます）
        {level !== "advanced" && c.hints.length > 0 && <div style={{ marginTop: 6 }}>{c.hints.join(" / ")}</div>}
        {level === "beginner" && c.suggestion && <div className="en" style={{ marginTop: 4 }}>例：<TapText text={c.suggestion} onWord={(w) => setWord({ w, s: c.suggestion! })} /></div>}
        {level === "advanced" && c.suggestion && <div className="en" style={{ marginTop: 6 }}>キーワード：{keywords(c.suggestion).join(" / ")}</div>}
        {level === "advanced" && !c.suggestion && c.hints.length > 0 && <div style={{ marginTop: 6 }}>{c.hints[0]}</div>}</div>}
      <div className="ctl">{ctl}</div>
      {sheet === "end" && <Sheet onClose={() => setSheet(null)}><h3>会話を終了しますか？</h3><p>ここまでの内容でレビューを作ります。ゴール {c.conditions.filter((x) => x.achieved).length}/{c.conditions.length} 達成済みです。</p><div style={{ display: "grid", gap: 8 }}><button className="btn p" onClick={() => finish()}>終了してレビューを見る</button><button className="btn g" onClick={() => setSheet(null)}>会話を続ける</button><button className="btn d" onClick={() => finish(true)}>記録せずに終了</button></div></Sheet>}
      {word && <WordSheet word={word.w} sentence={word.s} onClose={() => setWord(null)} onShowPron={() => { setPron(word.s); setWord(null); }} />}
      {pron && <PronSheet sentence={pron} onClose={() => setPron(null)} />}
      {sheet === "mic" && <Sheet onClose={() => setSheet(null)}><h3>マイクを許可する方法</h3><p>iPhoneの「設定」→「Safari」→「マイク」で「確認」または「許可」を選び、このページを再読み込みしてください。ホーム画面から開いている場合も同じ設定が使われます。</p><button className="btn p" onClick={() => setSheet(null)}>わかりました</button></Sheet>}
    </>
  );
}

export default function Page() { return <Suspense fallback={<Loading />}><Talk /></Suspense>; }
