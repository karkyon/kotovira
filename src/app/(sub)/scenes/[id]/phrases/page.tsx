"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { api, ClientError, configureVoice, speak } from "@/lib/client";
import { PronSheet, TapText, WordSheet } from "@/components/LangTools";
import { ErrorBox, Icon, Loading, PlayIcon, Wave } from "@/components/ui";
import { transcribe, useRecorder } from "@/components/useRecorder";

type Phrase = { id: string; sourceText: string; targetText: string; alternatives: string[]; notes: string | null; audioText: string | null };
type Result = { score: number; verdict: string; missing: string[]; matched: string; tokens: Array<{ w: string; missing: boolean }>; comment?: string };
type Vari = { text: string; nuance: string; note: string };
const norm = (x: string) => x.toLowerCase().replace(/[^a-z' ]/g, "").replace(/\s+/g, " ").trim();
const STOP = new Set("i you he she it we they a an the to of for and or but in on at by with from is are am was were be do does did have has had can could would will please my your me this that".split(" "));

function PhrasePractice() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const [phrases, setPhrases] = useState<Phrase[] | null>(null);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<"ja-en" | "en-ja">(sp.get("dir") === "en-ja" ? "en-ja" : "ja-en");
  const [st, setSt] = useState<"ask" | "text" | "stt" | "confirm" | "result" | "done">("ask");
  const [said, setSaid] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [self, setSelf] = useState("");
  const [pick, setPick] = useState(-1);
  const [hint, setHint] = useState(false);
  const [okCount, setOkCount] = useState(0);
  const t0 = useRef(Date.now());
  const rec = useRecorder();
  const [level, setLevel] = useState("beginner");
  const [word, setWord] = useState<{ w: string; s: string } | null>(null);
  const [pron, setPron] = useState<string | null>(null);
  const [vars, setVars] = useState<Record<string, Vari[]>>({});
  const [avoid, setAvoid] = useState<string | null>(null);
  const [ask, setAsk] = useState<Vari | null>(null);
  const [jaSaid, setJaSaid] = useState("");
  const [jaSt, setJaSt] = useState<"ask" | "rec" | "stt" | "edit" | "result">("ask");
  const [jaRes, setJaRes] = useState<Result | null>(null);
  const [heard, setHeard] = useState(false);

  useEffect(() => { api<{ scenario: { title: string; phrases: Phrase[] } }>(`/scenarios/${id}`).then((r) => { setPhrases(r.scenario.phrases); setTitle(r.scenario.title); }).catch((e) => setErr(e.message)); }, [id]);
  useEffect(() => { api<{ preferences: { level: string; accent: string } }>("/me").then((m) => { configureVoice(m.preferences); setLevel(m.preferences.level === "elementary" ? "beginner" : m.preferences.level); }).catch(() => undefined); }, []);
  const p0 = phrases?.[i];
  // 言い回しの多様化：フレーズごとの別表現を取得（1回作れば保存され、2回目以降は費用ゼロ）
  const loadVars = async (ph: Phrase) => {
    if (vars[ph.id]) return vars[ph.id];
    const r = await api<{ variations: Vari[] }>(`/phrases/${ph.id}/variations`).catch(() => ({ variations: [] as Vari[] }));
    setVars((v) => ({ ...v, [ph.id]: r.variations }));
    return r.variations;
  };
  // 上級：毎回ちがう言い回しを指定して出題
  useEffect(() => {
    if (!p0 || level !== "advanced" || dir !== "ja-en") { setAsk(null); return; }
    let live = true;
    loadVars(p0).then((v) => { if (live) setAsk(v.length ? v[Math.floor(Math.random() * v.length)] : null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p0?.id, level, dir]);
  const p = phrases?.[i];
  const options = useMemo(() => {
    if (!phrases || !p) return [];
    const others = phrases.filter((x) => x.id !== p.id).map((x) => x.sourceText).slice(0, 2);
    const all = [p.sourceText, ...others];
    const seed = p.id.charCodeAt(0) + i;
    return all.map((t, k) => ({ t, k: (k * 7 + seed) % 11 })).sort((a, b) => a.k - b.k).map((x) => x.t);
  }, [phrases, p, i]);

  const reset = () => { setSt("ask"); setSaid(""); setRes(null); setSelf(""); setPick(-1); setHint(false); setAttemptId(null); setJaSaid(""); setJaSt("ask"); setJaRes(null); setHeard(false); t0.current = Date.now(); };
  const next0 = () => { setAvoid(null); };
  const next = () => { if (!phrases) return; next0(); if (i + 1 >= phrases.length) setSt("done"); else { setI(i + 1); reset(); } };

  async function submit(text: string, recognized?: string) {
    if (!p) return;
    try {
      const r = await api<{ attemptId: string; result: Result }>(`/phrases/${p.id}/attempts`, { json: { direction: "ja-en", response: text, recognizedText: recognized, hintUsed: hint, latencyMs: Date.now() - t0.current } });
      setRes(r.result); setAttemptId(r.attemptId); setSt("result");
      loadVars(p);
      if (r.result.score >= 90) setOkCount((c) => c + 1);
    } catch (e) { setErr((e as Error).message); setSt("ask"); }
  }
  async function stopRec() {
    const r = await rec.stop();
    if (!r || !p) { setSt("ask"); return; }
    setSt("stt");
    try {
      const t = await transcribe(r.blob, r.durationSec, p.targetText.replace(/\bthe name\b /, ""));
      setSaid(t.text); setSt("confirm");
    } catch (e) {
      setErr(e instanceof ClientError && e.code === "COST_LIMIT_REACHED" ? "AI利用上限のため音声認識は使えません。文字で答えてください。" : (e as Error).message);
      setSt("text");
    }
  }
  async function choose(k: number) {
    if (!p || pick >= 0) return;
    setPick(k);
    const correct = options[k] === p.sourceText;
    if (correct) setOkCount((c) => c + 1);
    await api(`/phrases/${p.id}/attempts`, { json: { direction: "en-ja", choiceCorrect: correct, latencyMs: Date.now() - t0.current } }).catch(() => undefined);
  }
  async function rate(v: string) {
    setSelf(v);
    if (p && attemptId) await api(`/phrases/${p.id}/attempts`, { json: { direction: "ja-en", selfRating: v } }).catch(() => undefined);
  }

  async function stopJaRec() {
    const r = await rec.stop();
    if (!r || !p) { setJaSt("ask"); return; }
    setJaSt("stt");
    try { const t = await transcribe(r.blob, r.durationSec, p.sourceText, "ja-JP"); setJaSaid(t.text); setJaSt("edit"); }
    catch (e) { setErr((e as Error).message); setJaSt("edit"); }
  }
  async function submitJa() {
    if (!p || !jaSaid.trim()) return;
    try {
      const r = await api<{ result: Result }>(`/phrases/${p.id}/attempts`, { json: { direction: "en-ja", response: jaSaid.trim(), hintUsed: hint, latencyMs: Date.now() - t0.current } });
      setJaRes(r.result); setJaSt("result");
      if (r.result.verdict !== "retry") setOkCount((c) => c + 1);
    } catch (e) { setErr((e as Error).message); }
  }

  const head = (
    <div className="top">
      <button className="ib" aria-label="閉じる" onClick={() => router.push(`/scenes/${id}`)}><Icon n="x" /></button>
      <div className="prog">{(phrases ?? []).map((_, k) => <i key={k} className={k < i || st === "done" ? "d" : k === i ? "c" : ""} />)}</div>
      <span className="num small muted" style={{ width: 44, textAlign: "right" }}>{phrases ? `${Math.min(i + 1, phrases.length)}/${phrases.length}` : ""}</span>
    </div>
  );
  if (err && !phrases) return <>{head}<ErrorBox msg={err} /></>;
  if (!phrases || !p) return <>{head}<Loading /></>;

  if (st === "done") return (
    <>{head}<div className="body">
      <div className="verdict" style={{ marginTop: 12 }}><span className="small b">{title}</span><h3>フレーズ練習<br />おつかれさまでした</h3><div className="vstats"><div><b className="num">{okCount}</b><span>言えた</span></div><div><b className="num">{phrases.length}</b><span>フレーズ</span></div><div><b className="num">{dir === "ja-en" ? "日→英" : "英→日"}</b><span>方向</span></div></div></div>
      <p className="muted" style={{ fontSize: 15 }}>覚えたフレーズを、すぐ会話で使ってみましょう。</p>
    </div><div className="dock"><div className="row2"><button className="btn g" onClick={() => { setI(0); setOkCount(0); reset(); }}>もう一周</button><button className="btn p" onClick={() => router.push(`/scenes/${id}`)}>会話へ進む</button></div></div></>
  );

  const dirSeg = (
    <div className="seg" role="group" aria-label="出題方向">
      <button className={dir === "ja-en" ? "on" : ""} onClick={() => { setDir("ja-en"); reset(); }}>日本語 → 英語</button>
      <button className={dir === "en-ja" ? "on" : ""} onClick={() => { setDir("en-ja"); reset(); }}>英語 → 日本語</button>
    </div>
  );

  const sheets = <>{word && <WordSheet word={word.w} sentence={word.s} onClose={() => setWord(null)} onShowPron={() => { setPron(word.s); setWord(null); }} />}{pron && <PronSheet sentence={pron} onClose={() => setPron(null)} />}</>;
  const english = p.audioText ?? p.targetText;

  // 中級・上級の英→日：選択肢ではなく、聞いた英語の意味を日本語で言う（または入力する）
  if (dir === "en-ja" && level !== "beginner") return (
    <>{head}<div className="body">{dirSeg}
      <div className="qcard"><span className="small muted b">聞いて、日本語で意味を言ってください</span>
        <button className="play" style={{ width: 72, height: 72, margin: "14px auto 6px" }} onClick={() => { setHeard(true); if (!speak(english)) setHint(true); }} aria-label="音声を再生"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z" /></svg></button>
        {level === "intermediate" && <button className="btn g sm" style={{ margin: "4px auto 0" }} onClick={() => { setHeard(true); speak(english, { rate: 0.75 }); }}><Icon n="slow" c="s" />ゆっくり</button>}
        <div className="small muted">{level === "advanced" ? "上級：字幕とゆっくり再生は答えたあと" : "字幕は答えたあとに表示"}</div>
        {(jaSt === "result" || hint) && <div className="q en" style={{ marginTop: 10 }}><TapText text={p.targetText} onWord={(w) => setWord({ w, s: p.targetText })} /></div>}
      </div>
      {jaSt === "result" && jaRes ? <>
        <div className="card" style={{ marginTop: 12 }}><div className="small muted">あなたの訳</div><div className="b">{jaSaid}</div><div className="small muted" style={{ marginTop: 8 }}>訳の例</div><div className="b">{p.sourceText}</div></div>
        <div className={`banner ${jaRes.verdict === "retry" ? "warn" : "okb"}`} style={{ marginTop: 12 }} data-testid="ja-result"><Icon n={jaRes.verdict === "retry" ? "alert" : "check"} c="s" /><div><b>{jaRes.verdict === "perfect" ? "意味がとれています。" : jaRes.verdict === "understood" ? "だいたい合っています。" : "もう一度聞いてみましょう。"}</b> {jaRes.comment}</div></div>
        <div className="row2" style={{ marginTop: 10 }}><button className="btn g sm" onClick={() => speak(english, { rate: 0.75 })}><Icon n="slow" c="s" />ゆっくり聞く</button><button className="btn g sm" onClick={() => setPron(p.targetText)}><Icon n="vol" c="s" />発音のポイント</button></div>
      </> : <>
        {jaSt === "stt" && <div className="center" style={{ marginTop: 20 }}><span className="spin" />文字起こし中…</div>}
        {rec.state === "recording" && <div style={{ display: "grid", placeItems: "center", marginTop: 24, color: "var(--rec)" }}><Wave n={22} /><div className="recbar" style={{ marginTop: 10 }}><span className="dot" />録音中（日本語で） <span className="num">0:{String(rec.sec).padStart(2, "0")}</span></div></div>}
        {(jaSt === "edit" || jaSt === "ask") && rec.state !== "recording" && <div className="confirm" style={{ marginTop: 12 }}><div className="small muted b" style={{ marginBottom: 6 }}>日本語で意味を入力（音声でもOK）</div><textarea aria-label="日本語で意味" rows={2} value={jaSaid} onChange={(e) => setJaSaid(e.target.value)} placeholder="例：予約しています" /></div>}
        {level === "intermediate" && jaSt === "ask" && !hint && <button className="btn g sm" style={{ width: "100%", marginTop: 10 }} onClick={() => setHint(true)}><Icon n="bulb" c="s" />字幕を見る（ヒント）</button>}
      </>}
      {err && <ErrorBox msg={err} />}
      {sheets}
    </div><div className="dock">{jaSt === "result"
      ? <div className="row2"><button className="btn g" onClick={reset}><Icon n="replay" c="s" />もう一度</button><button className="btn p" onClick={next}>次へ</button></div>
      : rec.state === "recording"
        ? <div className="micwrap"><button className="side" onClick={() => { rec.cancel(); setJaSt("ask"); }}><span className="c"><Icon n="x" c="s" /></span>やめる</button><button className="mic rec" aria-label="録音を終了" onClick={stopJaRec}><Icon n="stop" /></button><span className="side" /></div>
        : <div className="row2"><button className="btn g" disabled={!heard && !hint} aria-label="日本語で話す" onClick={async () => { if (await rec.start()) setJaSt("rec"); }}><Icon n="mic" c="s" />話す</button><button className="btn p" disabled={!jaSaid.trim()} onClick={submitJa}>答え合わせ</button></div>}
    </div></>
  );

  if (dir === "en-ja") return (
    <>{head}<div className="body">{dirSeg}
      <div className="qcard"><span className="small muted b">聞いて、意味を選んでください</span>
        <button className="play" style={{ width: 72, height: 72, margin: "14px auto 6px" }} onClick={() => { if (!speak(p.audioText ?? p.targetText)) setHint(true); }} aria-label="音声を再生"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z" /></svg></button>
        <div className="small muted">{hint ? "音声を再生できないため字幕を表示しています" : "字幕は答えたあとに表示"}</div>
        {(pick >= 0 || hint) && <div className="q en" style={{ marginTop: 10 }}>{p.targetText}</div>}
      </div>
      <div className="choice">{options.map((o, k) => <button key={k} onClick={() => choose(k)} className={pick >= 0 ? (o === p.sourceText ? "ok" : k === pick ? "ng" : "") : ""}>{o}</button>)}</div>
      {pick >= 0 && <div className={`banner ${options[pick] === p.sourceText ? "okb" : "warn"}`} style={{ marginTop: 12 }}><Icon n={options[pick] === p.sourceText ? "check" : "alert"} c="s" /><div>{options[pick] === p.sourceText ? "正解です。" : "惜しい。"}{p.notes}</div></div>}
    </div><div className="dock"><button className="btn p" disabled={pick < 0} onClick={next}>次へ</button></div></>
  );

  let main: React.ReactNode, dock: React.ReactNode;
  if (st === "result" && res) {
    main = <>
      <div className="qcard" style={{ textAlign: "left", padding: 16 }}><span className="small muted b">{p.sourceText}</span>
        <div className="small muted" style={{ marginTop: 12 }}>あなたの答え</div><div className="diff">{said}</div>
        <div className="small muted" style={{ marginTop: 12 }}>お手本</div>
        <div className="diff" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><span style={{ flex: 1 }}>{res.tokens.map((t, k) => t.missing ? <ins key={k}>{t.w} </ins> : <span key={k}>{t.w} </span>)}</span><button className="play" aria-label="お手本を再生" onClick={() => speak(p.audioText ?? p.targetText)}><PlayIcon /></button></div>
        {res.matched !== p.targetText && <div className="small muted" style={{ marginTop: 6 }}>（言い換え表現「{res.matched}」と比較しました）</div>}
      </div>
      <div className={`banner ${res.verdict === "retry" ? "warn" : "okb"}`} style={{ marginTop: 12 }}><Icon n={res.verdict === "retry" ? "alert" : "check"} c="s" /><div><b>{res.verdict === "perfect" ? "お手本どおり言えました。" : res.verdict === "understood" ? "伝わります。" : "もう一度挑戦しましょう。"}</b> {res.missing.length ? <>抜けた語：<span className="en">{res.missing.join(" ")}</span>。</> : null}{p.notes}</div></div>
      <div className="card" style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div><div className="small muted">お手本との一致</div><div className="num b" style={{ fontSize: 22 }}>{res.score}%</div><div className="small muted">発音の点数ではありません</div></div>
        <div><div className="small muted">発音評価</div><div className="b" style={{ fontSize: 15, marginTop: 4 }}>次段階で追加</div><div className="small muted">音素ごとの評価（P1）</div></div>
      </div>
      <div className="small muted b" style={{ margin: "16px 2px 8px" }}>自分ではどうでしたか？（復習の間隔に使います）</div>
      <div className="self">{["言えた", "もう少し", "言えなかった"].map((t) => <button key={t} className={self === t ? "on" : ""} onClick={() => rate(t)}>{t}</button>)}</div>
      {avoid && norm(res.matched) === norm(avoid) && <div className="banner warn" style={{ marginTop: 10 }}><Icon n="alert" c="s" /><div>さっきと同じ言い方でした。下の「ほかの言い方」から1つ選んで言ってみましょう。</div></div>}
      <div className="row2" style={{ marginTop: 10 }}><button className="btn g sm" onClick={() => setPron(res.matched)}><Icon n="vol" c="s" />発音のポイント</button><button className="btn g sm" onClick={() => { const a = res.matched; reset(); setAvoid(a); }}><Icon n="replay" c="s" />別の言い方で</button></div>
      <div className="card" style={{ marginTop: 12 }} data-testid="variations"><div className="small muted b" style={{ marginBottom: 4 }}>ほかの言い方</div>
        {[...p.alternatives.map((t) => ({ text: t, nuance: "言い換え", note: "" })), ...(vars[p.id] ?? [])].filter((v) => norm(v.text) !== norm(res.matched)).map((v, k) => (
          <div className="vari" key={k}><div className="tx"><span className="tag">{v.nuance}</span> <span className="en b"><TapText text={v.text} onWord={(w) => setWord({ w, s: v.text })} marks={false} /></span>{v.note && <div className="small muted">{v.note}</div>}</div><button className="play sm" aria-label={`${v.text} を再生`} onClick={() => speak(v.text)}><PlayIcon /></button></div>))}
        {!vars[p.id] && <div className="small muted"><span className="spin" /> 言い回しを準備中…</div>}
      </div>
    </>;
    dock = <div className="row2"><button className="btn g" onClick={reset}><Icon n="replay" c="s" />もう一度</button><button className="btn p" onClick={next}>次へ</button></div>;
  } else {
    main = <>
      <div className="qcard"><span className="small muted b">{avoid ? "さっきとは別の言い方で言ってみましょう" : "英語で言ってみましょう"}</span><div className="q">{p.sourceText}</div>
        {ask && <div className="small" style={{ marginTop: 4 }}><span className="tag pri">{ask.nuance}</span> の言い方で</div>}
        {avoid && <div className="small muted" style={{ marginTop: 4 }}>さっきの言い方：<span className="en">{avoid}</span></div>}
        {hint && <div className="small muted">ヒント：<span className="en">{level === "beginner" ? `${(ask?.text ?? p.targetText).split(" ").slice(0, 3).join(" ")} …` : (ask?.text ?? p.targetText).toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).slice(0, 3).join(" / ")}</span></div>}</div>
      {st === "ask" && <div className="row2" style={{ marginTop: 12 }}>{level !== "advanced" ? <button className="btn g sm" style={{ width: "100%" }} onClick={() => setHint(true)}><Icon n="bulb" c="s" />ヒント</button> : <span />}<button className="btn g sm" style={{ width: "100%" }} onClick={() => setSt("text")}><Icon n="kb" c="s" />文字で答える</button></div>}
      {rec.state === "recording" && <div style={{ display: "grid", placeItems: "center", marginTop: 28, color: "var(--rec)" }}><Wave n={22} /><div className="recbar" style={{ marginTop: 10 }}><span className="dot" />録音中 <span className="num">0:{String(rec.sec).padStart(2, "0")}</span> / 0:30</div></div>}
      {st === "stt" && <div className="center" style={{ marginTop: 20 }}><span className="spin" />文字起こし中…</div>}
      {(st === "text" || st === "confirm") && <div className="confirm" style={{ marginTop: 12 }}>
        <div className="small muted b" style={{ marginBottom: 6 }}>{st === "confirm" ? "認識結果（タップして修正できます）" : "英語で入力"}</div>
        <textarea aria-label="英語で回答" rows={2} value={said} onChange={(e) => setSaid(e.target.value)} placeholder="I have a reservation ..." autoFocus={st === "text"} />
      </div>}
      {(rec.state === "denied" || rec.state === "unsupported") && st !== "text" && <div className="banner warn" style={{ marginTop: 12 }}><Icon n="mic" c="s" /><div>マイクが使えません。文字で答えて練習を続けられます。</div></div>}
    </>;
    if (st === "text" || st === "confirm") dock = <div className="row2"><button className="btn g" onClick={() => { setSt("ask"); setSaid(""); }}>{st === "confirm" ? "録り直す" : "戻る"}</button><button className="btn p" disabled={!said.trim()} onClick={() => submit(said.trim(), st === "confirm" ? said : undefined)}>答え合わせ</button></div>;
    else if (rec.state === "recording") dock = <><div className="micwrap"><button className="side" onClick={() => { rec.cancel(); setSt("ask"); }}><span className="c"><Icon n="x" c="s" /></span>やめる</button><button className="mic rec" aria-label="録音を終了" onClick={stopRec}><Icon n="stop" /></button><span className="side" /></div><div className="miclabel" style={{ color: "var(--rec)" }}>もう一度タップで終了</div></>;
    else dock = <><div className="micwrap"><button className="side" onClick={() => setSt("text")}><span className="c"><Icon n="kb" c="s" /></span>文字入力</button><button className="mic" aria-label="録音を開始" disabled={st === "stt"} onClick={async () => { if (!(await rec.start())) setSt("text"); }}><Icon n="mic" /></button><button className="side" onClick={() => speak(p.audioText ?? p.targetText)}><span className="c"><Icon n="vol" c="s" /></span>お手本</button></div><div className="miclabel">タップして話す（最大30秒）</div></>;
  }
  return <>{head}<div className="body">{dirSeg}{err && <ErrorBox msg={err} />}{main}{sheets}</div><div className="dock">{dock}</div></>;
}

export default function Page() { return <Suspense fallback={<Loading />}><PhrasePractice /></Suspense>; }
