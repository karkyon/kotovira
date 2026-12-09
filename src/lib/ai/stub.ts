import type { ConverseInput, ConverseOutput, ExplainInput, JudgeInput, LlmProvider, ParaphraseInput, ReviewInput, ReviewOutput, SttProvider, Usage, Variant, ScenarioCtx } from "./types";
import { judgeJapanese, paraphraseRules } from "../language-rules";
import { lookup } from "../dictionary";
import { GREETINGS, KB, SCENE_GREETINGS, TWISTS, parseNumber, type SlotKb } from "./stub-kb";

const usage = (operation: string, i: number, o: number): Usage => ({ provider: "stub", model: "stub-1", operation, inputUnits: i, outputUnits: o, costUsd: 0.0002 });

export function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function makeVariant(scenario: ScenarioCtx, seed = Math.floor(Math.random() * 1e9)): Variant {
  const r = rng(seed);
  const req = scenario.successConditions.map((c) => c.id).filter((id) => !KB[id]?.final);
  // 名前は最初に聞くことが多いが、毎回同じ順にならないよう2番目以降を入れ替える
  const [first, ...rest] = req;
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const finals = scenario.successConditions.map((c) => c.id).filter((id) => KB[id]?.final);
  return { seed, order: [first, ...rest, ...finals].filter(Boolean), greeting: Math.floor(r() * 3), twist: r() > 0.35 };
}

const kbFor = (id: string, description: string): SlotKb =>
  KB[id] ?? { q: [[`Could you tell me: ${description}?`, description]], detect: /\w{2,}/, hint: description, suggestion: "" };

function pickQ(kb: SlotKb, seed: number, salt: number): [string, string] {
  return kb.q[(seed + salt) % kb.q.length];
}

export class StubLlm implements LlmProvider {
  readonly name = "stub";

  async converse(input: ConverseInput): Promise<{ output: ConverseOutput; usage: Usage }> {
    const { scenario, variant, kind } = input;
    const state = { achieved: { ...input.state.achieved }, asking: input.state.asking ?? null, pendingConfirm: input.state.pendingConfirm ?? null, extras: { ...(input.state.extras ?? {}) }, twistDone: input.state.twistDone ?? false };
    const conds = new Map(scenario.successConditions.map((c) => [c.id, c]));
    const flags: string[] = [];
    let ack: [string, string] | null = null;

    const nextUnmet = () => variant.order.find((id) => !state.achieved[id] && !KB[id]?.final && conds.has(id)) ?? null;

    if (kind === "start") {
      const g = (SCENE_GREETINGS[scenario.sceneKey] ?? GREETINGS)[variant.greeting % (SCENE_GREETINGS[scenario.sceneKey] ?? GREETINGS).length];
      state.asking = null;
      return { output: this.out(g, state, "greet", false, nextUnmet(), scenario), usage: usage("converse", 50, g[0].length) };
    }

    if (kind === "repeat") {
      const id = state.asking;
      const last = [...input.history].reverse().find((t) => t.speaker === "ai")?.text ?? "";
      if (id && conds.has(id)) {
        const kb = kbFor(id, conds.get(id)!.description);
        const q = pickQ(kb, variant.seed, 1 + input.history.length);
        return { output: this.out([`Sure. ${q[0]}`, `もちろんです。${q[1]}`], state, "repeat_" + id, false, id, scenario), usage: usage("converse", 40, q[0].length) };
      }
      return { output: this.out([`Of course. ${last}`, "もちろんです。もう一度言いますね。"], state, "repeat", false, null, scenario), usage: usage("converse", 40, last.length) };
    }

    const u = input.userUtterance.trim();
    // 確認待ち（人数・泊数の食い違い）
    if (state.pendingConfirm) {
      const id = state.pendingConfirm;
      const kb = kbFor(id, conds.get(id)?.description ?? id);
      const n = parseNumber(u);
      if (/\b(yes|right|correct|that's right|yeah)\b/i.test(u) || (kb.expectNumber && n === kb.expectNumber)) {
        state.achieved[id] = true; state.pendingConfirm = null; ack = ["Great, thank you for confirming.", "ご確認ありがとうございます。"];
      } else if (/\b(no|actually)\b/i.test(u) && n && n !== kb.expectNumber) {
        state.achieved[id] = true; state.pendingConfirm = null; state.extras![id] = String(n);
        ack = [`No problem, I've updated it to ${n} ${kb.numberNoun}.`, `承知しました。${n}に変更しました。`]; flags.push("changed_booking");
      }
    }

    // 回答から成功条件を検出（聞いていない項目でも答えていれば達成にする）
    let understood = !!ack;
    for (const id of variant.order) {
      if (state.achieved[id] || KB[id]?.final || !conds.has(id) || state.pendingConfirm === id) continue;
      const kb = kbFor(id, conds.get(id)!.description);
      const isAsked = state.asking === id;
      const m = u.match(kb.detect);
      if (!m) continue;
      // 一般的な語（yes など）は、その項目を聞いているときだけ採用
      if (!isAsked && /^(yes|that's right|correct|to|please|you|your|time|when|go|will|i'?m)$/i.test(m[0])) continue;
      if (kb.expectNumber && (isAsked || /\d|one|two|three|four|five/i.test(u))) {
        const n = parseNumber(u);
        if (n === null && !isAsked) continue;
        if (n !== null && n !== kb.expectNumber) {
          state.pendingConfirm = id; understood = true;
          ack = [`Oh, I have ${kb.expectNumber} ${kb.numberNoun} on the booking. Did you say ${n}?`, `ご予約では${kb.expectNumber}となっていますが、${n}でしょうか？`];
          flags.push("mismatch_" + id);
          break;
        }
      }
      state.achieved[id] = true; understood = true;
      if (kb.ack && !ack) ack = kb.ack(m, u);
      if (/\b(two|three|four|five|\d+) (night|guest|person|ticket|day|bag)\b/i.test(u)) flags.push("plural_missing");
    }

    if (state.pendingConfirm) {
      return { output: this.out(ack!, state, "confirm_" + state.pendingConfirm, false, state.pendingConfirm, scenario, flags), usage: usage("converse", 120, 80) };
    }

    // ツイスト（毎回ではない追加の展開）
    const remaining = nextUnmet();
    if (understood && !remaining && variant.twist && !state.twistDone && TWISTS[scenario.sceneKey]) {
      state.twistDone = true; state.asking = "__twist";
      const t = TWISTS[scenario.sceneKey];
      const parts: [string, string] = ack ? [`${ack[0]} ${t[0]}`, `${ack[1]}${t[1]}`] : t;
      return { output: this.out(parts, state, "twist", false, null, scenario, flags), usage: usage("converse", 120, parts[0].length) };
    }
    if (state.asking === "__twist") { understood = true; state.asking = null; if (/quiet/i.test(u)) state.extras!.request = "quiet room"; }

    // 挨拶の直後（まだ何も聞いていない）は、最初の一言をそのまま受けて質問に進む
    if (!understood && !state.asking && Object.keys(state.achieved).length === 0) understood = true;
    if (!understood && u.split(/\s+/).length < 8) {
      const id = state.asking ?? remaining;
      if (id && conds.has(id)) {
        const q = pickQ(kbFor(id, conds.get(id)!.description), variant.seed, 2 + input.history.length);
        return { output: this.out([`Sorry, I didn't quite get that. ${q[0]}`, `すみません、聞き取れませんでした。${q[1]}`], state, "clarify_" + id, false, id, scenario, ["not_understood"]), usage: usage("converse", 100, 60) };
      }
    }

    if (!remaining) {
      const finalId = variant.order.find((id) => KB[id]?.final && conds.has(id));
      if (finalId) state.achieved[finalId] = true;
      const fin = finalId ? pickQ(KB[finalId], variant.seed, 0) : (["Thank you. We're all done here.", "ありがとうございました。以上です。"] as [string, string]);
      const parts: [string, string] = ack ? [`${ack[0]} ${fin[0]}`, `${ack[1]}${fin[1]}`] : fin;
      state.asking = null;
      return { output: this.out(parts, state, "close", true, null, scenario, flags), usage: usage("converse", 120, parts[0].length) };
    }
    const kb = kbFor(remaining, conds.get(remaining)!.description);
    const q = pickQ(kb, variant.seed, Object.keys(state.achieved).length);
    state.asking = remaining;
    const parts: [string, string] = ack ? [`${ack[0]} ${q[0]}`, `${ack[1]}${q[1]}`] : q;
    return { output: this.out(parts, state, "ask_" + remaining, false, remaining, scenario, flags), usage: usage("converse", 120, parts[0].length) };
  }

  private out(t: [string, string], state: ConverseInput["state"], intent: string, end: boolean, hintFor: string | null, scenario: ScenarioCtx, flags: string[] = []): ConverseOutput {
    const cond = scenario.successConditions.find((c) => c.id === hintFor);
    const kb = hintFor ? kbFor(hintFor, cond?.description ?? hintFor) : null;
    const opening = scenario.phrases[0];
    const hints = kb ? [kb.hint] : intent === "greet" && opening ? [opening.sourceText] : [];
    const suggestion = kb?.suggestion || (intent === "greet" ? opening?.targetText : undefined);
    if (hintFor) state.asking = hintFor;
    return { replyText: t[0], replyTranslation: t[1], statePatch: state, intent, shouldEnd: end, hints, suggestion, feedbackFlags: flags };
  }

  async paraphrase(input: ParaphraseInput) {
    return { output: paraphraseRules(input.english, input.known), usage: usage("paraphrase", input.english.length, 0) };
  }
  async judgeTranslation(input: JudgeInput) {
    return { output: judgeJapanese(input.reference, input.answer), usage: usage("judge", input.answer.length, 0) };
  }
  async explainWord(input: ExplainInput) {
    const e = lookup(input.word)[0];
    return { output: { meaning: e?.senses[0] ?? "（辞書に見つかりませんでした）", note: "スタブAIのため辞書の最初の意味を表示しています。" }, usage: usage("explain", input.word.length, 0) };
  }
  async review(input: ReviewInput): Promise<{ output: ReviewOutput; usage: Usage }> {
    const { scenario, state, turns } = input;
    const userTurns = turns.filter((t) => t.speaker === "user").map((t) => t.text);
    const conditions = scenario.successConditions.map((c) => {
      const done = !!state.achieved[c.id];
      const kb = KB[c.id];
      const ev = userTurns.find((u) => kb && kb.detect.test(u)) ?? "";
      const plural = /\b(two|three|four|five|\d+) (night|guest|person|ticket|day|bag)\b/i.test(ev);
      return { id: c.id, description: c.description, status: (done ? (plural ? "partial" : "achieved") : "not_achieved") as "achieved" | "partial" | "not_achieved", evidence: ev };
    });
    const req = conditions.filter((c) => scenario.successConditions.find((s) => s.id === c.id)?.required);
    const outcome = req.every((c) => c.status !== "not_achieved") ? "achieved" : req.some((c) => c.status !== "not_achieved") ? "partial" : "not_achieved";

    const natural: ReviewOutput["natural"] = [];
    for (const u of userTurns) {
      if (natural.length >= 3) break;
      const pl = u.match(/\b(two|three|four|five|\d+) (night|guest|person|ticket|day|bag)\b/i);
      if (pl) { natural.push({ you: u, better: u.replace(pl[0], `${pl[1]} ${pl[2] === "person" ? "people" : pl[2] + "s"}`), why: "2以上は複数形です。s が抜けやすいので注意しましょう。" }); continue; }
      if (/\bI want\b/i.test(u)) { natural.push({ you: u, better: u.replace(/\bI want\b/i, "I'd like"), why: "I want より I'd like のほうが丁寧に聞こえます。" }); continue; }
      if (/^\s*(sorry,?\s*)?(again|what)\??\s*$/i.test(u)) { natural.push({ you: u, better: "Sorry, could you say that again?", why: "短すぎると少しぶっきらぼうに聞こえます。" }); continue; }
      if (/^[A-Z][a-z]+\.?$/.test(u.trim())) { natural.push({ you: u, better: `It's under the name ${u.trim().replace(/\.$/, "")}.`, why: "名前だけより文で答えると、相手が確認しやすくなります。" }); continue; }
      if (/^(yes|ok|okay)[.!]?$/i.test(u.trim())) { natural.push({ you: u, better: "Yes, that would be great, thank you.", why: "一言だけより、お礼を添えると自然です。" }); continue; }
    }
    const listening: ReviewOutput["listening"] = [];
    if (input.repeatCount > 0) {
      const idx = turns.findIndex((t, i) => t.speaker === "user" && /again|repeat|slowly/i.test(t.text) && i > 0);
      const prev = idx > 0 ? turns[idx - 1].text : turns.find((t) => t.speaker === "ai")?.text ?? "";
      listening.push({ text: prev, note: `聞き返し ${input.repeatCount}回。後半が速くて聞き取りにくかったようです。ゆっくり再生で確認しましょう。` });
    }
    const memoryCandidates: ReviewOutput["memoryCandidates"] = natural.map((n) => ({ type: "struggle" as const, content: n.better, example: n.you, tags: [scenario.sceneKey], requiresApproval: false }));
    if (outcome === "achieved" && input.hintCount === 0 && natural.length === 0) memoryCandidates.push({ type: "mastered", content: `${scenario.title}をヒントなしで完了`, tags: [scenario.sceneKey], requiresApproval: false });
    const achievedN = conditions.filter((c) => c.status !== "not_achieved").length;
    const summary = `${scenario.title}：ゴール ${achievedN}/${conditions.length} 達成。` + (natural.length ? `改善点は${natural.length}件（${natural.map((n) => n.better).join(" / ")}）。` : "大きな改善点はありません。") + (input.repeatCount ? `聞き返し${input.repeatCount}回。` : "");
    const nextPractice = natural.map((n) => n.better).slice(0, 3);
    return { output: { outcome, conditions, summary, natural, listening, memoryCandidates, nextPractice }, usage: usage("review", 400, 300) };
  }
}

export class StubStt implements SttProvider {
  readonly name = "stub";
  async transcribe(input: { audio: Buffer; mimeType: string; language: string; durationSec: number; expectedText?: string }) {
    // 開発・テスト用: 音声は解析しない。期待文があればそれを、なければ定型文を返す（必ず確認画面で修正できる）
    const text = input.expectedText?.trim() || "I'd like to check in, please.";
    return { text, confidence: 0.62, usage: { ...usage("transcribe", input.durationSec, 0), costUsd: 0.0001 } };
  }
}
