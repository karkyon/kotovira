import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
// 実行ごとに新しいテスト用DBを作る（既存DBは消さない）。E2E_PG_URL はDB作成権限のある接続先（DB名なし）
process.env.E2E_RUN_ID ??= String(Date.now());
const PG = process.env.E2E_PG_URL ?? "postgresql://kotovira:kotovira@localhost:5432";
const DB = `${PG}/kotovira_e2e_${process.env.E2E_RUN_ID}`;
process.env.E2E_DATABASE_URL = DB;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    permissions: ["microphone"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node .next/standalone/server.js`,
    url: `http://127.0.0.1:${PORT}/api/v1/health/live`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PORT: String(PORT), HOSTNAME: "127.0.0.1", DATABASE_URL: DB, AI_PROVIDER: "stub", COOKIE_SECURE: "false", USD_JPY: "155" },
  },
});
