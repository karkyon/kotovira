import { prisma } from "./db";
import { ApiError } from "./errors";
import type { Usage } from "./ai/types";

export const usdJpy = () => Number(process.env.USD_JPY ?? 155);

/** Asia/Tokyo の今日0時・今月1日0時（UTC Date） */
export function tokyoBoundaries(now = new Date()) {
  const jst = new Date(now.getTime() + 9 * 3600_000);
  const day = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) - 9 * 3600_000);
  const month = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), 1) - 9 * 3600_000);
  return { day, month };
}

export async function usageSummary(userId: string) {
  const { day, month } = tokyoBoundaries();
  const [d, m, pref] = await Promise.all([
    prisma.apiUsage.aggregate({ where: { userId, createdAt: { gte: day } }, _sum: { costUsd: true } }),
    prisma.apiUsage.aggregate({ where: { userId, createdAt: { gte: month } }, _sum: { costUsd: true } }),
    prisma.userPreference.findUnique({ where: { userId } }),
  ]);
  const todayJpy = Math.round((d._sum.costUsd ?? 0) * usdJpy() * 10) / 10;
  const monthJpy = Math.round((m._sum.costUsd ?? 0) * usdJpy() * 10) / 10;
  const dailyLimitJpy = pref?.dailyLimitJpy ?? 120;
  const monthlyLimitJpy = pref?.monthlyLimitJpy ?? 2000;
  return { todayJpy, monthJpy, dailyLimitJpy, monthlyLimitJpy, limited: isLimited(todayJpy, monthJpy, dailyLimitJpy, monthlyLimitJpy) };
}

export const isLimited = (today: number, month: number, dLimit: number, mLimit: number) => today >= dLimit || month >= mLimit;

/** 有料APIを呼ぶ前に必ず呼ぶ。上限到達なら呼ばずにエラー。 */
export async function assertWithinLimit(userId: string) {
  const s = await usageSummary(userId);
  if (s.limited) throw new ApiError("COST_LIMIT_REACHED", "今日（または今月）のAI利用上限に達しました。テキスト練習とお手本再生は引き続き使えます。", s);
}

export async function recordUsage(userId: string, requestId: string, u: Usage) {
  await prisma.apiUsage.upsert({
    where: { userId_requestId_operation: { userId, requestId, operation: u.operation } },
    create: { userId, requestId, provider: u.provider, operation: u.operation, model: u.model, inputUnits: u.inputUnits, outputUnits: u.outputUnits, costUsd: u.costUsd },
    update: {},
  });
}
