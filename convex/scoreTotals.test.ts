import { describe, expect, test } from "vitest";
import { averageScorerScore, computeMaximumTotals, computeVendorTotals, isSplit, pickLeaders, requirementValue, scorerOutcome, type TotalsRequirement } from "./scoreTotals";

// Hand-worked dataset (3 assigned scorers: A, B, C)
// Scorers' verdict per requirement: average >= 0.5 is Met (1), otherwise Not Met (0).
//   R1 user story, Must (9)   scorers A1 B1 C0 -> avg 2/3 -> Met -> 9   vendor 1 -> 9
//   R2 user story, Should (3) scorers A1 B0    -> avg 1/2 -> Met -> 3   vendor 0 -> 0
//   R3 NFR, Must (9)          scorers A1 B1 C1 -> avg 1   -> Met -> 9   vendor 1 -> 9
//   R4 NFR, Could (1)         no scorer scores -> unscored          vendor 1 -> 1
//   R0 out of scope (0)       ignored everywhere
//   RW withdrawn              ignored everywhere
const requirements: TotalsRequirement[] = [
  { requirementId: "R1", type: "user-story", priority: 9, status: "active" },
  { requirementId: "R2", type: "user-story", priority: 3, status: "active" },
  { requirementId: "R3", type: "nfr", priority: 9, status: "active" },
  { requirementId: "R4", type: "nfr", priority: 1, status: "active" },
  { requirementId: "R0", type: "user-story", priority: 0, status: "active" },
  { requirementId: "RW", type: "nfr", priority: 3, status: "withdrawn" },
];
const s = (requirementId: string, scorerKey: string, score: 0 | 1) => ({ requirementId, scorerKey, score });

describe("dashboard scoring maths", () => {
  const totals = computeVendorTotals({
    requirements,
    assignedScorerCount: 3,
    scorerScores: [
      s("R1", "A", 1), s("R1", "B", 1), s("R1", "C", 0),
      s("R2", "A", 1), s("R2", "B", 0),
      s("R3", "A", 1), s("R3", "B", 1), s("R3", "C", 1),
      s("R0", "A", 1), s("RW", "A", 1),
    ],
    vendorAnswers: [
      { requirementId: "R1", score: 1 }, { requirementId: "R2", score: 0 },
      { requirementId: "R3", score: 1 }, { requirementId: "R4", score: 1 },
      { requirementId: "R0", score: 1 }, { requirementId: "RW", score: 1 },
    ],
  });

  test("scorers' totals: priority x Met/Not Met verdict, out of scope and withdrawn excluded, nothing subtracted", () => {
    expect(totals.scorers).toEqual({ requirements: 12, nfr: 9, combined: 21, must: 18, should: 3, could: 0 });
  });

  test("vendor self-score totals are calculated the same way", () => {
    expect(totals.vendorSelf).toEqual({ requirements: 9, nfr: 10, combined: 19, must: 18, should: 0, could: 1 });
  });

  test("coverage counts fully, partly and un-scored requirements", () => {
    expect(totals.coverage).toEqual({ scorableRequirements: 4, fullyScored: 2, partlyScored: 1, unscored: 1, vendorAnswered: 4, splitUnresolved: 1, agreed: 0 });
  });

  test("a scorer is counted once per requirement", () => {
    expect(averageScorerScore([s("R1", "A", 1), s("R1", "A", 0), s("R1", "B", 1)])).toEqual({ average: 0.5, count: 2 });
  });

  test("verdict: 0.5 or more is Met, under 0.5 is Not Met", () => {
    expect(scorerOutcome(1 / 2)).toBe(1);
    expect(scorerOutcome(4 / 8)).toBe(1);
    expect(scorerOutcome(3 / 8)).toBe(0);
    expect(scorerOutcome(1 / 3)).toBe(0);
    expect(scorerOutcome(0)).toBe(0);
    const eight = (mets: number) => computeVendorTotals({
      requirements: [{ requirementId: "R", type: "user-story", priority: 9, status: "active" }],
      assignedScorerCount: 8,
      scorerScores: ["A", "B", "C", "D", "E", "F", "G", "H"].map((key, i) => s("R", key, i < mets ? 1 : 0)),
      vendorAnswers: [],
    }).scorers.combined;
    expect(eight(4)).toBe(9);
    expect(eight(3)).toBe(0);
  });

  test("range: every scorable requirement Met (R1 9 + R2 3 requirements, R3 9 + R4 1 NFRs)", () => {
    expect(computeMaximumTotals(requirements)).toEqual({ requirements: 12, nfr: 10, combined: 22, must: 18, should: 3, could: 1 });
  });

  test("leader: highest combined total, ties reported, no leader before anyone scores", () => {
    expect(pickLeaders([
      { vendorId: "X", combined: 16.5, hasAnyScore: true },
      { vendorId: "Y", combined: 12, hasAnyScore: true },
    ])).toEqual({ vendorIds: ["X"], isTie: false });
    expect(pickLeaders([
      { vendorId: "X", combined: 12, hasAnyScore: true },
      { vendorId: "Y", combined: 12, hasAnyScore: true },
    ])).toEqual({ vendorIds: ["X", "Y"], isTie: true });
    expect(pickLeaders([
      { vendorId: "X", combined: 0, hasAnyScore: false },
      { vendorId: "Y", combined: 0, hasAnyScore: false },
    ])).toEqual({ vendorIds: [], isTie: false });
  });
});

describe("three-point scoring maths (Partly met)", () => {
  // R1 Must (9): Met, Partly met, Not met -> average 0.5 -> 4.5
  // R2 Should (3): Met, Met, Not met     -> average 2/3 -> 2
  // R3 NFR Must (9): Partly met x3       -> average 0.5 -> 4.5
  const p = (requirementId: string, scorerKey: string, score: 0 | 0.5 | 1) => ({ requirementId, scorerKey, score });
  const totals = computeVendorTotals({
    requirements,
    assignedScorerCount: 3,
    scale: "three-point",
    scorerScores: [
      p("R1", "A", 1), p("R1", "B", 0.5), p("R1", "C", 0),
      p("R2", "A", 1), p("R2", "B", 1), p("R2", "C", 0),
      p("R3", "A", 0.5), p("R3", "B", 0.5), p("R3", "C", 0.5),
    ],
    vendorAnswers: [{ requirementId: "R1", score: 0.5 }, { requirementId: "R3", score: 1 }],
  });

  test("the scorers' average counts, not a rounded verdict", () => {
    expect(totals.scorers).toEqual({ requirements: 6.5, nfr: 4.5, combined: 11, must: 9, should: 2, could: 0 });
  });

  test("a vendor's own Partly met counts as half", () => {
    expect(totals.vendorSelf).toEqual({ requirements: 4.5, nfr: 9, combined: 13.5, must: 13.5, should: 0, could: 0 });
  });

  test("Met / Not met projects keep the verdict rule", () => {
    expect(requirementValue(0.5)).toBe(1);
    expect(requirementValue(1 / 3)).toBe(0);
    expect(requirementValue(0.5, "three-point")).toBe(0.5);
  });
});

describe("Split requirements and agreed verdicts", () => {
  const q = (scorerKey: string, score: 0 | 0.5 | 1) => ({ requirementId: "R1", scorerKey, score });

  test("Split only when scorers disagree and the average is between 0.34 and 0.66", () => {
    expect(isSplit([q("A", 1), q("B", 0)])).toBe(true);                // 0.5
    expect(isSplit([q("A", 1), q("B", 0.5), q("C", 0)])).toBe(true);   // 0.5
    expect(isSplit([q("A", 1), q("B", 1), q("C", 0)])).toBe(false);    // 0.67: clear enough
    expect(isSplit([q("A", 1), q("B", 0), q("C", 0)])).toBe(false);    // 0.33: clear enough
    expect(isSplit([q("A", 0.5), q("B", 0.5)])).toBe(false);           // they agree
    expect(isSplit([q("A", 1)])).toBe(false);                          // one scorer can't split
  });

  test("an agreed verdict replaces the scorers' result in the totals", () => {
    const base = {
      requirements,
      assignedScorerCount: 2,
      scorerScores: [s("R1", "A", 1), s("R1", "B", 0)],
      vendorAnswers: [],
    };
    const before = computeVendorTotals(base);
    expect(before.scorers.must).toBe(9); // 50/50 counts as Met
    expect(before.coverage.splitUnresolved).toBe(1);

    const after = computeVendorTotals({ ...base, agreedVerdicts: new Map([["R1", 0 as const]]) });
    expect(after.scorers.must).toBe(0);
    expect(after.coverage.splitUnresolved).toBe(0);
    expect(after.coverage.agreed).toBe(1);
  });
});

describe("Must warnings", () => {
  test("Met / Not met: a Must with a Not met result fails; unscored Musts are ignored", () => {
    const totals = computeVendorTotals({
      requirements,
      assignedScorerCount: 2,
      scorerScores: [s("R1", "A", 0), s("R1", "B", 0), s("R3", "A", 1)],
      vendorAnswers: [],
    });
    expect(totals.mustCheck).toEqual({ failed: ["R1"], partly: [] });
  });

  test("three-point: below 0.34 fails, 0.34 to 0.66 is only partly met, an agreed verdict decides", () => {
    const p = (requirementId: string, scorerKey: string, score: 0 | 0.5 | 1) => ({ requirementId, scorerKey, score });
    const totals = computeVendorTotals({
      requirements,
      assignedScorerCount: 3,
      scale: "three-point",
      scorerScores: [
        p("R1", "A", 0.5), p("R1", "B", 0), p("R1", "C", 0),   // 0.17 -> fails
        p("R3", "A", 1), p("R3", "B", 0.5), p("R3", "C", 0),   // 0.5 -> partly
        p("R2", "A", 0), p("R2", "B", 0), p("R2", "C", 0),     // a Should: never a Must warning
      ],
      vendorAnswers: [],
    });
    expect(totals.mustCheck).toEqual({ failed: ["R1"], partly: ["R3"] });

    const agreed = computeVendorTotals({
      requirements,
      assignedScorerCount: 3,
      scale: "three-point",
      scorerScores: [p("R3", "A", 1), p("R3", "B", 0.5), p("R3", "C", 0)],
      vendorAnswers: [],
      agreedVerdicts: new Map([["R3", 0 as const]]),
    });
    expect(agreed.mustCheck).toEqual({ failed: ["R3"], partly: [] });
  });
});
