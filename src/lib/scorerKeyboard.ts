// Keyboard scoring for scorers: M = Met, N = Not met, arrows move between requirements.

/** The score a key gives, or null if the key doesn't score. */
export function scoreForKey(key: string): 0 | 1 | null {
  switch (key) {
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
export function nextUnscoredIndex(scores: Array<0 | 1 | null>, from: number): number | null {
  const total = scores.length;
  for (let step = 1; step <= total; step += 1) {
    const index = (from + step) % total;
    if (scores[index] === null) return index;
  }
  return null;
}

export function scoreWord(score: 0 | 1 | null) {
  return score === 1 ? "Met" : score === 0 ? "Not met" : "Not scored";
}
