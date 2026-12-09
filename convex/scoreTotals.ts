// Shared scoring maths for the vendor comparison grid and the project dashboard.
// Pure functions only (no database access), so every total is computed one way
// and can be proven with small hand-worked examples in scoreTotals.test.ts.

import type { ScoreValue, ScoringScale } from "./scoringScale";

export type TotalsPriority = 9 | 3 | 1 | 0;

export type TotalsRequirement = {
  requirementId: string;
  type: "user-story" | "nfr";
  priority: TotalsPriority;
  status: "active" | "withdrawn";
};

export type TotalsScorerScore = {
  requirementId: string;
  scorerKey: string;
  score: ScoreValue;
};

export type TotalsVendorAnswer = {
  requirementId: string;
  score: ScoreValue;
};

export type TotalsBreakdown = {
  requirements: number;
  nfr: number;
  combined: number;
  must: number;
  should: number;
  could: number;
};

/**
 * Musts the vendor failed or only partly met, by the final result (agreed verdict first,
 * otherwise the scorers' result). A warning only: the vendor is never disqualified.
 * - failed: result below 0.34 (Not met)
 * - partly: result from 0.34 to 0.66 (for example Partly met)
 * Unscored Musts are not counted.
 */
export type MustCheck = {
  failed: string[];
  partly: string[];
};

export type VendorTotals = {
  mustCheck: MustCheck;
  scorers: TotalsBreakdown;
  vendorSelf: TotalsBreakdown;
  coverage: {
    scorableRequirements: number;
    fullyScored: number;
    partlyScored: number;
    unscored: number;
    vendorAnswered: number;
    /** Split requirements still waiting for an agreed verdict. */
    splitUnresolved: number;
    /** Requirements decided by an agreed verdict. */
    agreed: number;
  };
};

/** Out of scope (priority 0) and withdrawn requirements never count towards totals. */
export function isScorable(requirement: TotalsRequirement): boolean {
  return requirement.status === "active" && requirement.priority !== 0;
}

/** Average of the scorers' scores (0, 0.5 or 1) for one requirement, counting each scorer once. */
export function averageScorerScore(
  scores: TotalsScorerScore[],
): { average: number | null; count: number } {
  const byScorer = new Map<string, ScoreValue>();
  for (const row of scores) byScorer.set(row.scorerKey, row.score);
  const count = byScorer.size;
  if (count === 0) return { average: null, count: 0 };
  let sum = 0;
  for (const score of byScorer.values()) sum += score;
  return { average: sum / count, count };
}

/**
 * The scorers' verdict for one requirement: Met (1) when the average is 0.5 or more,
 * Not Met (0) otherwise. A 50/50 split counts as Met.
 * e.g. 1 of 2 Met -> Met; 4 of 8 -> Met; 3 of 8 -> Not Met.
 */
export function scorerOutcome(average: number): 0 | 1 {
  return average >= 0.5 ? 1 : 0;
}

/** Split: a close call worth discussing. The bounds are inclusive. */
export const SPLIT_LOW = 0.34;
export const SPLIT_HIGH = 0.66;

/**
 * A requirement is Split when at least two scorers gave different scores and
 * their average falls between 0.34 and 0.66, e.g. 1 Met + 1 Not met (0.5),
 * or Met + Partly met + Not met (0.5). Agreeing scorers are never Split.
 */
export function isSplit(scores: TotalsScorerScore[]): boolean {
  const byScorer = new Map<string, ScoreValue>();
  for (const row of scores) byScorer.set(row.scorerKey, row.score);
  if (byScorer.size < 2) return false;
  if (new Set(byScorer.values()).size < 2) return false;
  const { average } = averageScorerScore(scores);
  return average !== null && average >= SPLIT_LOW && average <= SPLIT_HIGH;
}

/**
 * What one requirement is worth (before x priority), given the scorers' average.
 * - Met / Not met projects: the verdict, 0 or 1 (see scorerOutcome).
 * - Three-point projects: the average itself, e.g. Met + Partly met + Not met = 0.5.
 */
export function requirementValue(average: number, scale: ScoringScale = "met-not-met"): number {
  return scale === "three-point" ? average : scorerOutcome(average);
}

function emptyBreakdown(): TotalsBreakdown {
  return { requirements: 0, nfr: 0, combined: 0, must: 0, should: 0, could: 0 };
}

function addWeighted(breakdown: TotalsBreakdown, requirement: TotalsRequirement, value: number) {
  const weighted = requirement.priority * value;
  if (requirement.type === "nfr") breakdown.nfr += weighted;
  else breakdown.requirements += weighted;
  if (requirement.priority === 9) breakdown.must += weighted;
  else if (requirement.priority === 3) breakdown.should += weighted;
  else if (requirement.priority === 1) breakdown.could += weighted;
}

/** Rounds to 2 decimal places so averages like 1/3 x 9 don't show floating-point noise. */
export function roundTotal(value: number): number {
  return Math.round(value * 100) / 100;
}

function finish(breakdown: TotalsBreakdown): TotalsBreakdown {
  return {
    requirements: roundTotal(breakdown.requirements),
    nfr: roundTotal(breakdown.nfr),
    combined: roundTotal(breakdown.requirements + breakdown.nfr),
    must: roundTotal(breakdown.must),
    should: roundTotal(breakdown.should),
    could: roundTotal(breakdown.could),
  };
}

/**
 * Weighted totals for ONE vendor organisation.
 * - scorers: priority x the requirement's value (see requirementValue) - the official total
 * - vendorSelf: priority x the vendor's own answer (for comparison only)
 * Nothing is ever subtracted: a 0 score simply adds nothing.
 */
export function computeVendorTotals(input: {
  requirements: TotalsRequirement[];
  scorerScores: TotalsScorerScore[];
  vendorAnswers: TotalsVendorAnswer[];
  assignedScorerCount: number;
  scale?: ScoringScale;
  /** Agreed verdicts by requirement ID; each replaces the scorers' result. */
  agreedVerdicts?: Map<string, ScoreValue>;
}): VendorTotals {
  const scorerByRequirement = new Map<string, TotalsScorerScore[]>();
  for (const row of input.scorerScores) {
    const list = scorerByRequirement.get(row.requirementId) ?? [];
    list.push(row);
    scorerByRequirement.set(row.requirementId, list);
  }
  const vendorByRequirement = new Map<string, ScoreValue>();
  for (const row of input.vendorAnswers) vendorByRequirement.set(row.requirementId, row.score);

  const scorers = emptyBreakdown();
  const vendorSelf = emptyBreakdown();
  const mustCheck: MustCheck = { failed: [], partly: [] };
  const coverage = { scorableRequirements: 0, fullyScored: 0, partlyScored: 0, unscored: 0, vendorAnswered: 0, splitUnresolved: 0, agreed: 0 };

  for (const requirement of input.requirements) {
    if (!isScorable(requirement)) continue;
    coverage.scorableRequirements += 1;

    const requirementScores = scorerByRequirement.get(requirement.requirementId) ?? [];
    const { average, count } = averageScorerScore(requirementScores);
    const agreed = input.agreedVerdicts?.get(requirement.requirementId);
    let finalValue: number | null = null;
    if (agreed !== undefined) {
      finalValue = agreed;
      addWeighted(scorers, requirement, agreed);
      coverage.agreed += 1;
    } else {
      if (average !== null) {
        finalValue = requirementValue(average, input.scale);
        addWeighted(scorers, requirement, finalValue);
      }
      if (isSplit(requirementScores)) coverage.splitUnresolved += 1;
    }
    if (requirement.priority === 9 && finalValue !== null) {
      if (finalValue < SPLIT_LOW) mustCheck.failed.push(requirement.requirementId);
      else if (finalValue <= SPLIT_HIGH) mustCheck.partly.push(requirement.requirementId);
    }
    if (count === 0) coverage.unscored += 1;
    else if (input.assignedScorerCount > 0 && count >= input.assignedScorerCount) coverage.fullyScored += 1;
    else coverage.partlyScored += 1;

    const vendorScore = vendorByRequirement.get(requirement.requirementId);
    if (vendorScore !== undefined) {
      addWeighted(vendorSelf, requirement, vendorScore);
      coverage.vendorAnswered += 1;
    }
  }

  return { mustCheck, scorers: finish(scorers), vendorSelf: finish(vendorSelf), coverage };
}

/**
 * The range: the highest possible totals, i.e. what a vendor would score if every
 * requirement were Met. Out of scope and withdrawn requirements are excluded.
 */
export function computeMaximumTotals(requirements: TotalsRequirement[]): TotalsBreakdown {
  const maximum = emptyBreakdown();
  for (const requirement of requirements) {
    if (isScorable(requirement)) addWeighted(maximum, requirement, 1);
  }
  return finish(maximum);
}

/**
 * Picks the vendor(s) with the highest combined total.
 * Returns no leader when nobody has scored anything yet; returns several ids for a tie.
 */
export function pickLeaders(rows: Array<{ vendorId: string; combined: number; hasAnyScore: boolean }>): {
  vendorIds: string[];
  isTie: boolean;
} {
  const scored = rows.filter((row) => row.hasAnyScore);
  if (scored.length === 0) return { vendorIds: [], isTie: false };
  const best = Math.max(...scored.map((row) => row.combined));
  const vendorIds = scored.filter((row) => row.combined === best).map((row) => row.vendorId);
  return { vendorIds, isTie: vendorIds.length > 1 };
}
