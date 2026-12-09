// Moderation of "Split" requirements: a Consultant or company admin records the
// agreed verdict and a reason. The verdict replaces the scorers' result in every
// total (dashboard, comparison grid and sign-off report) and is shown in the report.
import { mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { assertVendorReviewAccess } from "./scores";
import { getProjectVendors } from "./projectVendors";
import { getVendorScorerHistory } from "./scorerHistory";
import { isScorable, isSplit } from "./scoreTotals";
import { PARTLY_MET_NOT_ENABLED, projectScoringScale, scoreValueValidator, scoreWord } from "./scoringScale";

async function loadSplitContext(ctx: any, args: { projectId: Id<"projects">; vendorId: Id<"vendorOrganizations">; requirementId: string }) {
  const access = await assertVendorReviewAccess(ctx, args.projectId);
  const project = access.project;
  const vendor = (await getProjectVendors(ctx, project)).find((row) => row.vendorId === args.vendorId);
  if (!vendor) throw new Error("Vendor not assigned to this project");
  const requirement = await ctx.db.query("requirements")
    .withIndex("by_company_project", (q: any) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
    .filter((q: any) => q.eq(q.field("requirementId"), args.requirementId))
    .first();
  if (!requirement || !isScorable(requirement)) throw new Error("This requirement is not active for scoring");
  const existing = await ctx.db.query("agreedVerdicts")
    .withIndex("by_project_vendor_requirement", (q: any) => q.eq("projectId", args.projectId).eq("vendorId", args.vendorId).eq("requirementId", args.requirementId))
    .first();
  return { ...access, vendor, requirement, existing };
}

export const setAgreedVerdict = mutation({
  args: {
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    requirementId: v.string(),
    verdict: scoreValueValidator,
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId, actorDisplayName, vendor, existing } = await loadSplitContext(ctx, args);
    const reason = args.reason.trim();
    if (!reason) throw new Error("Add a reason for the agreed verdict.");
    if (args.verdict === 0.5 && projectScoringScale(project) !== "three-point") throw new Error(PARTLY_MET_NOT_ENABLED);

    // A new verdict is only for a requirement that is Split right now; an existing one can be changed.
    if (!existing) {
      const history = await getVendorScorerHistory(ctx, args.projectId, args.vendorId);
      const scores = history.scores
        .filter((row) => row.requirementId === args.requirementId)
        .map((row) => ({ requirementId: row.requirementId, scorerKey: row.scorerScopeKey, score: row.score }));
      if (!isSplit(scores)) throw new Error("An agreed verdict can only be recorded where the scorers are split.");
    }

    const now = Date.now();
    const record = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorId: args.vendorId,
      requirementId: args.requirementId,
      verdict: args.verdict,
      reason,
      decidedByUserId: actorUserId,
      decidedByDisplayName: actorDisplayName,
      decidedAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, record);
    else await ctx.db.insert("agreedVerdicts", record);

    await ctx.db.insert("activityLogs", {
      actorUserId,
      actorEmail: identity.email ?? undefined,
      action: "agreed_verdict_set",
      details: `Agreed verdict for ${vendor.vendorName}, ${args.requirementId}: ${scoreWord(args.verdict)}${existing ? ` (was ${scoreWord(existing.verdict)})` : ""}. Reason: ${reason}`,
      workspaceName: "workspace",
      companyId: project.companyId,
      projectId: args.projectId,
      createdAt: now,
    });
    return { requirementId: args.requirementId, verdict: args.verdict, decidedAt: now };
  },
});

export const clearAgreedVerdict = mutation({
  args: {
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    requirementId: v.string(),
  },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId, vendor, existing } = await loadSplitContext(ctx, args);
    if (!existing) return { removed: false };
    await ctx.db.delete(existing._id);
    await ctx.db.insert("activityLogs", {
      actorUserId,
      actorEmail: identity.email ?? undefined,
      action: "agreed_verdict_removed",
      details: `Removed the agreed verdict (${scoreWord(existing.verdict)}) for ${vendor.vendorName}, ${args.requirementId}. The scorers' result counts again.`,
      workspaceName: "workspace",
      companyId: project.companyId,
      projectId: args.projectId,
      createdAt: Date.now(),
    });
    return { removed: true };
  },
});
