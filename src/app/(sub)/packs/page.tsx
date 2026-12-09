"use client";
import { useEffect, useRef, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { ErrorBox, Icon, Loading, Switch, Top, catLabel } from "@/components/ui";

type Issue = { path: string; reason: string };
type Preview = { packId: string; version: string; title: string; language: string; supportLanguage: string; scenes: Array<{ title: string; category: string; level: string; estimatedMinutes: number; goal: string; phrases: Array<{ sourceText: string; targetText: string }> }>; diff: { previousVersion: string | null; addedPhrases: string[]; removedPhrases: string[]; changedPhrases: string[]; addedScenes: string[]; removedScenes: string[] } };
type Check = { ok: boolean; errors: Issue[]; warnings: Issue[]; checksum: string; preview: Preview | null };
type Pack = { id: string; title: string; version: string; status: string; scenes: number; phrases: number; packKey: string };
const LV: Record<string, string> = { beginner: "初級", elementary: "初中級", intermediate: "中級", advanced: "上級" };

export default function Packs() {
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [chk, setChk] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const load = () => api<{ packs: Pack[] }>("/scenario-packs").then((r) => setPacks(r.packs)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function pick(f: File) {
    setDone(null); setErr(null); setChk(null);
    if (f.size > 1_048_576) { setChk({ ok: false, errors: [{ path: "(file)", reason: "ファイルが1MBを超えています" }], warnings: [], checksum: "", preview: null }); setFile({ name: f.name, text: "" }); return; }
    const text = await f.text();
    setFile({ name: f.name, text }); setBusy(true);
    try { setChk(await api<Check>("/scenario-packs/validate", { method: "POST", body: text, headers: { "content-type": "application/json", "x-filename": encodeURIComponent(f.name) } })); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function doImport() {
    if (!file) return;
    setBusy(true);
    try {
      const r = await api<{ packId: string; version: string }>("/scenario-packs/import", { method: "POST", body: file.text, headers: { "content-type": "application/json", "x-filename": encodeURIComponent(file.name) } });
      setDone(`${r.packId} v${r.version}`); setChk(null); setFile(null); load();
    } catch (e) {
      const ce = e as ClientError;
      if (ce.code === "SCENARIO_PACK_VALIDATION_FAILED") setChk({ ok: false, errors: (ce.details as Issue[]) ?? [], warnings: [], checksum: "", preview: null }); else setErr(ce.message);
    }
    setBusy(false);
  }
  async function toggle(p: Pack) { await api(`/scenario-packs/${p.id}`, { method: "PATCH", json: { status: p.status === "active" ? "disabled" : "active" } }); load(); }
  const reset = () => { setChk(null); setFile(null); if (input.current) input.current.value = ""; };

  const pv = chk?.preview;
  return (
    <>
      <Top title="シーンパック" back="/settings" />
      <div className="body">
        {done && <div className="banner okb" style={{ marginBottom: 12 }}><Icon n="check" c="s" /><div><b>取り込みました</b><br /><span className="en">{done}</span> は次の会話から使われます。</div></div>}
        {err && <ErrorBox msg={err} />}
        {!chk && <>
          <label className="drop" style={{ position: "relative" }}><Icon n="upload" c="l" /><b style={{ display: "block", marginTop: 8 }}>{busy ? "検証中…" : "JSONファイルを選択"}</b><span className="small muted">シーンパック形式 v1.0・1MBまで</span>
            <input ref={input} type="file" accept="application/json,.json" aria-label="シーンパックのJSONファイル" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} /></label>
          <p className="small muted" style={{ margin: "10px 2px 0" }}>取り込みの流れ：選択 → 形式チェック → 内容チェック → 差分確認 → プレビュー → 確認して取り込み。途中で失敗した場合、一部だけ取り込むことはありません。</p>
        </>}
        {chk && !chk.ok && <>
          <div className="banner err" role="alert"><Icon n="alert" c="s" /><div><b>{chk.errors.length}件の問題が見つかりました</b><br /><span className="en">{file?.name}</span> は取り込まれていません。</div></div>
          <div className="errl" data-testid="pack-errors">{chk.errors.map((e, i) => <div key={i}><code>{e.path}</code>{e.reason}</div>)}</div>
          <button className="btn g" style={{ marginTop: 14 }} onClick={reset}>別のファイルを選ぶ</button>
        </>}
        {chk?.ok && pv && <>
          <div className="banner okb"><Icon n="check" c="s" /><div><b>形式チェックを通過しました</b><br />まだ有効になっていません。内容を確認して取り込んでください。</div></div>
          <div className="card" style={{ marginTop: 12 }}><b style={{ fontSize: 17 }}>{pv.title}</b><dl className="kv" style={{ margin: "10px 0 0" }}><dt>パックID</dt><dd>{pv.packId}</dd><dt>バージョン</dt><dd>{pv.diff.previousVersion ? `${pv.diff.previousVersion} → ` : ""}{pv.version}</dd><dt>言語</dt><dd>{pv.language} / {pv.supportLanguage}</dd><dt>場面数</dt><dd>{pv.scenes.length}</dd><dt>フレーズ数</dt><dd>{pv.scenes.reduce((a, s) => a + s.phrases.length, 0)}</dd><dt>チェックサム</dt><dd>{chk.checksum.slice(0, 15)}…</dd></dl></div>
          {pv.diff.previousVersion && <><div className="sec"><h3>前のバージョンとの差分</h3></div><div className="card dif">
            {pv.diff.addedScenes.map((t, i) => <div key={"as" + i}><span className="p">+</span>場面追加：{t}</div>)}
            {pv.diff.addedPhrases.map((t, i) => <div key={"ap" + i}><span className="p">+</span><span className="en">{t}</span></div>)}
            {pv.diff.changedPhrases.map((t, i) => <div key={"cp" + i}><span className="m">~</span><span className="en">{t}</span></div>)}
            {[...pv.diff.removedPhrases, ...pv.diff.removedScenes].map((t, i) => <div key={"r" + i}><span className="m">−</span>{t}</div>)}
            <div className="small muted">過去の会話は v{pv.diff.previousVersion} のまま記録されます</div></div></>}
          <div className="sec"><h3>プレビュー</h3></div>
          {pv.scenes.map((s, i) => <div className="card" key={i} style={{ marginBottom: 8 }}><div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><span className="tag pri">{catLabel(s.category)}</span><span className="tag">{LV[s.level]}</span><span className="tag">約{s.estimatedMinutes}分</span></div><b style={{ display: "block", marginTop: 6 }}>{s.title}</b><div className="small muted">{s.goal}</div>{s.phrases.map((f, k) => <div className="ph" key={k}><div className="tx"><div className="en">{f.targetText}</div><div className="ja">{f.sourceText}</div></div></div>)}</div>)}
          {chk.warnings.length > 0 && <div className="banner warn" style={{ marginTop: 12 }}><Icon n="alert" c="s" /><div>{chk.warnings.map((w, i) => <div key={i}><span className="en small">{w.path}</span>：{w.reason}</div>)}</div></div>}
        </>}
        <div className="sec"><h3>取り込み済み</h3><span className="small muted">{packs?.length ?? 0}件</span></div>
        {!packs ? <Loading /> : <div className="list">{packs.map((p) => <button className="li" key={p.id} onClick={() => toggle(p)} data-testid={`pack-${p.packKey}`}><Icon n="pack" /><span className="tx"><b>{p.title} <span className="num small muted">v{p.version}</span></b><span>{p.scenes}シーン・{p.phrases}フレーズ・{p.status === "active" ? "有効" : "無効"}</span></span><Switch on={p.status === "active"} /></button>)}</div>}
        <p className="small muted">無効にしたパックの場面は一覧に出ませんが、過去の履歴は残ります。</p>
      </div>
      {chk?.ok && <div className="dock"><div className="row2"><button className="btn g" onClick={reset}>キャンセル</button><button className="btn p" disabled={busy} onClick={doImport}>確認して取り込む</button></div></div>}
    </>
  );
}
