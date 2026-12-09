import { expect, test } from "@playwright/test";
import { OTHER, login } from "./helpers";

test("利用上限に達すると有料APIを呼ばず、テキスト練習を案内する", async ({ page }) => {
  await login(page, OTHER);
  await page.goto("/settings");
  await page.getByLabel("1日の上限").selectOption("0");
  await expect(page.getByText("保存しました")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("usage")).toContainText("上限に達しました");
  await page.getByRole("button", { name: /おすすめを始める/ }).click();
  await expect(page.getByText("今日のAI利用上限に達しました")).toBeVisible();
  // APIも COST_LIMIT_REACHED で拒否し、会話は作られない
  const token = decodeURIComponent((await page.context().cookies()).find((c) => c.name === "kv_csrf")!.value);
  const sc = (await (await page.request.get("/api/v1/scenarios")).json()).scenarios[0];
  const r = await page.request.post("/api/v1/conversations", { data: { scenarioId: sc.id }, headers: { "x-csrf-token": token } });
  expect(r.status()).toBe(402);
  expect((await r.json()).error.code).toBe("COST_LIMIT_REACHED");
  const n = (await (await page.request.get("/api/v1/conversations")).json()).conversations.length;
  expect(n).toBe(0);
  // テキストのフレーズ練習は使える
  await page.getByRole("button", { name: "テキストでフレーズ練習" }).click();
  await page.getByRole("button", { name: "文字で答える" }).click();
  await page.getByLabel("英語で回答").fill("test");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("お手本との一致")).toBeVisible();
  await page.request.patch("/api/v1/me/preferences", { data: { dailyLimitJpy: 120 }, headers: { "x-csrf-token": token } });
});
