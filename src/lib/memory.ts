import { prisma } from "./db";

/** 関連する記憶を最大3件選ぶ（全履歴は送らない）。苦手表現 > 好み > 本人の事実、場面タグ一致を優先。 */
export async function selectMemories(userId: string, language: string, sceneKey: string, category: string) {
  const pref = await prisma.userPreference.findUnique({ where: { userId } });
  if (pref && !pref.memoryEnabled) return [];
  const all = await prisma.learningMemory.findMany({ where: { userId, language, memoryType: { in: ["struggle", "preference", "personal_fact"] } } });
  return rankMemories(all, sceneKey, category).slice(0, 3);
}

type M = { id: string; memoryType: string; tags: string[]; importance: number; lastUsedAt: Date | null; content: string; example: string | null };
export function rankMemories<T extends M>(all: T[], sceneKey: string, category: string): T[] {
  const typeW: Record<string, number> = { struggle: 3, preference: 2, personal_fact: 1 };
  const prefix = sceneKey.split("-")[0];
  const score = (m: T) =>
    (typeW[m.memoryType] ?? 0) * 10 + m.importance * 5 +
    (m.tags.includes(sceneKey) ? 8 : m.tags.some((t) => t.startsWith(prefix) || t === category) ? 4 : 0) -
    (m.lastUsedAt ? Math.min(5, (Date.now() - m.lastUsedAt.getTime()) < 3600_000 ? 5 : 0) : 0);
  return [...all].sort((a, b) => score(b) - score(a));
}
