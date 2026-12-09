import { expect, test } from "@playwright/test";
import { USER, login } from "./helpers";

test("未ログインでは保護画面とAPIが拒否される", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  for (const p of ["/library", "/history", "/settings", "/memory", "/packs"]) {
    await page.goto(p);
    await expect(page).toHaveURL(/\/login/);
  }
  const r = await request.get("/api/v1/conversations");
  expect(r.status()).toBe(401);
  expect((await r.json()).error.code).toBe("UNAUTHENTICATED");
});

test("誤ったパスワードはエラー表示、正しければログインし、更新後もセッション維持、ログアウトで無効化", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("メールアドレス").fill(USER.email);
  await page.getByLabel("パスワード").fill("wrong-password");
  await page.getByRole("button", { name: "メールでログイン" }).click();
  await expect(page.locator(".banner.err")).toContainText("ログインできませんでした");
  await login(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "今日の練習" })).toBeVisible();
  const oldCookies = await page.context().cookies();
  await page.getByRole("link", { name: "設定" }).click();
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page).toHaveURL(/\/login\?out=1/);
  await expect(page.getByText("ログアウトしました")).toBeVisible();
  // 古いセッションCookieを戻しても使えない（サーバー側で失効）
  await page.context().addCookies(oldCookies);
  const r = await page.request.get("/api/v1/me");
  expect(r.status()).toBe(401);
});

test("5回失敗するとロックされる", async ({ request }) => {
  for (let i = 0; i < 5; i++) {
    const r = await request.post("/api/v1/auth/login", { data: { email: "lock@kotovira.local", password: "bad" } });
    expect(r.status()).toBe(401);
  }
  const r = await request.post("/api/v1/auth/login", { data: { email: "lock@kotovira.local", password: "lock-password-1" } });
  expect(r.status()).toBe(429);
});

test("CSRFトークンなしの変更APIは拒否される", async ({ page }) => {
  await login(page);
  const r = await page.request.patch("/api/v1/me/preferences", { data: { slowSpeech: true } });
  expect(r.status()).toBe(403);
});
