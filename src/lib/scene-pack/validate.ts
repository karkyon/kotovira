import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { createHash } from "node:crypto";
import schema from "./schema.json";

export const MAX_PACK_BYTES = 1_048_576;

export type Issue = { path: string; reason: string };
export type ScenePack = {
  schemaVersion: "1.0"; packId: string; version: string; language: string; supportLanguage: string;
  title: string; description?: string; author?: string; createdAt?: string;
  scenarios: Array<{
    scenarioId: string; title: string; category: string; level: string; estimatedMinutes: number; goal: string;
    aiRole: { name: string; description: string; languageStyle: string; accent?: string };
    facts?: string[];
    successConditions: Array<{ id: string; description: string; required: boolean }>;
    conversationRules?: Record<string, unknown> & { maxTurns?: number; correctionTiming?: string; endCondition?: string; allowHints?: boolean };
    phrases: Array<{ phraseId: string; intent: string; sourceText: string; targetText: string; alternatives?: string[]; usageNote?: string; audioText?: string; tags?: string[] }>;
  }>;
};

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const check = ajv.compile(schema);

const toPath = (instancePath: string) =>
  instancePath.replace(/^\//, "").split("/").filter(Boolean)
    .map((seg) => (/^\d+$/.test(seg) ? `[${seg}]` : `.${seg}`)).join("").replace(/^\./, "") || "$";

function reasonJa(e: { keyword: string; params: Record<string, unknown>; message?: string }) {
  switch (e.keyword) {
    case "required": return { suffix: String(e.params.missingProperty), reason: "必須項目がありません" };
    case "additionalProperties": return { suffix: String(e.params.additionalProperty), reason: "定義されていない項目です" };
    case "enum": return { reason: `次のいずれかを指定してください: ${(e.params.allowedValues as string[]).join(" / ")}` };
    case "const": return { reason: `"${String(e.params.allowedValue)}" のみ対応しています` };
    case "pattern": return { reason: "形式が正しくありません" };
    case "type": return { reason: `型が違います（${String(e.params.type)}）` };
    case "minimum": case "maximum": return { reason: `値の範囲外です（${e.message}）` };
    case "minLength": case "maxLength": return { reason: `文字数が範囲外です（${e.message}）` };
    case "minItems": case "maxItems": return { reason: `件数が範囲外です（${e.message}）` };
    case "format": return { reason: `形式が正しくありません（${String(e.params.format)}）` };
    default: return { reason: e.message ?? "不正な値です" };
  }
}

const UNSAFE = /<\s*(script|iframe|object|embed|style)|javascript:|on\w+\s*=/i;

export function checksumOf(text: string) {
  return "sha256:" + createHash("sha256").update(text).digest("hex");
}

/** JSON文字列を検証する。部分取込はしないため、エラーが1件でもあれば取込不可。 */
export function validatePackText(text: string): { ok: boolean; errors: Issue[]; warnings: Issue[]; pack?: ScenePack; checksum: string } {
  const checksum = checksumOf(text);
  if (Buffer.byteLength(text, "utf8") > MAX_PACK_BYTES) return { ok: false, errors: [{ path: "(file)", reason: "ファイルが1MBを超えています" }], warnings: [], checksum };
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) {
    return { ok: false, errors: [{ path: "(file)", reason: "JSONとして読み込めません: " + (e as Error).message }], warnings: [], checksum };
  }
  return { ...validatePack(data), checksum };
}

export function validatePack(data: unknown): { ok: boolean; errors: Issue[]; warnings: Issue[]; pack?: ScenePack } {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  if (!check(data)) {
    for (const e of check.errors ?? []) {
      const r = reasonJa(e as never);
      const base = toPath(e.instancePath);
      errors.push({ path: r.suffix ? (base === "$" ? r.suffix : `${base}.${r.suffix}`) : base, reason: r.reason });
    }
  }
  if (!errors.length) {
    const pack = data as ScenePack;
    const seenScene = new Set<string>();
    pack.scenarios.forEach((s, i) => {
      if (seenScene.has(s.scenarioId)) errors.push({ path: `scenarios[${i}].scenarioId`, reason: "scenarioId が重複しています" });
      seenScene.add(s.scenarioId);
      const seen = new Set<string>();
      s.phrases.forEach((p, j) => {
        if (seen.has(p.phraseId)) errors.push({ path: `scenarios[${i}].phrases[${j}].phraseId`, reason: "phraseId が重複しています" });
        seen.add(p.phraseId);
        if (!p.audioText) warnings.push({ path: `scenarios[${i}].phrases[${j}].audioText`, reason: "未指定のため targetText を読み上げます" });
      });
      if (!s.conversationRules) warnings.push({ path: `scenarios[${i}].conversationRules`, reason: "未指定のため既定値（16ターン・終了後に訂正）を使います" });
    });
    // 内容安全チェック: HTML/スクリプトらしき文字列は拒否（表示時もエスケープするが二重に防ぐ）
    const walk = (v: unknown, path: string) => {
      if (typeof v === "string") { if (UNSAFE.test(v)) errors.push({ path, reason: "HTMLやスクリプトと思われる文字列は使えません" }); }
      else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, path ? `${path}.${k}` : k));
    };
    walk(pack, "");
    if (!errors.length) return { ok: true, errors, warnings, pack };
  }
  return { ok: false, errors, warnings };
}
