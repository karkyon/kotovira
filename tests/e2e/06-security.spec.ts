import { expect, test } from "@playwright/test";
import { OTHER, USER, apiAs } from "./helpers";

test("他ユーザーの会話・記憶にはアクセスできない", async ({ playwright, baseURL }) => {
  const a = await playwright.request.newContext({ baseURL });
  const b = await playwright.request.newContext({ baseURL });
  const ta = await apiAs(a, USER);
  const tb = await apiAs(b, OTHER);
  await a.post("/api/v1/memories", { data: { items: [{ type: "struggle", content: "private memory", tags: [] }] }, headers: { "x-csrf-token": ta } });
  const conv = (await (await a.get("/api/v1/conversations")).json()).conversations[0];
  const mem = (await (await a.get("/api/v1/memories")).json()).memories[0];
  expect(conv && mem).toBeTruthy();
  expect((await b.get(`/api/v1/conversations/${conv.id}`)).status()).toBe(404);
  expect((await b.delete(`/api/v1/conversations/${conv.id}`, { headers: { "x-csrf-token": tb } })).status()).toBe(404);
  expect((await b.post(`/api/v1/conversations/${conv.id}/turns`, { data: { text: "hi", idempotencyKey: "intruder-1" }, headers: { "x-csrf-token": tb } })).status()).toBe(404);
  expect((await b.patch(`/api/v1/memories/${mem.id}`, { data: { content: "hacked" }, headers: { "x-csrf-token": tb } })).status()).toBe(404);
  expect((await b.delete(`/api/v1/memories/${mem.id}`, { headers: { "x-csrf-token": tb } })).status()).toBe(404);
  const list = (await (await b.get("/api/v1/conversations")).json()).conversations;
  expect(list.find((c: { id: string }) => c.id === conv.id)).toBeUndefined();
  // 本人は引き続き読める
  expect((await a.get(`/api/v1/conversations/${conv.id}`)).status()).toBe(200);
  expect(ta).toBeTruthy();
});

test("APIキーや秘密情報がブラウザのbundleやレスポンスに含まれない", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", async (r) => { if (/\.(js|json)|\/api\//.test(r.url())) bodies.push(await r.text().catch(() => "")); });
  await page.goto("/login");
  await page.getByLabel("メールアドレス").fill(USER.email);
  await page.getByLabel("パスワード").fill(USER.password);
  await page.getByRole("button", { name: "メールでログイン" }).click();
  await expect(page.getByRole("heading", { name: "今日の練習" })).toBeVisible();
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const all = bodies.join("\n");
  expect(all).not.toMatch(/OPENAI_API_KEY|sk-[A-Za-z0-9]{10,}|SESSION_SECRET|password_hash|passwordHash/);
});

test("セキュリティヘッダーが付与される", async ({ request }) => {
  const r = await request.get("/login");
  const h = r.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["permissions-policy"]).toContain("microphone=(self)");
});
