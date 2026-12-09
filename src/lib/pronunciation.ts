/**
 * くだけた発音（つながる音・消える音・変わる音）の注意点を、英文からルールで取り出す。
 * AI を使わないので費用ゼロ・即時・毎回同じ結果。ブラウザでもサーバーでも動く。
 *
 * 例: "Could you check in for me?" →
 *   could you → クッジュ（d + y が「ジュ」に変わる）
 *   check in  → チェッキン（k と i がつながる）
 *   for       → ファ（弱く短く）
 */
export type PronKind = "reduction" | "linking" | "flap" | "elision" | "assimilation" | "gemination" | "h-drop" | "weak" | "silent";
export type PronNote = { span: string; kind: PronKind; label: string; sounds: string; tip: string; start: number; end: number };

export const KIND_LABEL: Record<PronKind, string> = {
  reduction: "くずれる", linking: "つながる", flap: "ラ行っぽくなる", elision: "消える", assimilation: "変わる",
  gemination: "1回だけ", "h-drop": "h が落ちる", weak: "弱く読む", silent: "書いてあるのに読まない",
};

type Chunk = { words: string[]; sounds: string; kind: PronKind; tip: string };
// よく出るかたまり。カタカナは目安（実際の音に一番近い書き方）
const CHUNKS: Chunk[] = [
  { words: ["going", "to"], sounds: "ガナ／ゴナ（gonna）", kind: "reduction", tip: "会話では going to が gonna にくずれます。予定を言うときによく出ます。" },
  { words: ["want", "to"], sounds: "ワナ（wanna）", kind: "reduction", tip: "want to は wanna。t が2つとも弱くなり、ほぼ聞こえません。" },
  { words: ["wants", "to"], sounds: "ワンツタ", kind: "reduction", tip: "to は「タ」程度に弱くなります。" },
  { words: ["have", "to"], sounds: "ハフタ", kind: "assimilation", tip: "have to の v は、後ろの t につられて f の音（ハフタ）になります。" },
  { words: ["has", "to"], sounds: "ハスタ", kind: "assimilation", tip: "has to の s は濁らず「ハスタ」。" },
  { words: ["got", "to"], sounds: "ガダ（gotta）", kind: "reduction", tip: "got to は gotta（ガダ）。「〜しなきゃ」の意味でよく使います。" },
  { words: ["let", "me"], sounds: "レミー（lemme）", kind: "reduction", tip: "let の t が消えて lemme。" },
  { words: ["give", "me"], sounds: "ギミー（gimme）", kind: "reduction", tip: "give の v が消えて gimme。" },
  { words: ["kind", "of"], sounds: "カインダ（kinda）", kind: "reduction", tip: "of は「ア」程度で前とつながります。" },
  { words: ["sort", "of"], sounds: "ソーダ（sorta）", kind: "reduction", tip: "t がラ行（d）っぽくなり、of は「ア」。" },
  { words: ["a", "lot", "of"], sounds: "アラダ", kind: "reduction", tip: "lot の t がラ行（d）っぽくなり、of とつながって「アラダ」。" },
  { words: ["out", "of"], sounds: "アウダ", kind: "reduction", tip: "t が d っぽくなり of とつながります。" },
  { words: ["a", "couple", "of"], sounds: "アカプラ", kind: "reduction", tip: "of がほぼ消えて「アカプラ」。" },
  { words: ["what", "do", "you"], sounds: "ワダヤ／ワルユ", kind: "reduction", tip: "3語がまとめて「ワダヤ」。聞き取りでは「ワダ…」が聞こえたら What do you を疑います。" },
  { words: ["what", "are", "you"], sounds: "ワダヤ", kind: "reduction", tip: "What are you も「ワダヤ」になります。" },
  { words: ["did", "you"], sounds: "ディジュ", kind: "assimilation", tip: "d + you で「ジュ」に変わります。" },
  { words: ["would", "you"], sounds: "ウッジュ", kind: "assimilation", tip: "d + you で「ジュ」。丁寧な依頼の決まり文句です。" },
  { words: ["could", "you"], sounds: "クッジュ", kind: "assimilation", tip: "d + you で「ジュ」。「クッドユー」とは言いません。" },
  { words: ["should", "you"], sounds: "シュッジュ", kind: "assimilation", tip: "d + you で「ジュ」。" },
  { words: ["don't", "you"], sounds: "ドンチュ", kind: "assimilation", tip: "t + you で「チュ」に変わります。" },
  { words: ["won't", "you"], sounds: "ウォンチュ", kind: "assimilation", tip: "t + you で「チュ」。" },
  { words: ["can't", "you"], sounds: "キャンチュ", kind: "assimilation", tip: "t + you で「チュ」。" },
  { words: ["thank", "you"], sounds: "サンキュー", kind: "linking", tip: "k と you がつながって「キュー」。" },
  { words: ["check", "in"], sounds: "チェッキン", kind: "linking", tip: "k と in がつながって1語のように聞こえます。" },
  { words: ["check", "out"], sounds: "チェッカウ(ト)", kind: "linking", tip: "k と out がつながり、最後の t はほぼ聞こえません。" },
  { words: ["pick", "up"], sounds: "ピカップ", kind: "linking", tip: "k と up がつながります。" },
  { words: ["pick", "it", "up"], sounds: "ピキラップ", kind: "flap", tip: "3語がつながり、it の t はラ行っぽく。" },
  { words: ["fill", "out"], sounds: "フィラウ(ト)", kind: "linking", tip: "l と out がつながります。書類に記入するときの言い方。" },
  { words: ["find", "out"], sounds: "ファインダウ(ト)", kind: "linking", tip: "d と out がつながります。" },
  { words: ["get", "it"], sounds: "ゲリッ(ト)", kind: "flap", tip: "t がラ行っぽくなり、最後の t は止めるだけ。" },
  { words: ["got", "it"], sounds: "ガリッ(ト)", kind: "flap", tip: "t がラ行っぽくなり「ガリッ」。" },
  { words: ["put", "it"], sounds: "プリッ(ト)", kind: "flap", tip: "t がラ行っぽくなります。" },
  { words: ["not", "at", "all"], sounds: "ナラロー", kind: "flap", tip: "t が2回ともラ行っぽくなり、3語がつながって「ナラロー」。" },
  { words: ["how", "about"], sounds: "ハウバウ(ト)", kind: "linking", tip: "about の a が弱くなり「ハウバウ」。" },
  { words: ["what", "about"], sounds: "ワラバウ(ト)", kind: "flap", tip: "what の t がラ行っぽくなり about とつながります。" },
  { words: ["i'd", "like", "to"], sounds: "アイライクタ", kind: "elision", tip: "I'd の d はほぼ聞こえず、to は「タ」程度。" },
  { words: ["i'd", "like"], sounds: "アイ(ド)ライク", kind: "elision", tip: "I'd の d はほとんど聞こえません。I like と聞き間違えやすいので注意。" },
  { words: ["can", "i"], sounds: "キャナイ", kind: "linking", tip: "n と I がつながって「キャナイ」。" },
  { words: ["could", "i"], sounds: "クダイ", kind: "linking", tip: "d と I がつながって「クダイ」。" },
  { words: ["is", "there"], sounds: "イゼア", kind: "assimilation", tip: "s と th がまざり、th はほとんど聞こえません。" },
  { words: ["is", "it"], sounds: "イズィッ(ト)", kind: "linking", tip: "z と it がつながります。" },
  { words: ["an", "hour"], sounds: "アナワー", kind: "linking", tip: "hour の h は読まないので、an とつながって「アナワー」。" },
  { words: ["last", "night"], sounds: "ラスナイ(ト)", kind: "elision", tip: "last の t は消えます。" },
  { words: ["next", "to"], sounds: "ネクストゥ", kind: "gemination", tip: "t が続くので1回だけ。" },
  { words: ["need", "to"], sounds: "ニートゥ", kind: "gemination", tip: "d と t が続くので、d は止めるだけで t を1回発音します。" },
  { words: ["take", "a"], sounds: "テイカ", kind: "linking", tip: "k と a がつながります。" },
  { words: ["this", "is"], sounds: "ディスィズ", kind: "linking", tip: "s と is がつながります。" },
];

const WEAK: Record<string, string> = {
  to: "タ／トゥ", for: "ファ", of: "ア(ヴ)", and: "ン／アン", can: "クン", the: "ザ", at: "アッ", from: "フラム",
  them: "アム", are: "ア", was: "ワズ", were: "ワ", some: "スム", than: "ザン", or: "ア", your: "ヤ", you: "ヤ／ユ",
};
const SILENT: Record<string, string> = {
  hour: "h", honest: "h", honor: "h", know: "k", knife: "k", knee: "k", knock: "k", write: "w", wrong: "w", wrap: "w",
  listen: "t", castle: "t", often: "t（読む人もいます）", whistle: "t", receipt: "p", island: "s", comb: "b", climb: "b", lamb: "b",
  doubt: "b", debt: "b", sign: "g", foreign: "g", design: "g", answer: "w", wednesday: "d（最初の d）", half: "l", calm: "l",
  talk: "l", walk: "l", could: "l", would: "l", should: "l", salmon: "l", almond: "l", iron: "r（イギリス）", suite: "（スウィート と読む）",
  muscle: "c", scissors: "c", guest: "u", guide: "u", build: "u", biscuit: "u", vegetable: "2つ目の e（ベジタブル）", chocolate: "2つ目の o（チョクレット）",
  comfortable: "for の o（カンフタブル）", interesting: "最初の e（イントレスティング）", every: "2つ目の e（エヴリ）", business: "i（ビズネス）",
};

const VOWEL_START_EXCEPT = /^(u(ni|se|su|ro|ti|ten|kul)|one|once|eu|ew)/;
const SILENT_H = /^(hour|honest|honor|honour|heir)/;
const isVowelStart = (w: string) => (/^[aeiou]/.test(w) && !VOWEL_START_EXCEPT.test(w)) || SILENT_H.test(w);
/** 語末の音が子音か（綴りからの近似。make のような語末の e は読まない） */
function endsConsonant(w: string) {
  if (/[^aeiou]e$/.test(w) && w.length > 2 && !/(the|be|me|he|she|we)$/.test(w)) return true;
  if (/(ay|ey|oy|uy|ow|aw|ew)$/.test(w)) return false;
  return /[bcdfgjklmnpqrstvxz]$/.test(w.replace(/'(s|d|t|ll|re|ve|m)$/, (m) => m.slice(-1)));
}
const lastCons = (w: string) => { const x = w.replace(/e$/, "").replace(/'/g, ""); return x.slice(-1); };
const firstCons = (w: string) => (w.startsWith("th") ? "θ" : w[0]);
const PAIRS: Record<string, string> = { t: "d", d: "t", p: "b", b: "p", k: "g", g: "k", s: "z", z: "s" };

function tokenize(sentence: string) {
  const out: Array<{ raw: string; w: string; start: number; end: number }> = [];
  const re = /[A-Za-z][A-Za-z'’-]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sentence))) out.push({ raw: m[0], w: m[0].toLowerCase().replace(/’/g, "'"), start: m.index, end: m.index + m[0].length });
  return out;
}

export function connectedSpeech(sentence: string, opts: { accent?: string; max?: number } = {}): PronNote[] {
  const us = (opts.accent ?? "en-US") === "en-US";
  const toks = tokenize(sentence);
  const used = new Set<number>();
  const notes: PronNote[] = [];
  const add = (i: number, j: number, kind: PronKind, sounds: string, tip: string) => {
    notes.push({ span: sentence.slice(toks[i].start, toks[j].end), kind, label: KIND_LABEL[kind], sounds, tip, start: toks[i].start, end: toks[j].end });
  };
  // 1) よく出るかたまり（長いものから）
  const chunks = [...CHUNKS].sort((a, b) => b.words.length - a.words.length);
  for (let i = 0; i < toks.length; i++) {
    for (const c of chunks) {
      if (c.kind === "flap" && !us) continue;
      if (c.words.every((w, k) => toks[i + k]?.w === w) && c.words.every((_, k) => !used.has(i + k))) {
        add(i, i + c.words.length - 1, c.kind, c.sounds, c.tip);
        c.words.forEach((_, k) => used.add(i + k));
        break;
      }
    }
  }
  // 2) 2語のあいだのルール
  for (let i = 0; i + 1 < toks.length; i++) {
    if (used.has(i) || used.has(i + 1)) continue;
    const a = toks[i].w, b = toks[i + 1].w;
    // 間に句読点があれば区切る
    if (/[,.;:!?]/.test(sentence.slice(toks[i].end, toks[i + 1].start))) continue;
    const pair = `${toks[i].raw} ${toks[i + 1].raw}`;
    if (/[td]$/.test(a) && /^(you|your|you're|yet|year)$/.test(b)) {
      const s = a.endsWith("t") ? "チュ" : "ジュ";
      add(i, i + 1, "assimilation", `${toks[i].raw}‿${b}（〜${s}）`, `${a.slice(-1)} + ${b} で「${s}」の音に変わります。`); continue;
    }
    if (/[sz]e?$/.test(a) && /^(you|your|you're|yet|year)$/.test(b)) {
      add(i, i + 1, "assimilation", `${toks[i].raw}‿${b}（〜シュ）`, `s + ${b} で「シュ」に近い音になります。`); continue;
    }
    if (i > 0 && /^(him|her|his|have|has|had)$/.test(b) && endsConsonant(a)) {
      add(i, i + 1, "h-drop", `${toks[i].raw}‿${b.slice(1)}`, `${b} の h が落ちて、前の語とつながります（例: tell him →「テリム」）。`); continue;
    }
    if (us && /[aeiour]t$/.test(a) && isVowelStart(b)) {
      add(i, i + 1, "flap", `${toks[i].raw.replace(/t$/, "d")}‿${b}`, "（アメリカ英語）t が母音にはさまれて、軽いラ行（d）のような音になります。"); continue;
    }
    if (endsConsonant(a) && isVowelStart(b)) {
      add(i, i + 1, "linking", `${toks[i].raw}‿${b}`, "前の語の最後の子音と次の語の母音がつながって、1語のように聞こえます。"); continue;
    }
    const la = lastCons(a), fb = firstCons(b);
    if (endsConsonant(a) && /[bcdfgklmnprstvz]/.test(fb) && (la === fb || PAIRS[la] === fb)) {
      add(i, i + 1, "gemination", pair, `同じ（似た）子音が続くので、前の ${la} は止めるだけで1回分にまとめます。`); continue;
    }
    if (/[^aeiou][td]$/.test(a) && /^[bcdfghjklmnpqrstvwxyz]/.test(b) && !/^(h)/.test(b)) {
      add(i, i + 1, "elision", `${toks[i].raw.replace(/[td]$/, "")}(${a.slice(-1)}) ${b}`, `子音にはさまれた最後の ${a.slice(-1)} はほとんど発音されません。`); continue;
    }
  }
  // 3) 語の中のラ行化・nt の t 落ち（アメリカ英語）
  if (us) toks.forEach((t, i) => {
    if (used.has(i)) return;
    if (/[aeiour]tt?(er|y|le|ing|ed|ie|a|o)$/.test(t.w) && !/^(at|it|out)/.test(t.w) && t.w.length > 4) {
      notes.push({ span: t.raw, kind: "flap", label: KIND_LABEL.flap, sounds: t.raw.replace(/tt?(?=(er|y|le|ing|ed|ie|a|o)$)/, "d"), tip: "（アメリカ英語）母音にはさまれた t は軽いラ行（d）のような音になります（water →「ワラー」）。", start: t.start, end: t.end });
    } else if (/[aeiou]nt(er|y|ing|ed|ernet)$/.test(t.w)) {
      notes.push({ span: t.raw, kind: "elision", label: KIND_LABEL.elision, sounds: t.raw.replace(/nt/, "n"), tip: "（アメリカ英語）nt の t が消えて n だけになります（twenty →「トゥエニー」）。", start: t.start, end: t.end });
    }
  });
  // 4) 読まない文字
  toks.forEach((t, i) => {
    const s = !used.has(i) && SILENT[t.w.replace(/'s$/, "")];
    if (s) notes.push({ span: t.raw, kind: "silent", label: KIND_LABEL.silent, sounds: t.raw, tip: `${s} は読みません。`, start: t.start, end: t.end });
  });
  // 5) 弱く読む語（まとめて1件）
  const weak = toks.filter((t, i) => WEAK[t.w] && !used.has(i) && i < toks.length - 1);
  const uniq = [...new Map(weak.map((t) => [t.w, t])).values()];
  if (uniq.length) {
    notes.push({ span: uniq.map((t) => t.raw).join("・"), kind: "weak", label: KIND_LABEL.weak, sounds: uniq.map((t) => `${t.w}（${WEAK[t.w]}）`).join("　"), tip: "文の中の機能語は、弱く短く読まれます。カタカナの音を目安に、聞き逃さないようにしましょう。", start: uniq[0].start, end: uniq[0].end });
  }
  return notes.sort((x, y) => x.start - y.start).slice(0, opts.max ?? 10);
}
