import { readFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";

/**
 * 英和辞書（EJDict-hand、パブリックドメイン CC0）をサーバー内で引く。外部APIは使わない。
 * 初回だけ gzip を展開してメモリに載せる（約4MB）。
 */
let dict: Map<string, string> | null = null;

function dataPath() {
  const candidates = [process.env.DICT_PATH, join(process.cwd(), "data/ejdict.tsv.gz"), join(process.cwd(), "../../data/ejdict.tsv.gz")].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p)) ?? candidates[candidates.length - 1];
}

export function loadDict(): Map<string, string> {
  if (dict) return dict;
  const text = gunzipSync(readFileSync(dataPath())).toString("utf8");
  const m = new Map<string, string>();
  for (const line of text.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab <= 0) continue;
    const meaning = line.slice(tab + 1).trim();
    for (const k of line.slice(0, tab).split(",")) {
      const key = k.trim().toLowerCase();
      if (!key) continue;
      const prev = m.get(key);
      m.set(key, prev ? `${prev} / ${meaning}` : meaning);
    }
  }
  dict = m;
  return m;
}

const IRREGULAR: Record<string, string> = {
  am: "be", is: "be", are: "be", was: "be", were: "be", been: "be", being: "be",
  has: "have", had: "have", does: "do", did: "do", done: "do", went: "go", gone: "go", got: "get", gotten: "get",
  made: "make", took: "take", taken: "take", came: "come", saw: "see", seen: "see", gave: "give", given: "give",
  found: "find", left: "leave", felt: "feel", kept: "keep", brought: "bring", bought: "buy", thought: "think",
  told: "tell", said: "say", paid: "pay", sent: "send", spent: "spend", lost: "lose", met: "meet", ran: "run",
  ate: "eat", eaten: "eat", wrote: "write", written: "write", spoke: "speak", spoken: "speak", knew: "know", known: "know",
  could: "can", would: "will", children: "child", people: "person", men: "man", women: "woman", feet: "foot", teeth: "tooth",
  better: "good", best: "good", worse: "bad", worst: "bad",
};

/** 活用形を辞書の見出し語の候補に戻す（簡易ルール） */
export function lemmaCandidates(raw: string, opts: { exists?: (w: string) => boolean } = {}): string[] {
  const w = raw.toLowerCase().replace(/[’]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
  if (!w) return [];
  const out = [w];
  const add = (x: string) => { if (x.length > 1 && !out.includes(x)) out.push(x); };
  // 見出し語そのものがある語（evening, morning, corner など）は、-ing/-er/-est/-ly を外した別語を候補にしない
  const exact = opts.exists?.(w) ?? false;
  if (IRREGULAR[w]) add(IRREGULAR[w]);
  const base = w.replace(/'(s|d|ll|re|ve|m)$/, "").replace(/n't$/, "");
  if (base !== w) { add(base); if (w.endsWith("n't")) add(base === "wo" ? "will" : base === "ca" ? "can" : base); }
  if (/ies$/.test(w)) add(w.replace(/ies$/, "y"));
  if (/ied$/.test(w)) add(w.replace(/ied$/, "y"));
  if (/(s|x|z|ch|sh)es$/.test(w)) add(w.replace(/es$/, ""));
  if (/s$/.test(w) && !/ss$/.test(w)) add(w.replace(/s$/, ""));
  if (/ed$/.test(w)) { add(w.replace(/ed$/, "")); add(w.replace(/d$/, "")); if (/([b-df-hj-np-tv-z])\1ed$/.test(w)) add(w.replace(/([b-df-hj-np-tv-z])\1ed$/, "$1")); }
  if (/ing$/.test(w)) { if (!exact) add(w.replace(/ing$/, "")); add(w.replace(/ing$/, "e")); if (/([b-df-hj-np-tv-z])\1ing$/.test(w)) add(w.replace(/([b-df-hj-np-tv-z])\1ing$/, "$1")); }
  if (/er$/.test(w) && !exact) { add(w.replace(/er$/, "")); add(w.replace(/r$/, "")); }
  if (/est$/.test(w) && !exact) { add(w.replace(/est$/, "")); add(w.replace(/st$/, "")); }
  if (/ly$/.test(w) && !exact) { add(w.replace(/ly$/, "")); add(w.replace(/ily$/, "y")); }
  return out;
}

export type DictEntry = { word: string; headword: string; senses: string[]; inflection?: string };

/** 辞書の訳語を表示用に整える（『』を外し、最大 maxSenses 件） */
export function formatSenses(meaning: string, maxSenses = 5): string[] {
  return meaning.split(" / ").map((s) => s.replace(/[『』]/g, "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, maxSenses);
}

/** 単語を引く。完全一致と原形の両方が辞書にあれば両方返す（例: checked → 「チェックの」と check の意味）。最大2件 */
export function lookup(raw: string): DictEntry[] {
  const d = loadDict();
  const out: DictEntry[] = [];
  const lower = raw.toLowerCase();
  for (const c of lemmaCandidates(raw, { exists: (x) => d.has(x) })) {
    if (out.length >= 2) break;
    const m = d.get(c);
    if (!m) continue;
    // 「goの過去」のような参照だけの項目は見出し語の意味を付ける
    const ref = m.match(/^([a-z]+)の(過去|過去分詞|複数|現在分詞|比較級|最上級|三人称)/);
    const e: DictEntry = ref && d.get(ref[1])
      ? { word: raw, headword: ref[1], senses: formatSenses(d.get(ref[1])!), inflection: formatSenses(m)[0] }
      : { word: raw, headword: c, senses: formatSenses(m), inflection: c !== lower ? `${lower} は ${c} の変化形` : undefined };
    if (!out.some((x) => x.headword === e.headword)) out.push(e);
  }
  return out;
}
