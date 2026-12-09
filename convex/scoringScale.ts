// The scoring scale a project uses.
// - "met-not-met" (the default): Not met = 0, Met = 1. Several scorers' average is
//   turned into a verdict: Met when half or more said Met.
// - "three-point" (switched on per project): adds Partly met = 0.5, which always needs
//   a comment. Several scorers' values are averaged and the average itself counts,
//   e.g. Met + Partly met + Not met on a Must = 0.5 x 9 = 4.5 points.
import { v } from "convex/values";

export type ScoreValue = 0 | 0.5 | 1;
export type ScoringScale = "met-not-met" | "three-point";

export const scoreValueValidator = v.union(v.literal(0), v.literal(0.5), v.literal(1));
export const scoringScaleValidator = v.union(v.literal("met-not-met"), v.literal("three-point"));

export const PARTLY_MET_COMMENT_REQUIRED = "Add a comment explaining why this is only partly met.";
export const PARTLY_MET_NOT_ENABLED = "Partly met isn't switched on for this project.";

export function projectScoringScale(project: { scoringScale?: ScoringScale | null } | null | undefined): ScoringScale {
  return project?.scoringScale === "three-point" ? "three-point" : "met-not-met";
}

/** Server rule for every score that is saved: Partly met only where switched on, and only with a comment. */
export function assertScoreAllowed(
  project: { scoringScale?: ScoringScale | null },
  score: ScoreValue,
  comment: string | null | undefined,
) {
  if (score !== 0.5) return;
  if (projectScoringScale(project) !== "three-point") throw new Error(PARTLY_MET_NOT_ENABLED);
  if (!comment || !comment.trim()) throw new Error(PARTLY_MET_COMMENT_REQUIRED);
}

export function scoreWord(score: ScoreValue | null | undefined) {
  if (score === 1) return "Met";
  if (score === 0.5) return "Partly met";
  if (score === 0) return "Not met";
  return "Not scored";
}

/**
 * Words for the scorers' combined result on one requirement: a verdict (0 or 1)
 * on Met / Not met projects, or an average on three-point projects.
 */
export function describeScorerValue(value: number | null | undefined) {
  if (value === null || value === undefined) return "Not scored";
  if (value === 1) return "Met";
  if (value === 0.5) return "Partly met";
  if (value === 0) return "Not met";
  return `Average ${(Math.round(value * 100) / 100).toFixed(2)}`;
}
