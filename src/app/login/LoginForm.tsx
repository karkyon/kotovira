"use client";
import { useState } from "react";
import { api, ClientError } from "@/lib/client";
import { Icon, Sheet } from "@/components/ui";

export default function LoginForm({ loggedOut, oidc }: { loggedOut: boolean; oidc: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sso, setSso] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api("/auth/login", { json: { email, password } });
      location.href = "/";
    } catch (x) { setErr(x instanceof ClientError ? x.message : "ログインできませんでした。"); setBusy(false); }
  }

  return (
    <form className="login" onSubmit={submit}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", minHeight: 240 }}>
        <div className="logo"><span className="mk"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h11v8H9l-5 4zM15 9h5v8l-3-2h-5" /></svg></span>Kotovira</div>
        <h1 className="lt" style={{ fontSize: 28, marginTop: 22 }}>使いたい場面から、<br />話せる英語へ。</h1>
        <p className="muted" style={{ margin: "10px 0 0", fontSize: 15 }}>通勤の5分で、AIを相手に本番の会話を練習します。</p>
      </div>
      {err && <div className="banner err" role="alert" style={{ marginBottom: 12 }}><Icon n="alert" c="s" /><div><b>ログインできませんでした</b><br />{err}</div></div>}
      {loggedOut && !err && <div className="banner okb" style={{ marginBottom: 12 }}><Icon n="check" c="s" /><div>ログアウトしました。この端末のセッションは無効になっています。</div></div>}
      <button type="button" className="btn p" onClick={() => setSso(true)}><Icon n="shield" />共通アカウントでログイン</button>
      <div className="or">またはメールで</div>
      <label className="field"><span>メールアドレス</span><input className="inp en" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
      <label className="field"><span>パスワード</span><input className="inp" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} style={err ? { borderColor: "var(--rec)" } : undefined} /></label>
      <button className="btn g" type="submit" disabled={busy}>{busy ? <span className="spin" /> : null}メールでログイン</button>
      <p className="small muted" style={{ textAlign: "center", margin: "14px 0 calc(20px + env(safe-area-inset-bottom,0px))" }}>ログイン状態はこの端末に安全に保存されます</p>
      {sso && (
        <Sheet onClose={() => setSso(false)}>
          <h3>共通アカウント</h3>
          {oidc
            ? <p>お使いのアプリ共通のログイン画面で認証し、このアプリに戻ります。パスワードはこのアプリに渡りません。</p>
            : <p>共通アカウント（OIDC）連携はまだ設定されていません。既存の認証基盤の確認後に有効になります。今はメールでログインしてください。</p>}
          <button type="button" className="btn g" onClick={() => setSso(false)}>閉じる</button>
        </Sheet>
      )}
    </form>
  );
}
