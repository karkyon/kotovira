import type { Prisma, PrismaClient } from "@prisma/client";
type J = Prisma.InputJsonValue;
import type { ScenePack } from "./validate";

type Tx = Prisma.TransactionClient | PrismaClient;

export type PackDiff = { previousVersion: string | null; addedPhrases: string[]; removedPhrases: string[]; changedPhrases: string[]; addedScenes: string[]; removedScenes: string[] };

export async function diffAgainstLatest(db: Tx, pack: ScenePack): Promise<PackDiff> {
  const prev = await db.scenarioPack.findMany({ where: { packKey: pack.packId }, include: { scenarios: { include: { phrases: true } } } });
  const latest = prev.sort((a, b) => cmpVersion(b.version, a.version))[0];
  const diff: PackDiff = { previousVersion: latest?.version ?? null, addedPhrases: [], removedPhrases: [], changedPhrases: [], addedScenes: [], removedScenes: [] };
  if (!latest) return diff;
  const oldScenes = new Map(latest.scenarios.map((s) => [s.sceneKey, s]));
  const newScenes = new Set(pack.scenarios.map((s) => s.scenarioId));
  for (const s of pack.scenarios) {
    const old = oldScenes.get(s.scenarioId);
    if (!old) { diff.addedScenes.push(s.title); continue; }
    const oldP = new Map(old.phrases.map((p) => [p.phraseKey, p]));
    for (const p of s.phrases) {
      const o = oldP.get(p.phraseId);
      if (!o) diff.addedPhrases.push(p.targetText);
      else if (o.targetText !== p.targetText || o.sourceText !== p.sourceText) diff.changedPhrases.push(p.targetText);
      oldP.delete(p.phraseId);
    }
    oldP.forEach((p) => diff.removedPhrases.push(p.targetText));
  }
  latest.scenarios.forEach((s) => { if (!newScenes.has(s.sceneKey)) diff.removedScenes.push(s.title); });
  return diff;
}

export function cmpVersion(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** 新しいversionとして保存し、同じpackIdの旧versionは superseded にする（過去セッションは旧versionを参照し続ける）。 */
export async function importPack(db: Tx, pack: ScenePack, opts: { checksum: string; createdBy?: string; source?: string }) {
  await db.scenarioPack.updateMany({ where: { packKey: pack.packId, status: "active" }, data: { status: "superseded" } });
  const created = await db.scenarioPack.create({
    data: {
      packKey: pack.packId, version: pack.version, language: pack.language, supportLanguage: pack.supportLanguage,
      title: pack.title, description: pack.description, source: opts.source ?? "import", status: "active",
      checksum: opts.checksum, schemaVersion: pack.schemaVersion, createdBy: opts.createdBy,
    },
  });
  for (const s of pack.scenarios) {
    await db.scenario.create({
      data: {
        packId: created.id, sceneKey: s.scenarioId, title: s.title, category: s.category, level: s.level,
        estimatedMinutes: s.estimatedMinutes, goal: s.goal, aiRole: s.aiRole as J, facts: s.facts ?? [],
        successConditions: s.successConditions as J, rules: (s.conversationRules ?? {}) as J,
        phrases: {
          create: s.phrases.map((p, i) => ({
            phraseKey: p.phraseId, sortOrder: i, intent: p.intent, sourceText: p.sourceText, targetText: p.targetText,
            alternatives: p.alternatives ?? [], notes: p.usageNote, audioText: p.audioText ?? p.targetText, tags: p.tags ?? [],
          })),
        },
      },
    });
  }
  return created;
}
