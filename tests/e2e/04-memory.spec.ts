import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("学習記憶を確認・編集・削除でき、記憶利用を停止できる", async ({ page }) => {
  await login(page);
  await page.goto("/memory");
  const cards = page.getByTestId("memory");
  const n = await cards.count();
  expect(n).toBeGreaterThan(0);
  await cards.first().getByRole("button", { name: "編集" }).click();
  await page.locator(".sheet textarea").fill("複数形 two nights（編集済み）");
  await page.locator(".sheet").getByRole("button", { name: "高" }).click();
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByText("複数形 two nights（編集済み）")).toBeVisible();
  await cards.first().getByRole("button", { name: "削除" }).click();
  await expect(cards).toHaveCount(n - 1);
  await page.getByRole("button", { name: /記憶を会話に使う/ }).click();
  await expect(page.getByText("オフ：過去の記録を会話に使いません")).toBeVisible();
  // オフ時は会話に記憶が使われない
  const sc = (await (await page.request.get("/api/v1/scenarios?q=check")).json()).scenarios[0];
  const d = await (await page.request.get(`/api/v1/scenarios/${sc.id}`)).json();
  expect(d.memories).toEqual([]);
  await page.getByRole("button", { name: /記憶を会話に使う/ }).click();
  await expect(page.getByText("オン：苦手表現を次の会話で再登場させます")).toBeVisible();
});
