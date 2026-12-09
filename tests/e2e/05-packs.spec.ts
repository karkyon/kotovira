import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("不正なJSONはエラー箇所を表示し、取り込まない", async ({ page }) => {
  await login(page);
  await page.goto("/packs");
  await page.getByLabel("シーンパックのJSONファイル").setInputFiles("tests/fixtures/bad-pack.json");
  await expect(page.getByText(/件の問題が見つかりました/)).toBeVisible();
  const errs = page.getByTestId("pack-errors");
  await expect(errs).toContainText("packId");
  await expect(errs).toContainText("scenarios[0].category");
  await expect(errs).toContainText("scenarios[0].voice");
  await page.getByRole("button", { name: "別のファイルを選ぶ" }).click();
  await page.getByLabel("シーンパックのJSONファイル").setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{ broken") });
  await expect(page.getByTestId("pack-errors")).toContainText("JSONとして読み込めません");
  await page.getByRole("button", { name: "別のファイルを選ぶ" }).click();
  await page.getByLabel("シーンパックのJSONファイル").setInputFiles({ name: "big.json", mimeType: "application/json", buffer: Buffer.alloc(1_100_000, 32) });
  await expect(page.getByTestId("pack-errors")).toContainText("1MB");
});

test("同じversionは重複エラー、新versionはプレビュー後の明示操作でのみ有効化、過去セッションの参照版は変わらない", async ({ page }) => {
  await login(page);
  // 取り込み前の会話（v1.0.0）を1件作る
  const sc = (await (await page.request.get("/api/v1/scenarios?q=check")).json()).scenarios[0];
  const before = (await (await page.request.get("/api/v1/conversations")).json()).conversations.find((c: { title: string; status: string }) => c.title === "予約したホテルにチェックインする" && c.status === "finished");
  expect(before).toBeTruthy();

  await page.goto("/packs");
  await page.getByLabel("シーンパックのJSONファイル").setInputFiles("tests/fixtures/hotel-v1.json");
  await expect(page.getByTestId("pack-errors")).toContainText("すでに取り込み済み");
  await page.getByRole("button", { name: "別のファイルを選ぶ" }).click();

  await page.getByLabel("シーンパックのJSONファイル").setInputFiles("tests/fixtures/hotel-v1.1.0.json");
  await expect(page.getByText("形式チェックを通過しました")).toBeVisible();
  await expect(page.getByText("まだ有効になっていません")).toBeVisible();
  await expect(page.getByText("前のバージョンとの差分")).toBeVisible();
  await expect(page.getByText("Is late checkout available?").first()).toBeVisible();
  // この時点ではまだ旧版のまま
  const notYet = await (await page.request.get(`/api/v1/scenarios/${sc.id}`)).json();
  expect(notYet.scenario.pack.version).toBe("1.0.0");
  await page.getByRole("button", { name: "確認して取り込む" }).click();
  await expect(page.getByText("取り込みました")).toBeVisible();
  await expect(page.getByTestId("pack-travel-hotel-checkin")).toContainText("v1.1.0");

  const after = await (await page.request.get(`/api/v1/conversations/${before.id}`)).json();
  expect(after.packVersion).toBe("1.0.0");
  const lib = await (await page.request.get("/api/v1/scenarios?q=check")).json();
  expect(lib.scenarios[0].pack).toContain("v1.1.0");
});

test("パックを無効にすると場面一覧から消え、有効に戻せる", async ({ page }) => {
  await login(page);
  await page.goto("/packs");
  await page.getByTestId("pack-business-basics").click();
  await expect(page.getByTestId("pack-business-basics")).toContainText("無効");
  await page.goto("/library");
  await page.getByRole("button", { name: "ビジネス" }).click();
  await expect(page.getByText("この条件の場面はありません")).toBeVisible();
  await page.goto("/packs");
  await page.getByTestId("pack-business-basics").click();
  await expect(page.getByTestId("pack-business-basics")).toContainText("有効");
});
