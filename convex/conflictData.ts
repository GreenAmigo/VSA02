// Reading conflict-of-interest declarations (no access checks here: callers check first).
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

export const DECLARE_BEFORE_SCORING = "Declare any conflicts of interest before you score.";
export const CONFLICTED_VENDOR = "You declared a conflict of interest with this vendor, so you can't score them.";

export async function loadConflictDeclarations(ctx: Pick<QueryCtx, "db">, projectId: Id<"projects">): Promise<Doc<"conflictDeclarations">[]> {
  return await ctx.db.query("conflictDeclarations")
    .withIndex("by_project_scorer", (q) => q.eq("projectId", projectId))
    .take(500);
}

export async function loadConflictDeclaration(ctx: Pick<QueryCtx, "db">, projectId: Id<"projects">, scorerUserId: string) {
  return await ctx.db.query("conflictDeclarations")
    .withIndex("by_project_scorer", (q) => q.eq("projectId", projectId).eq("scorerUserId", scorerUserId))
    .first();
}

/** Scope keys ("individual:<userId>") of scorers who declared a conflict with this vendor. */
export function conflictedScopeKeys(declarations: Doc<"conflictDeclarations">[], vendorId: Id<"vendorOrganizations">): Set<string> {
  return new Set(declarations
    .filter((row) => row.conflictVendorIds.some((id) => id === vendorId))
    .map((row) => `individual:${row.scorerUserId}`));
}
