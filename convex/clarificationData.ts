// Reading the clarification log (no access checks here: callers check first).
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

export async function loadProjectClarifications(ctx: Pick<QueryCtx, "db">, projectId: Id<"projects">): Promise<Doc<"clarifications">[]> {
  const rows = await ctx.db.query("clarifications").withIndex("by_project", (q) => q.eq("projectId", projectId)).take(2000);
  return rows.sort((a, b) => a.askedAt - b.askedAt);
}

export function isPublished(row: Doc<"clarifications">) {
  return Boolean(row.answer) && row.visibility === "all-vendors";
}

/** What a vendor may see: published answers for everyone (never who asked), plus their own organisation's questions. */
export function clarificationsForVendor(rows: Doc<"clarifications">[], vendorId: Id<"vendorOrganizations">) {
  return rows
    .filter((row) => isPublished(row) || row.vendorId === vendorId)
    .map((row) => ({
      clarificationId: row._id,
      requirementId: row.requirementId,
      question: row.question,
      askedAt: row.askedAt,
      answer: row.answer ?? null,
      answeredAt: row.answeredAt ?? null,
      askedByYou: row.vendorId === vendorId,
      isPrivate: row.visibility === "asker-only",
    }));
}

/** What scorers see: published questions and answers only, never which vendor asked. */
export function clarificationsForScorers(rows: Doc<"clarifications">[]) {
  return rows.filter(isPublished).map((row) => ({
    clarificationId: row._id,
    requirementId: row.requirementId,
    question: row.question,
    answer: row.answer ?? "",
    answeredAt: row.answeredAt ?? null,
  }));
}
