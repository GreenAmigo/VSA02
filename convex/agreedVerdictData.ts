// Reading agreed verdicts (no access checks here: callers check first).
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { ScoreValue } from "./scoringScale";

/** Agreed verdicts for one vendor organisation, by requirement ID. */
export async function loadAgreedVerdicts(
  ctx: Pick<QueryCtx, "db">,
  projectId: Id<"projects">,
  vendorId: Id<"vendorOrganizations">,
): Promise<Map<string, Doc<"agreedVerdicts">>> {
  const rows = await ctx.db.query("agreedVerdicts")
    .withIndex("by_project_vendor_requirement", (q) => q.eq("projectId", projectId).eq("vendorId", vendorId))
    .take(2000);
  return new Map(rows.map((row) => [row.requirementId, row]));
}

export function verdictValues(rows: Map<string, Doc<"agreedVerdicts">>): Map<string, ScoreValue> {
  return new Map([...rows].map(([requirementId, row]) => [requirementId, row.verdict]));
}
