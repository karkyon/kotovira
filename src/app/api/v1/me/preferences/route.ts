import { z } from "zod";
import { authed, body, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

const Schema = z.object({
  targetLanguage: z.enum(["en-US"]).optional(),
  supportLanguage: z.enum(["ja-JP"]).optional(),
  level: z.enum(["beginner", "elementary", "intermediate", "advanced"]).optional(),
  dailyMinutes: z.union([z.literal(3), z.literal(5), z.literal(10), z.literal(15)]).optional(),
  voiceEnabled: z.boolean().optional(),
  showTranslation: z.boolean().optional(),
  slowSpeech: z.boolean().optional(),
  accent: z.enum(["en-US", "en-GB", "en-AU"]).optional(),
  feedbackMode: z.enum(["after_session", "after_turn_if_asked"]).optional(),
  storeAudio: z.literal(false).optional(), // MVPでは生音声を保存しない
  memoryEnabled: z.boolean().optional(),
  historyRetention: z.enum(["90d", "365d", "manual"]).optional(),
  dailyLimitJpy: z.number().int().min(0).max(5000).optional(),
  monthlyLimitJpy: z.number().int().min(0).max(50000).optional(),
  sessionMinutes: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
}).strict();

export const PATCH = authed(async (req, { user }) => {
  const data = await body(req, Schema);
  const prefs = await prisma.userPreference.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  return ok({ preferences: prefs });
});
