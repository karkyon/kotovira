import { execSync } from "node:child_process";

/** 新しい空のテストDBを作成し、migrate deploy（非破壊）と seed を実行する */
export default async function globalSetup() {
  const DB = process.env.E2E_DATABASE_URL!;
  const name = DB.split("/").pop()!;
  const admin = DB.slice(0, DB.lastIndexOf("/")) + "/postgres";
  execSync(`psql "${admin}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${name}"`, { stdio: "inherit" });
  const env = { ...process.env, DATABASE_URL: DB };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  const users = [["e2e@kotovira.local", "e2e-password-1", "E2E"], ["other@kotovira.local", "other-password-1", "Other"], ["lock@kotovira.local", "lock-password-1", "Lock"], ["delete@kotovira.local", "delete-password-1", "Delete"]];
  for (const [email, pw, name_] of users) execSync("npx tsx prisma/seed.ts", { env: { ...env, SEED_USER_EMAIL: email, SEED_USER_PASSWORD: pw, SEED_USER_NAME: name_ }, stdio: "ignore" });
  return async () => {
    // 後片付け：このテスト実行で作ったDBだけを削除する
    if (!process.env.E2E_KEEP_DB) execSync(`psql "${admin}" -c "DROP DATABASE IF EXISTS ${name} WITH (FORCE)"`, { stdio: "ignore" });
  };
}
