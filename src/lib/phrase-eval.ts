/** 文字起こし結果とお手本の比較（発音評価ではない）。 */
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);

export function compareText(said: string, target: string) {
  const a = norm(said), b = norm(target);
  // LCS で一致語を求める
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const tokens: Array<{ w: string; missing: boolean }> = [];
  let i = 0, j = 0;
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) { tokens.push({ w: b[j], missing: false }); i++; j++; }
    else if (i < a.length && dp[i + 1][j] >= dp[i][j + 1]) i++;
    else { tokens.push({ w: b[j], missing: true }); j++; }
  }
  const lcs = dp[0][0];
  const score = b.length ? Math.round((2 * lcs / (a.length + b.length)) * 100) : 0;
  const verdict = score >= 90 ? "perfect" : score >= 60 ? "understood" : "retry";
  return { score, verdict, missing: tokens.filter((t) => t.missing).map((t) => t.w), targetTokens: tokens };
}

export function bestMatch(said: string, target: string, alternatives: string[]) {
  return [target, ...alternatives].map((t) => ({ t, r: compareText(said, t) })).sort((x, y) => y.r.score - x.r.score)[0];
}
