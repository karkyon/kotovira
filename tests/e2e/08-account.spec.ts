import { expect, test } from "@playwright/test";
import { login } from "./helpers";

const DEL = { email: "delete@kotovira.local", password: "delete-password-1" };

test("会話単位の削除とアカウント削除ができる", async ({ page }) => {
  await login(page, DEL);
  const token = decodeURIComponent((await page.context().cookies()).find((c) => c.name === "kv_csrf")!.value);
  const sc = (await (await page.request.get("/api/v1/scenarios")).json()).scenarios[0];
  const c = await (await page.request.post("/api/v1/conversations", { data: { scenarioId: sc.id }, headers: { "x-csrf-token": token } })).json();
  await page.request.post(`/api/v1/conversations/${c.id}/finish`, { data: {}, headers: { "x-csrf-token": token } });
  await page.goto(`/history/${c.id}`);
  await page.getByRole("button", { name: "この会話を削除" }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page).toHaveURL(/\/history$/);
  expect((await page.request.get(`/api/v1/conversations/${c.id}`)).status()).toBe(404);

  await page.goto("/settings");
  await page.getByRole("button", { name: "アカウントとデータを削除" }).click();
  await expect(page.getByRole("button", { name: "完全に削除する" })).toBeDisabled();
  await page.getByPlaceholder("削除").fill("削除");
  await page.getByRole("button", { name: "完全に削除する" }).click();
  await expect(page).toHaveURL(/\/login/);
  const r = await page.request.post("/api/v1/auth/login", { data: DEL });
  expect(r.status()).toBe(401);
});
