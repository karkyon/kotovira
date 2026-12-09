import { expect, test } from "@playwright/test";
import { csrf, login, openScene } from "./helpers";

async function setLevel(page: import("@playwright/test").Page, level: string) {
  const r = await page.request.patch("/api/v1/me/preferences", { data: { level }, headers: { "x-csrf-token": await csrf(page) } });
  expect(r.ok()).toBeTruthy();
}

test.afterEach(async ({ page }) => { await setLevel(page, "beginner"); });

test("会話中に単語をタップすると辞書（意味・文脈の意味）と発音の注意が出る", async ({ page }) => {
  await login(page);
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "会話を始める" }).click();
  await expect(page.locator(".msg.ai .tw").first()).toBeVisible();
  // AIの最初の発話の単語をタップ
  const w = page.locator(".msg.ai .tw").filter({ hasText: /^[A-Za-z]{4,}$/ }).first();
  const text = (await w.textContent())!;
  await w.click();
  const sheet = page.getByTestId("word-sheet");
  await expect(sheet).toContainText(text);
  await expect(page.locator(".senses li").first()).toBeVisible();
  await page.getByRole("button", { name: "この文での意味をAIに聞く" }).click();
  await expect(page.getByText(/この文での意味：/)).toBeVisible();
  await page.getByRole("button", { name: "この文の発音ポイントをすべて見る" }).click();
  await expect(page.getByRole("heading", { name: "発音のポイント" })).toBeVisible();
  await page.locator(".ov").click({ position: { x: 10, y: 10 } });
  // 発音ボタンでも開ける
  await page.getByRole("button", { name: "発音" }).click();
  await expect(page.getByRole("heading", { name: "発音のポイント" })).toBeVisible();
});

test("中級：和訳はタップで表示、ヒントは例文なし", async ({ page }) => {
  await login(page);
  await setLevel(page, "intermediate");
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "会話を始める" }).click();
  await expect(page.getByRole("button", { name: "訳を見る" }).first()).toBeVisible();
  await page.getByRole("button", { name: "訳を見る" }).first().click();
  await expect(page.locator(".msg.ai .ja").first()).toBeVisible();
  await page.getByRole("button", { name: "ヒント" }).click();
  await expect(page.getByTestId("hint")).not.toContainText("例：");
});

test("フレーズ練習：言い回しの多様化（ほかの言い方・別の言い方でもう一度）", async ({ page }) => {
  await login(page);
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "フレーズ練習" }).click();
  await page.getByRole("button", { name: "文字で答える" }).click();
  await page.getByLabel("英語で回答").fill("I'd like to check in, please.");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  const v = page.getByTestId("variations");
  await expect(v).toContainText("Could I check in");
  await expect(v.locator(".tag").first()).toBeVisible();
  await page.getByRole("button", { name: "別の言い方で" }).click();
  await expect(page.getByText("さっきとは別の言い方で言ってみましょう")).toBeVisible();
  await page.getByRole("button", { name: "文字で答える" }).click();
  await page.getByLabel("英語で回答").fill("Could I check in, please?");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByText("お手本どおり言えました。")).toBeVisible();
  await expect(page.getByText("さっきと同じ言い方でした")).toHaveCount(0);
});

test("中級の英→日：選択肢ではなく日本語で意味を答えて採点される（音声でも）", async ({ page }) => {
  await login(page);
  await setLevel(page, "intermediate");
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "フレーズ練習" }).click();
  await page.getByRole("button", { name: "英語 → 日本語" }).click();
  await expect(page.getByText("聞いて、日本語で意味を言ってください")).toBeVisible();
  await expect(page.locator(".choice")).toHaveCount(0);
  await page.getByRole("button", { name: "音声を再生" }).click();
  // 音声で答える（テストではスタブの文字起こし）
  await page.getByRole("button", { name: "日本語で話す" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "録音を終了" }).click();
  await expect(page.getByLabel("日本語で意味")).not.toHaveValue("");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByTestId("ja-result")).toContainText("意味がとれています");
  await page.getByRole("button", { name: "次へ" }).click();
  await page.getByLabel("日本語で意味").fill("まったく関係ない話");
  await page.getByRole("button", { name: "答え合わせ" }).click();
  await expect(page.getByTestId("ja-result")).toContainText("もう一度");
});

test("設定のレベルは初級・中級・上級の3段階", async ({ page }) => {
  await login(page);
  await page.goto("/settings");
  const sel = page.getByLabel("レベル");
  await expect(sel.locator("option")).toHaveText(["初級", "中級", "上級"]);
});
