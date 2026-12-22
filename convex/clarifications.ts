// Clarification log. Vendors ask about a requirement; Consultants and company admins answer.
// Fairness: an answer goes to every vendor on the project without saying who asked,
// unless the admin answers privately (only the asking vendor then sees it).
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { assertVendorReviewAccess } from "./scores";
import { loadProjectAccess } from "./projectAccess";
import { getProjectVendors } from "./projectVendors";
import { effectiveVendorDueAt, getVendorDeadline } from "./vendorDeadlines";
import { getWorkspacePersonName } from "./scorerNames";
import { clarificationsForScorers, loadProjectClarifications } from "./clarificationData";

export const MAX_CLARIFICATION_LENGTH = 2000;

async function activity(ctx: any, project: any, actorUserId: string, email: string | undefined, action: string, details: string) {
  await ctx.db.insert("activityLogs", {
    actorUserId, actorEmail: email, action, details, workspaceName: "workspace",
    companyId: project.companyId, projectId: project._id, createdAt: Date.now(),
  });
}

export const askClarification = mutation({
  args: { projectId: v.id("projects"), requirementId: v.string(), question: v.string() },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const access = await loadProjectAccess(ctx, args.projectId, identity);
    const contact = access.vendor;
    if (!access.isVendorIdentity || !contact) throw new Error("Only vendors can ask clarification questions.");
    const project = access.project;

    const question = args.question.trim();
    if (!question) throw new Error("Type your question first.");
    if (question.length > MAX_CLARIFICATION_LENGTH) throw new Error(`Questions can be up to ${MAX_CLARIFICATION_LENGTH} characters.`);

    const requirement = await ctx.db.query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .filter((q) => q.eq(q.field("requirementId"), args.requirementId))
      .first();
    if (!requirement || requirement.status !== "active" || requirement.priority === 0) throw new Error("This requirement is not open for questions.");

    const vendorId = contact.organization._id as Id<"vendorOrganizations">;
    const { deadline } = await getVendorDeadline(ctx, args.projectId, vendorId);
    const dueAt = effectiveVendorDueAt(project, deadline);
    if (typeof dueAt === "number" && dueAt <= Date.now()) throw new Error("Questions close at the vendor deadline.");

    const now = Date.now();
    const askedByDisplayName = await getWorkspacePersonName(ctx, project.companyId, contact.member.userId, identity.name);
    const clarificationId = await ctx.db.insert("clarifications", {
      companyId: project.companyId,
      projectId: args.projectId,
      requirementId: args.requirementId,
      vendorId,
      askedByUserId: contact.member.userId,
      askedByDisplayName,
      question,
      askedAt: now,
    });
    await activity(ctx, project, contact.member.userId, identity.email ?? undefined, "clarification_asked",
      `${contact.organization.name} asked a question about ${args.requirementId}.`);
    return { clarificationId, askedAt: now };
  },
});

export const answerClarification = mutation({
  args: { clarificationId: v.id("clarifications"), answer: v.string(), answerPrivately: v.boolean() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.clarificationId);
    if (!row) throw new Error("Question not found");
    const { project, identity, actorUserId, actorDisplayName } = await assertVendorReviewAccess(ctx, row.projectId);
    const answer = args.answer.trim();
    if (!answer) throw new Error("Type the answer first.");
    if (answer.length > MAX_CLARIFICATION_LENGTH * 2) throw new Error(`Answers can be up to ${MAX_CLARIFICATION_LENGTH * 2} characters.`);
    const now = Date.now();
    const wasAnswered = Boolean(row.answer);
    await ctx.db.patch(row._id, {
      answer,
      visibility: args.answerPrivately ? "asker-only" : "all-vendors",
      answeredByUserId: actorUserId,
      answeredByDisplayName: actorDisplayName,
      answeredAt: now,
    });
    await activity(ctx, project, actorUserId, identity.email ?? undefined, wasAnswered ? "clarification_answer_changed" : "clarification_answered",
      `${wasAnswered ? "Changed the answer to" : "Answered"} a question about ${row.requirementId} (${args.answerPrivately ? "privately, to the asking vendor" : "shared with all vendors"}).`);
    return { clarificationId: row._id, answeredAt: now };
  },
});

/** For the project page. Consultants and company admins see everything, including who asked; scorers see published answers only. */
export const listProjectClarifications = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const access = await loadProjectAccess(ctx, args.projectId, identity);
    if (access.isVendorIdentity || !access.canView) throw new Error("Project access denied");
    const rows = await loadProjectClarifications(ctx, args.projectId);
    const isManager = Boolean(access.companyAdmin || access.consultant);
    if (!isManager) {
      return { canAnswer: false, items: clarificationsForScorers(rows).map((row) => ({ ...row, vendorName: null, askedByDisplayName: null, askedAt: null, visibility: "all-vendors" as const, answeredByDisplayName: null })) };
    }
    const vendorNames = new Map((await getProjectVendors(ctx, access.project)).map((vendor) => [vendor.vendorId as string, vendor.vendorName]));
    return {
      canAnswer: true,
      items: rows.map((row) => ({
        clarificationId: row._id,
        requirementId: row.requirementId,
        question: row.question,
        answer: row.answer ?? "",
        answeredAt: row.answeredAt ?? null,
        vendorName: vendorNames.get(row.vendorId) ?? "Vendor no longer on this project",
        askedByDisplayName: row.askedByDisplayName,
        askedAt: row.askedAt,
        visibility: row.visibility ?? null,
        answeredByDisplayName: row.answeredByDisplayName ?? null,
      })),
    };
  },
});
