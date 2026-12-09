// What a vendor should look at before submitting: anything unanswered, and any
// "Met" answers with no comment (a claim with no explanation is hard to score).
// Priorities are deliberately not used: vendors don't see them.

export type VendorDraftRow = { requirementId: string; score: 0 | 1 | null; comment: string };

export function reviewVendorAnswers(rows: VendorDraftRow[]) {
  const unanswered = rows.filter((row) => row.score === null).map((row) => row.requirementId);
  const metWithoutComment = rows
    .filter((row) => row.score === 1 && row.comment.trim() === "")
    .map((row) => row.requirementId);
  return {
    total: rows.length,
    answered: rows.length - unanswered.length,
    unanswered,
    metWithoutComment,
    allClear: unanswered.length === 0 && metWithoutComment.length === 0,
  };
}
