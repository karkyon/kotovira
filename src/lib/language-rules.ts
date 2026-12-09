/**
 * AIを使わない言語ルール（スタブAIと、AIが使えないときの予備）。
 * - paraphraseRules: よくある言い方の置き換えで別表現を作る
 * - judgeJapanese: 日本語訳の近さを文字の2-gram で測る
 */
import type { JudgeOutput, Variation } from "./ai/types";

type Rule = { re: RegExp; to: string; nuance: string; note: string };
const RULES: Rule[] = [
  { re: /^I'd like to /i, to: "Could I ", nuance: "丁寧", note: "Could I ～? は相手に許可を求める丁寧な言い方。" },
  { re: /^I'd like to /i, to: "I want to ", nuance: "カジュアル", note: "I want to はストレート。店員さん相手でも口調次第で失礼ではない。" },
  { re: /^I'd like (?!to )/i, to: "Could I get ", nuance: "ふつう", note: "注文や依頼で米国でよく使う言い方。" },
  { re: /^I'd like (?!to )/i, to: "Can I have ", nuance: "カジュアル", note: "Can I have ～? は気軽な依頼。" },
  { re: /^Could you /i, to: "Would you mind ", nuance: "丁寧", note: "Would you mind ～ing? はさらに丁寧。後ろは動詞の ing 形。" },
  { re: /^Could you /i, to: "Can you ", nuance: "カジュアル", note: "Can you ～? は親しい相手やカジュアルな場面で。" },
  { re: /^Can I /i, to: "Could I ", nuance: "丁寧", note: "Could I にすると控えめで丁寧。" },
  { re: /^Can I /i, to: "Is it OK if I ", nuance: "ふつう", note: "Is it OK if I ～? は許可を確認する言い方。" },
  { re: /^Do you have /i, to: "Have you got ", nuance: "イギリス風", note: "Have you got ～? はイギリス英語でよく使う。" },
  { re: /^Where is /i, to: "Could you tell me where ", nuance: "丁寧", note: "間接疑問文。後ろは where + 主語 + is の語順になる。" },
  { re: /^How much is /i, to: "How much does ", nuance: "ふつう", note: "How much does ～ cost? でも同じ意味。" },
  { re: /^Thank you\b/i, to: "Thanks", nuance: "カジュアル", note: "Thanks は気軽なお礼。" },
  { re: /^Thank you\b/i, to: "I really appreciate it", nuance: "丁寧", note: "感謝を強めに伝える言い方。" },
  { re: /^I have a reservation\b/i, to: "I booked a room", nuance: "ふつう", note: "book は「予約する」。" },
  { re: /^I'm looking for /i, to: "I'm trying to find ", nuance: "ふつう", note: "探している、をやわらかく言う。" },
  { re: /^Is there /i, to: "Do you have ", nuance: "ふつう", note: "お店や施設に「ありますか」と聞くときは Do you have も自然。" },
];

function fixWouldYouMind(text: string) {
  // Would you mind + 動詞の原形 → ing 形（簡易）
  return text.replace(/^Would you mind (\w+)/i, (_m, v: string) => {
    const ing = /e$/.test(v) && !/ee$/.test(v) ? v.slice(0, -1) + "ing" : v + "ing";
    return `Would you mind ${ing}`;
  });
}
function fixHowMuch(text: string) {
  if (/^How much does /i.test(text)) return text.replace(/\?$/, "").replace(/\.$/, "") + " cost?";
  return text;
}
function fixIndirect(text: string) {
  // Could you tell me where the X? → Could you tell me where the X is?
  if (/^Could you tell me where /i.test(text)) return text.replace(/\?$/, "") .replace(/\s*$/, " is?");
  return text;
}

export function paraphraseRules(english: string, known: string[] = []): Variation[] {
  const seen = new Set([english, ...known].map((x) => x.toLowerCase().replace(/[.?!]+$/, "")));
  const out: Variation[] = [];
  for (const r of RULES) {
    if (!r.re.test(english)) continue;
    let t = english.replace(r.re, r.to);
    t = fixIndirect(fixHowMuch(fixWouldYouMind(t)));
    if (r.to.startsWith("Could I") || r.to.startsWith("Can I") || r.to.startsWith("Is it OK") || r.to.startsWith("Have you") || r.to.startsWith("Do you") || r.to.startsWith("Would you") || r.to.startsWith("Can you")) t = t.replace(/[.!]$/, "") .replace(/\??$/, "?");
    const key = t.toLowerCase().replace(/[.?!]+$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ text: t, nuance: r.nuance, note: r.note });
    if (out.length >= 4) break;
  }
  return out;
}

const normJa = (s: string) => s.replace(/[\s、。！？!?,.「」『』（）()・ー〜~]/g, "").replace(/です|ます|でした|ました|ください|下さい/g, "");
function bigrams(s: string) { const a: string[] = []; for (let i = 0; i < s.length - 1; i++) a.push(s.slice(i, i + 2)); return a.length ? a : [s]; }

/** 日本語訳の近さ（0〜100）。言い回しの違いには弱いので、AIが使えないときの予備 */
export function judgeJapanese(reference: string, answer: string): JudgeOutput {
  const a = bigrams(normJa(reference)), b = bigrams(normJa(answer));
  if (!normJa(answer)) return { score: 0, verdict: "retry", comment: "答えが空です。" };
  const pool = [...a];
  let hit = 0;
  for (const x of b) { const k = pool.indexOf(x); if (k >= 0) { hit++; pool.splice(k, 1); } }
  const score = Math.round((2 * hit / (a.length + b.length)) * 100);
  const verdict = score >= 60 ? "perfect" : score >= 30 ? "understood" : "retry";
  return { score, verdict, comment: verdict === "retry" ? "意味が少し違うようです。お手本の訳と見比べてみましょう。" : verdict === "understood" ? "大意はつかめています。" : "よく聞き取れています。" };
}
