// Moving a project between selection stages and choosing the demo shortlist.
// Consultants and company admins only.
import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { assertVendorReviewAccess } from "./scores";
import { projectSelectionStage } from "./selectionStage";
import { effectiveVendorDueAt, getVendorDeadline } from "./vendorDeadlines";
import type { Id } from "./_generated/dataModel";

/** Whether a vendor has submitted, and when their answers lock (null = no deadline). */
export async function vendorSubmissionState(ctx: any, project: any, vendorId: Id<"vendorOrganizations">) {
  const { deadline } = await getVendorDeadline(ctx, project._id, vendorId);
  return { submitted: deadline?.status === "submitted", dueAt: effectiveVendorDueAt(project, deadline) };
}

async function vendorName(ctx: any, vendorId: Id<"vendorOrganizations">) {
  const vendor = await ctx.db.get(vendorId);
  return (vendor as any)?.name ?? "A vendor";
}

async function activity(ctx: any, project: any, actorUserId: string, email: string | undefined, action: string, details: string) {
  await ctx.db.insert("activityLogs", {
    actorUserId, actorEmail: email, action, details, workspaceName: "workspace",
    companyId: project.companyId, projectId: project._id, createdAt: Date.now(),
  });
}

async function projectAssignments(ctx: any, project: any) {
  return await ctx.db.query("projectVendors")
    .withIndex("by_company_project", (q: any) => q.eq("companyId", project.companyId).eq("projectId", project._id))
    .take(50);
}

export const moveToDemos = mutation({
  args: { projectId: v.id("projects"), shortlistedVendorIds: v.array(v.id("vendorOrganizations")) },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    if (projectSelectionStage(project) === "demos") throw new Error("This project is already at the Demos stage.");
    const assignments = await projectAssignments(ctx, project);
    const chosen = new Set(args.shortlistedVendorIds.map(String));
    if (![...chosen].every((id) => assignments.some((row: any) => String(row.vendorId) === id))) {
      throw new Error("Only vendors on this project can be shortlisted.");
    }
    if (chosen.size === 0) throw new Error("Shortlist at least one vendor for the demos.");

    // Demos open only once every vendor has submitted, or reached their deadline without submitting.
    const now = Date.now();
    const waitingFor: string[] = [];
    const notSubmitted = new Set<string>();
    for (const row of assignments) {
      const state = await vendorSubmissionState(ctx, project, row.vendorId);
      if (state.submitted) continue;
      notSubmitted.add(String(row.vendorId));
      if (state.dueAt === null || state.dueAt > now) waitingFor.push(await vendorName(ctx, row.vendorId));
    }
    if (waitingFor.length > 0) {
      throw new Error(`Move to Demos opens once every vendor has submitted, or their deadline has passed. Still waiting for: ${waitingFor.join(", ")}.`);
    }
    const unsubmittedChosen = [...chosen].filter((id) => notSubmitted.has(id));
    if (unsubmittedChosen.length > 0) {
      const names = await Promise.all(unsubmittedChosen.map((id) => vendorName(ctx, id as Id<"vendorOrganizations">)));
      throw new Error(`Only vendors who submitted their answers can be shortlisted. Not submitted: ${names.join(", ")}. Extend their deadline to give them more time, or leave them off.`);
    }
    for (const row of assignments) {
      await ctx.db.patch(row._id, { shortlisted: chosen.has(String(row.vendorId)) });
    }
    await ctx.db.patch(args.projectId, { selectionStage: "demos" });
    const names: string[] = [];
    for (const row of assignments) {
      if (!chosen.has(String(row.vendorId))) continue;
      const vendor = await ctx.db.get(row.vendorId);
      if (vendor) names.push((vendor as any).name);
    }
    await activity(ctx, project, actorUserId, identity.email ?? undefined, "move_to_demos",
      `Moved the project to the Demos stage. Shortlisted: ${names.join(", ")}. Scoring is now open.`);
    return { selectionStage: "demos" as const, shortlisted: names.length };
  },
});

export const setVendorShortlisted = mutation({
  args: { projectId: v.id("projects"), vendorId: v.id("vendorOrganizations"), shortlisted: v.boolean() },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    if (projectSelectionStage(project) !== "demos") throw new Error("Choose the shortlist when you move the project to the Demos stage.");
    const assignments = await projectAssignments(ctx, project);
    const row = assignments.find((item: any) => item.vendorId === args.vendorId);
    if (!row) throw new Error("Vendor not assigned to this project");
    if (args.shortlisted && !(await vendorSubmissionState(ctx, project, args.vendorId)).submitted) {
      throw new Error("Only vendors who submitted their answers can be shortlisted. Extend their deadline to give them more time.");
    }
    if (!args.shortlisted && !assignments.some((item: any) => item.vendorId !== args.vendorId && item.shortlisted !== false)) {
      throw new Error("At least one vendor must stay on the shortlist.");
    }
    await ctx.db.patch(row._id, { shortlisted: args.shortlisted });
    const vendor = await ctx.db.get(args.vendorId);
    await activity(ctx, project, actorUserId, identity.email ?? undefined, "shortlist_change",
      `${args.shortlisted ? "Added" : "Removed"} ${(vendor as any)?.name ?? "a vendor"} ${args.shortlisted ? "to" : "from"} the demo shortlist.`);
    return { shortlisted: args.shortlisted };
  },
});

export const moveBackToRfp = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    if (projectSelectionStage(project) === "rfp") return { selectionStage: "rfp" as const };
    const anyScore = await ctx.db.query("scorerScores")
      .withIndex("by_project_vendor", (q) => q.eq("projectId", args.projectId))
      .first();
    if (anyScore) throw new Error("Scorers have already started scoring, so the project can't go back to the RFP stage.");
    await ctx.db.patch(args.projectId, { selectionStage: "rfp" });
    await activity(ctx, project, actorUserId, identity.email ?? undefined, "move_back_to_rfp", "Moved the project back to the RFP stage. Scoring is closed.");
    return { selectionStage: "rfp" as const };
  },
});
