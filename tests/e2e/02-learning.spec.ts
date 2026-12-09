import { expect, test } from "@playwright/test";
import { login, openScene } from "./helpers";

test.beforeEach(async ({ page }) => { await login(page); });

test("390px幅でホーム・シーン選択・設定が横スクロールなしで操作できる", async ({ page }) => {
  for (const p of ["/", "/library", "/history", "/settings"]) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, p).toBeLessThanOrEqual(0);
  }
  // 主要ボタンは44px以上
  await page.goto("/library");
  const box = await page.getByRole("link", { name: /ホテルにチェックイン/ }).first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

test("シーンライブラリで検索・カテゴリ絞り込みができる", async ({ page }) => {
  await page.getByRole("link", { name: "練習" }).click();
  await expect(page.getByText("5件の場面")).toBeVisible();
  await page.getByRole("button", { name: "ビジネス" }).click();
  await expect(page.getByText("1件の場面")).toBeVisible();
  await page.getByRole("button", { name: "すべて" }).click();
  await page.getByLabel("場面を検索").fill("税関");
  await expect(page.getByText("「税関」の場面はまだありません")).toBeVisible();
  await page.getByLabel("場面を検索").fill("check in");
  await expect(page.getByRole("link", { name: /ホテルにチェックイン/ })).toBeVisible();
});

test("フレーズ練習：日→英を文字で回答し、抜けた語と一致率が出る。英→日に切替できる", async ({ page }) => {
  await openScene(page, /ホテルにチェックイン/);
  await expect(page.getByText("I have a reservation under the name Arima.")).toBeVisible();
  await page.getByRole("button", { name: "フレーズ練習" }).click();
  await page.getByRole("button", { name: "文字で答える" }).click();
  await page.getByLabel("英語で回答").fill("I'd like to check in please");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("お手本どおり言えました。")).toBeVisible();
  await page.getByRole("button", { name: "言えた", exact: true }).click();
  await page.getByRole("button", { name: "次へ" }).click();
  await page.getByRole("button", { name: "文字で答える" }).click();
  await page.getByLabel("英語で回答").fill("I have a reservation under Arima.");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("伝わります。")).toBeVisible();
  await expect(page.getByText(/抜けた語：/)).toContainText("the name");
  await expect(page.getByText("発音の点数ではありません")).toBeVisible();
  // 英→日
  await page.getByRole("button", { name: "英語 → 日本語" }).click();
  await expect(page.getByText("聞いて、意味を選んでください")).toBeVisible();
  await page.getByRole("button", { name: "Arimaの名前で予約しています。" }).click();
  await expect(page.getByText("正解です。")).toBeVisible();
});

test("フレーズ練習：マイク録音→文字起こし→確認・編集→判定", async ({ page }) => {
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "フレーズ練習" }).click();
  await page.getByRole("button", { name: "録音を開始" }).click();
  await expect(page.getByText("録音中")).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "録音を終了" }).click();
  await expect(page.getByText("認識結果（タップして修正できます）")).toBeVisible();
  const box = page.getByLabel("英語で回答");
  await expect(box).not.toHaveValue("");
  await box.fill("I'd like to check in, please.");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("お手本どおり言えました。")).toBeVisible();
});
