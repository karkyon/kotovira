import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const USER = { email: "e2e@kotovira.local", password: "e2e-password-1" };
export const OTHER = { email: "other@kotovira.local", password: "other-password-1" };

export async function login(page: Page, u = USER) {
  await page.goto("/login");
  await page.getByLabel("メールアドレス").fill(u.email);
  await page.getByLabel("パスワード").fill(u.password);
  await page.getByRole("button", { name: "メールでログイン" }).click();
  await expect(page.getByRole("heading", { name: "今日の練習" })).toBeVisible();
}

export async function csrf(page: Page) {
  const c = (await page.context().cookies()).find((x) => x.name === "kv_csrf");
  return decodeURIComponent(c?.value ?? "");
}

export async function apiAs(request: APIRequestContext, u = USER) {
  const r = await request.post("/api/v1/auth/login", { data: u });
  expect(r.ok()).toBeTruthy();
  const set = r.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value);
  const token = set.find((v) => v.startsWith("kv_csrf="))!.split(";")[0].split("=")[1];
  return decodeURIComponent(token);
}

export async function openScene(page: Page, title: RegExp) {
  await page.getByRole("link", { name: "練習", exact: true }).click();
  await page.getByRole("link", { name: title }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}
