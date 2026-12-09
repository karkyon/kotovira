"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, configureVoice } from "@/lib/client";
import { ErrorBox, Icon, Loading, Sheet, Switch } from "@/components/ui";

type Prefs = { targetLanguage: string; supportLanguage: string; level: string; dailyMinutes: number; voiceEnabled: boolean; showTranslation: boolean; slowSpeech: boolean; accent: string; feedbackMode: string; storeAudio: boolean; memoryEnabled: boolean; historyRetention: string; dailyLimitJpy: number; monthlyLimitJpy: number; sessionMinutes: number };
type Me = { user: { displayName: string; email: string | null }; preferences: Prefs; counts: { memories: number; packs: number } };
type Usage = { todayJpy: number; monthJpy: number; dailyLimitJpy: number; monthlyLimitJpy: number };

function Select<T extends string | number>({ icon, label, value, options, onChange }: { icon: string; label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <label className="li" style={{ cursor: "pointer" }}><Icon n={icon} /><span className="tx"><b>{label}</b></span>
      <select aria-label={label} value={String(value)} onChange={(e) => onChange((typeof value === "number" ? Number(e.target.value) : e.target.value) as T)} style={{ border: 0, background: "none", color: "var(--sub)", fontSize: 14, textAlign: "right", maxWidth: 170 }}>
        {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
      </select><Icon n="right" c="s" />
    </label>
  );
}

export default function Settings() {
  const [me, setMe] = useState<Me | null>(null);
  const [u, setU] = useState<Usage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [delSheet, setDelSheet] = useState(false);
  const [confirm, setConfirm] = useState("");
  const load = () => Promise.all([api<Me>("/me"), api<Usage>("/usage")]).then(([m, us]) => { setMe(m); setU(us); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function set<K extends keyof Prefs>(k: K, v: Prefs[K]) {
    if (!me) return;
    setMe({ ...me, preferences: { ...me.preferences, [k]: v } });
    try { await api("/me/preferences", { method: "PATCH", json: { [k]: v } }); setToast("保存しました"); setTimeout(() => setToast(null), 1500); if (k === "dailyLimitJpy" || k === "monthlyLimitJpy") api<Usage>("/usage").then(setU); }
    catch (e) { setErr((e as Error).message); load(); }
  }
  async function logout() { await api("/auth/logout", { method: "POST" }).catch(() => undefined); location.href = "/login?out=1"; }
  async function deleteAccount() {
    try { await api("/me", { method: "DELETE", json: { confirm } }); location.href = "/login"; } catch (e) { setErr((e as Error).message); }
  }

  if (err && !me) return <div className="body"><ErrorBox msg={err} /></div>;
  if (!me || !u) return <div className="body"><Loading /></div>;
  const p = me.preferences;
  const tog = (icon: string, t: string, d: string, k: keyof Prefs) => <button className="li" onClick={() => set(k, !p[k] as never)}><Icon n={icon} /><span className="tx"><b>{t}</b><span>{d}</span></span><Switch on={!!p[k]} /></button>;
  return (
    <>
      <div className="body">
        <h1 className="lt" style={{ marginTop: 8 }}>設定</h1>
        <div className="card" style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 14 }}><span className="ava">{(me.user.displayName || "U").slice(0, 2).toUpperCase()}</span><div style={{ flex: 1 }}><b>{me.user.displayName}</b><div className="small muted">{me.user.email}</div></div></div>
        {err && <ErrorBox msg={err} />}
        <div className="sec"><h3>学習</h3></div>
        <div className="list">
          <Select icon="globe" label="学習する言語" value={p.targetLanguage} options={[["en-US", "英語"]]} onChange={(v) => set("targetLanguage", v)} />
          <Select icon="tr" label="補助言語" value={p.supportLanguage} options={[["ja-JP", "日本語"]]} onChange={(v) => set("supportLanguage", v)} />
          <Select icon="meter" label="レベル" value={p.level === "elementary" ? "beginner" : p.level} options={[["beginner", "初級"], ["intermediate", "中級"], ["advanced", "上級"]]} onChange={(v) => { set("level", v); configureVoice({ level: v }); }} />
          <Select icon="clock" label="1日の目標" value={p.dailyMinutes} options={[[3, "3分"], [5, "5分"], [10, "10分"], [15, "15分"]]} onChange={(v) => set("dailyMinutes", v)} />
        </div>
        <p className="small muted" style={{ margin: "6px 4px 0" }}>英語以外の言語は今後追加予定です。</p>
        <div className="sec"><h3>音声と会話</h3></div>
        <div className="list">
          {tog("vol", "AIの音声", "オフにすると字幕だけで会話", "voiceEnabled")}
          {tog("tr", "字幕に日本語訳", "会話中に訳を表示", "showTranslation")}
          {tog("slow", "ゆっくり話す", "AIの話す速さを少し落とす", "slowSpeech")}
          <Select icon="globe" label="アクセント" value={p.accent} options={[["en-US", "アメリカ英語"], ["en-GB", "イギリス英語"], ["en-AU", "オーストラリア英語"]]} onChange={(v) => { set("accent", v); configureVoice({ accent: v }); }} />
          <Select icon="bulb" label="訂正のタイミング" value={p.feedbackMode} options={[["after_session", "会話後にまとめて"], ["after_turn_if_asked", "求めたときだけ"]]} onChange={(v) => set("feedbackMode", v)} />
        </div>
        <div className="sec"><h3>記憶とシーン</h3></div>
        <div className="list">
          <Link className="li" href="/memory"><Icon n="brain" /><span className="tx"><b>学習記憶</b><span>苦手表現・好み・本人の事実</span></span><span className="small muted">{me.counts.memories}件</span><Icon n="right" c="s" /></Link>
          <Link className="li" href="/packs"><Icon n="pack" /><span className="tx"><b>シーンパック管理</b><span>JSONの取り込み・有効/無効</span></span><span className="small muted">{me.counts.packs}件</span><Icon n="right" c="s" /></Link>
        </div>
        <div className="sec"><h3>プライバシー</h3></div>
        <div className="list">
          <div className="li"><Icon n="mic" /><span className="tx"><b>録音した音声を保存</b><span>オフ：文字起こし後すぐに破棄（変更不可）</span></span><Switch on={false} /></div>
          <Select icon="clock" label="会話履歴の保存期間" value={p.historyRetention} options={[["90d", "90日"], ["365d", "1年"], ["manual", "手動で削除"]]} onChange={(v) => set("historyRetention", v)} />
        </div>
        <div className="sec"><h3>AI利用の上限</h3></div>
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}><span>今日</span><b className="num">¥{u.todayJpy} / ¥{p.dailyLimitJpy}</b></div>
          <div className="meter" style={{ margin: "6px 0 12px" }}><i style={{ width: `${Math.min(100, (u.todayJpy / Math.max(1, p.dailyLimitJpy)) * 100)}%` }} /></div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}><span>今月</span><b className="num">¥{u.monthJpy} / ¥{p.monthlyLimitJpy}</b></div>
          <div className="meter" style={{ marginTop: 6 }}><i style={{ width: `${Math.min(100, (u.monthJpy / Math.max(1, p.monthlyLimitJpy)) * 100)}%` }} /></div>
          <div className="row2" style={{ marginTop: 12 }}>
            <label className="field" style={{ margin: 0 }}><span>1日の上限</span><select className="inp num" aria-label="1日の上限" value={p.dailyLimitJpy} onChange={(e) => set("dailyLimitJpy", Number(e.target.value))}>{[0, 30, 60, 120, 300, 600].map((v) => <option key={v} value={v}>¥{v}</option>)}</select></label>
            <label className="field" style={{ margin: 0 }}><span>1か月の上限</span><select className="inp num" aria-label="1か月の上限" value={p.monthlyLimitJpy} onChange={(e) => set("monthlyLimitJpy", Number(e.target.value))}>{[500, 1000, 2000, 3000, 5000].map((v) => <option key={v} value={v}>¥{v.toLocaleString()}</option>)}</select></label>
          </div>
          <p className="small muted" style={{ margin: "10px 0 0" }}>上限に達すると有料のAIは呼び出さず、テキスト練習とお手本再生に切り替えます。金額は目安です。</p>
        </div>
        <div className="sec"><h3>アカウント</h3></div>
        <div className="list">
          <button className="li" onClick={logout}><Icon n="logout" /><span className="tx"><b>ログアウト</b></span></button>
          <button className="li" style={{ color: "var(--rec)" }} onClick={() => setDelSheet(true)}><Icon n="trash" /><span className="tx"><b>アカウントとデータを削除</b></span></button>
        </div>
        <p className="small muted" style={{ textAlign: "center", marginTop: 16 }}>Kotovira 0.1.0</p>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
      {delSheet && <Sheet onClose={() => setDelSheet(false)}><h3>アカウントを削除しますか？</h3><p>会話履歴・学習記憶・練習記録・設定がすべて削除されます。元に戻せません。バックアップからは保持期限の経過後に消去されます。</p><label className="field"><span>確認のため「削除」と入力</span><input className="inp" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="削除" /></label><div style={{ display: "grid", gap: 8 }}><button className="btn d" disabled={confirm !== "削除"} onClick={deleteAccount}>完全に削除する</button><button className="btn g" onClick={() => setDelSheet(false)}>キャンセル</button></div></Sheet>}
    </>
  );
}
