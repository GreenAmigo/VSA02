// Keyboard scoring for scorers: M = Met, N = Not met, P = Partly met (three-point
// projects only), arrows move between requirements.

export type KeyScore = 0 | 0.5 | 1;

/** The score a key gives, or null if the key doesn't score. P only works when Partly met is switched on. */
export function scoreForKey(key: string, allowPartly = false): KeyScore | null {
  switch (key) {
    case "p":
    case "P":
      return allowPartly ? 0.5 : null;
    case "m":
    case "M":
    case "1":
      return 1;
    case "n":
    case "N":
    case "0":
      return 0;
    default:
      return null;
  }
}

/** Where a movement key goes, or null if the key doesn't move. Stops at the ends. */
export function moveForKey(key: string, current: number, total: number): number | null {
  if (total === 0) return null;
  if (key === "ArrowDown" || key === "j" || key === "J") return Math.min(current + 1, total - 1);
  if (key === "ArrowUp" || key === "k" || key === "K") return Math.max(current - 1, 0);
  return null;
}

/** The next requirement without a score after `from` (wrapping round), or null if all are scored. */
export function nextUnscoredIndex(scores: Array<KeyScore | null>, from: number): number | null {
  const total = scores.length;
  for (let step = 1; step <= total; step += 1) {
    const index = (from + step) % total;
    if (scores[index] === null) return index;
  }
  return null;
}

export function scoreWord(score: KeyScore | null) {
  return score === 1 ? "Met" : score === 0.5 ? "Partly met" : score === 0 ? "Not met" : "Not scored";
}
