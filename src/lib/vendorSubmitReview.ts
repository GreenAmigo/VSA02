// What a vendor should look at before submitting: anything unanswered, any
// "Met" answers with no comment (a claim with no explanation is hard to score),
// and any "Partly met" answers with no comment (these can't be saved until explained).
// Priorities are deliberately not used: vendors don't see them.

export type VendorDraftRow = { requirementId: string; score: 0 | 0.5 | 1 | null; comment: string };

export function reviewVendorAnswers(rows: VendorDraftRow[]) {
  const unanswered = rows.filter((row) => row.score === null).map((row) => row.requirementId);
  const metWithoutComment = rows
    .filter((row) => row.score === 1 && row.comment.trim() === "")
    .map((row) => row.requirementId);
  const partlyWithoutComment = rows
    .filter((row) => row.score === 0.5 && row.comment.trim() === "")
    .map((row) => row.requirementId);
  return {
    total: rows.length,
    // A Partly met answer without a comment isn't saved yet, so it doesn't count as answered.
    answered: rows.length - unanswered.length - partlyWithoutComment.length,
    unanswered,
    metWithoutComment,
    partlyWithoutComment,
    allClear: unanswered.length === 0 && metWithoutComment.length === 0 && partlyWithoutComment.length === 0,
  };
}
