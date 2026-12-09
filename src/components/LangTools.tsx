"use client";
import { useEffect, useMemo, useState } from "react";
import { api, speak } from "@/lib/client";
import { connectedSpeech, type PronNote } from "@/lib/pronunciation";
import { Icon, PlayIcon, Sheet } from "./ui";

/** 英文を単語ごとにタップできるようにする。発音の注意がある部分には点線の下線を付ける */
export function TapText({ text, onWord, marks = true, className }: { text: string; onWord: (word: string) => void; marks?: boolean; className?: string }) {
  const notes = useMemo(() => (marks ? connectedSpeech(text).filter((n) => n.kind !== "weak") : []), [text, marks]);
  const parts = useMemo(() => {
    const out: Array<{ t: string; word: boolean; mark: boolean }> = [];
    const re = /[A-Za-z][A-Za-z'’-]*/g;
    let last = 0, m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ t: text.slice(last, m.index), word: false, mark: false });
      const s = m.index, e = s + m[0].length;
      out.push({ t: m[0], word: true, mark: notes.some((n) => s >= n.start && e <= n.end) });
      last = e;
    }
    if (last < text.length) out.push({ t: text.slice(last), word: false, mark: false });
    return out;
  }, [text, notes]);
  return (
    <span className={className}>
      {parts.map((p, k) => p.word
        ? <span key={k} role="button" tabIndex={0} className={`tw${p.mark ? " pm" : ""}`} onClick={(e) => { e.stopPropagation(); onWord(p.t); }} onKeyDown={(e) => { if (e.key === "Enter") onWord(p.t); }}>{p.t}</span>
        : <span key={k}>{p.t}</span>)}
    </span>
  );
}

type Entry = { headword: string; senses: string[]; inflection?: string };

/** 単語タップの辞書シート：意味（サーバー内の英和辞書）・読み上げ・文脈での意味（AI）・この語に関係する発音の注意 */
export function WordSheet({ word, sentence, onClose, onShowPron }: { word: string; sentence: string; onClose: () => void; onShowPron?: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ctx, setCtx] = useState<{ meaning: string; note: string } | null>(null);
  const [ctxBusy, setCtxBusy] = useState(false);
  const notes = useMemo(() => connectedSpeech(sentence).filter((n) => n.span.toLowerCase().split(/[\s・‿]+/).includes(word.toLowerCase())), [sentence, word]);
  useEffect(() => {
    setEntries(null); setErr(null); setCtx(null);
    api<{ entries: Entry[] }>(`/dictionary?word=${encodeURIComponent(word)}`).then((r) => setEntries(r.entries)).catch((e) => setErr(e.message));
  }, [word]);
  async function explain() {
    setCtxBusy(true);
    try { setCtx(await api<{ meaning: string; note: string }>("/dictionary/explain", { json: { word, sentence } })); }
    catch (e) { setErr((e as Error).message); }
    finally { setCtxBusy(false); }
  }
  return (
    <Sheet onClose={onClose}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }} data-testid="word-sheet">
        <h3 className="en" style={{ margin: 0, flex: 1 }}>{word}</h3>
        <button className="play" aria-label={`${word} を再生`} onClick={() => speak(word)}><PlayIcon /></button>
        <button className="play" aria-label={`${word} をゆっくり再生`} onClick={() => speak(word, { rate: 0.7 })}><Icon n="slow" c="s" /></button>
      </div>
      {entries === null && !err && <div className="small muted" style={{ margin: "12px 0" }}><span className="spin" /> 辞書を引いています…</div>}
      {entries?.length === 0 && <p style={{ marginTop: 12 }}>辞書に見つかりませんでした。下の「文脈での意味」を試してください。</p>}
      {entries?.map((e) => (
        <div key={e.headword} style={{ marginTop: 12 }}>
          <div className="small b">{e.headword}{e.inflection && <span className="muted" style={{ fontWeight: 400 }}>　（{e.inflection}）</span>}</div>
          <ol className="senses">{e.senses.map((s, k) => <li key={k}>{s}</li>)}</ol>
        </div>
      ))}
      {ctx ? <div className="banner okb" style={{ marginTop: 10 }}><Icon n="bulb" c="s" /><div><b>この文での意味：{ctx.meaning}</b><br />{ctx.note}</div></div>
        : <button className="btn g sm" style={{ width: "100%", marginTop: 10 }} disabled={ctxBusy} onClick={explain}>{ctxBusy ? <span className="spin" /> : <Icon n="bulb" c="s" />}この文での意味をAIに聞く</button>}
      {notes.length > 0 && <div style={{ marginTop: 14 }}>
        <div className="small muted b" style={{ marginBottom: 4 }}>発音の注意</div>
        {notes.map((n, k) => <PronRow key={k} n={n} />)}
      </div>}
      {err && <div className="banner err" style={{ marginTop: 10 }}><Icon n="alert" c="s" /><div>{err}</div></div>}
      <div className="small muted" style={{ marginTop: 12 }}>辞書：EJDict（パブリックドメイン）</div>
      {onShowPron && <button className="link" style={{ display: "block", margin: "8px auto 0" }} onClick={onShowPron}>この文の発音ポイントをすべて見る</button>}
    </Sheet>
  );
}

function PronRow({ n }: { n: PronNote }) {
  return (
    <div className="pron" data-testid="pron-note">
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}><span className={`tag ${n.kind === "weak" ? "" : n.kind === "silent" ? "rec" : "pri"}`}>{n.label}</span><span className="en b">{n.span}</span><span className="muted">→</span><span className="b">{n.sounds}</span>
        <button className="play sm" aria-label={`${n.span} をゆっくり再生`} onClick={() => speak(n.span.replace(/・/g, " "), { rate: 0.75 })}><PlayIcon /></button></div>
      <div className="small muted" style={{ marginTop: 2 }}>{n.tip}</div>
    </div>
  );
}

/** 文全体の発音ポイント（つながる音・消える音・変わる音・弱く読む語） */
export function PronSheet({ sentence, onClose, accent }: { sentence: string; onClose: () => void; accent?: string }) {
  const notes = useMemo(() => connectedSpeech(sentence, { accent }), [sentence, accent]);
  return (
    <Sheet onClose={onClose}>
      <h3>発音のポイント</h3>
      <div className="card" style={{ marginBottom: 10 }}><div className="en b">{sentence}</div>
        <div className="row2" style={{ marginTop: 8 }}><button className="btn g sm" onClick={() => speak(sentence)}><Icon n="vol" c="s" />ふつう</button><button className="btn g sm" onClick={() => speak(sentence, { rate: 0.7 })}><Icon n="slow" c="s" />ゆっくり</button></div></div>
      {notes.length === 0 ? <p>この文には目立つ音の変化はありません。1語ずつはっきり読んで大丈夫です。</p> : notes.map((n, k) => <PronRow key={k} n={n} />)}
      <div className="small muted" style={{ marginTop: 10 }}>カタカナは目安です。ネイティブの会話でよく起きる変化をルールで示しています。</div>
    </Sheet>
  );
}
