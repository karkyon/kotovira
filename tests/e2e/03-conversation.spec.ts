import { expect, test, type Page } from "@playwright/test";
import { apiAs, login, openScene } from "./helpers";

async function sendText(page: Page, text: string) {
  const box = page.getByLabel("英語で返答");
  await box.fill(text);
  await page.getByRole("button", { name: "送信" }).click();
  await expect(page.getByText(text, { exact: true }).last()).toBeVisible();
  await expect(page.locator(".typing")).toHaveCount(0);
}

test("ホテルの会話：音声入力とテキスト入力、聞き返し、ヒントを使って完了→レビュー→記憶保存→履歴", async ({ page }) => {
  await login(page);
  await openScene(page, /ホテルにチェックイン/);
  await page.getByRole("button", { name: "会話を始める" }).click();
  await expect(page).toHaveURL(/\/talk\//);
  await expect(page.getByRole("button", { name: "終了" })).toBeVisible();
  await expect(page.locator(".tab")).toHaveCount(0); // 会話中は下部ナビを隠す

  // 音声：押して話す→文字起こし→確認→送信
  await page.getByRole("button", { name: "録音を開始" }).click();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "録音を終了" }).click();
  await expect(page.getByText("この内容で送りますか？")).toBeVisible();
  await page.getByLabel("認識結果を修正").fill("I'd like to check in, please.");
  await page.getByRole("button", { name: "送信", exact: true }).click();
  await expect(page.locator(".msg.me").last()).toContainText("I'd like to check in, please.");
  await expect(page.locator(".typing")).toHaveCount(0);

  // 聞き返す
  const before = await page.locator(".msg.ai").count();
  await page.getByRole("button", { name: "聞き返す" }).click();
  await expect(page.locator(".msg.ai")).toHaveCount(before + 1);

  // ヒント
  await page.getByRole("button", { name: "ヒント" }).click();
  await expect(page.getByTestId("hint")).toContainText("使ったことは記録されます");

  // テキストモードへ
  await page.getByRole("button", { name: "文字入力" }).click();
  await sendText(page, "I have a reservation under the name Arima.");
  await expect(page.getByTestId("slot-reservation_name")).toHaveAttribute("data-achieved", "true");
  // ユーザーの回答に応じて変わる（人数の食い違いを確認してくる）
  const lastAi = async () => (await page.locator(".msg.ai .en").last().textContent()) ?? "";
  if (/how many (guests|people)|two guests/i.test(await lastAi())) {
    await sendText(page, "Three guests.");
    await expect(page.locator(".msg.ai .en").last()).toContainText("Did you say 3?");
    await sendText(page, "Sorry, two guests.");
  }
  for (let i = 0; i < 6 && !(await page.getByText("会話が完了しました").isVisible()); i++) {
    const q = await lastAi();
    const answer = /nights|how long|stay/i.test(q) ? "It's for two night." : /guests|people/i.test(q) ? "It's for two guests." : /quiet|higher floor/i.test(q) ? "Yes, a quiet room please." : "It's for two guests for two nights.";
    await sendText(page, answer);
  }
  await expect(page.getByText("会話が完了しました")).toBeVisible();
  for (const id of ["reservation_name", "guest_count", "nights", "checkin_complete"]) await expect(page.getByTestId(`slot-${id}`)).toHaveAttribute("data-achieved", "true");

  await page.getByRole("button", { name: "レビューを見る" }).click();
  await expect(page).toHaveURL(/\/review\//);
  await expect(page.getByTestId("outcome")).toHaveText("ゴール達成");
  await expect(page.getByText("より自然な言い方")).toBeVisible();
  await expect(page.locator(".pair").first()).toBeVisible();
  expect(await page.locator(".pair").count()).toBeLessThanOrEqual(3);
  await expect(page.getByText("It's for two nights.").first()).toBeVisible();
  await page.getByRole("button", { name: "選んだ項目を保存" }).click();
  await expect(page.getByRole("button", { name: "保存しました" })).toBeVisible();

  await page.getByRole("button", { name: "逐語録を見る" }).click();
  await expect(page.getByTestId("transcript")).toContainText("I have a reservation under the name Arima.");
  await expect(page.getByText("要約")).toBeVisible();

  await page.goto("/history");
  await expect(page.locator(".hcard").first()).toContainText("予約したホテルにチェックインする");

  // 次の関連会話で苦手表現が最大3件使われる
  await openScene(page, /ホテルにチェックイン/);
  await expect(page.getByText("前回うまく言えなかった")).toContainText("two nights");
  await page.getByRole("button", { name: "会話を始める" }).click();
  await expect(page).toHaveURL(/\/talk\//);
  const id = page.url().split("/talk/")[1];
  const conv = await (await page.request.get(`/api/v1/conversations/${id}`)).json();
  expect(conv.memoryIds.length).toBeGreaterThan(0);
  expect(conv.memoryIds.length).toBeLessThanOrEqual(3);
  await page.getByRole("button", { name: "終了" }).click();
  await page.getByRole("button", { name: "記録せずに終了" }).click();
  await expect(page).toHaveURL("/");
});

test("同じ場面を複数回行うと質問文や分岐が変わる", async ({ request }) => {
  const token = await apiAs(request);
  const sc = (await (await request.get("/api/v1/scenarios?q=check")).json()).scenarios[0];
  const openings = new Set<string>();
  const seconds = new Set<string>();
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const c = await (await request.post("/api/v1/conversations", { data: { scenarioId: sc.id, mode: "voice", durationMin: 5, seed }, headers: { "x-csrf-token": token } })).json();
    openings.add(c.turns[0].text);
    const t = await (await request.post(`/api/v1/conversations/${c.id}/turns`, { data: { text: "I have a reservation under the name Arima.", idempotencyKey: `turn-key-${seed}-1` }, headers: { "x-csrf-token": token } })).json();
    seconds.add(t.turns.at(-1).text);
    // 冪等：同じキーで再送してもターンは増えない
    const again = await (await request.post(`/api/v1/conversations/${c.id}/turns`, { data: { text: "I have a reservation under the name Arima.", idempotencyKey: `turn-key-${seed}-1` }, headers: { "x-csrf-token": token } })).json();
    expect(again.turns.length).toBe(t.turns.length);
    await request.post(`/api/v1/conversations/${c.id}/finish`, { data: { discard: true }, headers: { "x-csrf-token": token } });
  }
  expect(openings.size).toBeGreaterThan(1);
  expect(seconds.size).toBeGreaterThan(1);
});

test("マイクが拒否されてもテキストで会話を完了できる", async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: [], viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
  });
  await login(page);
  await openScene(page, /レストランで料理を注文/);
  await page.getByRole("button", { name: "会話を始める" }).click();
  await page.getByRole("button", { name: "録音を開始" }).click();
  await expect(page.getByText("マイクが使えません。文字入力で続けられます。")).toBeVisible();
  for (const t of ["I'd like the salmon, please.", "Just water, please.", "Yes, that's all.", "Yes.", "Thank you."]) {
    if (await page.getByText("会話が完了しました").isVisible()) break;
    await sendText(page, t);
  }
  await expect(page.getByText("会話が完了しました")).toBeVisible();
  await page.getByRole("button", { name: "レビューを見る" }).click();
  await expect(page.getByTestId("outcome")).toBeVisible();
  await ctx.close();
});
