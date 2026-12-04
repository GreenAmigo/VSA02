import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { loadProjectAccess } from "./projectAccess";
import { v } from "convex/values";
import { findProjectVendorByUserId, getProjectVendors } from "./projectVendors";
import { requireWritableVendorDeadline, vendorDeadlinesNeedMigration } from "./vendorDeadlines";

const projectDeadlineValidator = v.object({
  projectId: v.id("projects"),
  targetType: v.union(v.literal("vendor"), v.literal("scorer")),
  targetUserId: v.string(),
  dueAt: v.number(),
});

const projectDeadlineSubmitValidator = v.object({
  projectId: v.id("projects"),
  targetType: v.union(v.literal("vendor"), v.literal("scorer")),
  targetUserId: v.string(),
});

const deadlineRowValidator = v.object({
  _id: v.id("projectDeadlines"),
  companyId: v.id("companies"),
  projectId: v.id("projects"),
  targetType: v.union(v.literal("vendor"), v.literal("scorer")),
  targetUserId: v.string(),
  dueAt: v.number(),
  status: v.union(v.literal("not-started"), v.literal("in-progress"), v.literal("submitted")),
  submittedAt: v.optional(v.number()),
  lastReminderAt: v.optional(v.number()),
  reminderMessage: v.string(),
});

function getDeadlineStatus(status: "not-started" | "in-progress" | "submitted") {
  return status;
}

function getReminderMessage(targetUserId: string, status: "not-started" | "in-progress" | "submitted", dueAt: number, now = Date.now()) {
  if (status === "submitted") {
    return `${targetUserId} has submitted their work.`;
  }

  if (new Date(dueAt).getTime() < now) {
    return `${targetUserId} is past due and needs attention.`;
  }

  return `${targetUserId} still needs action before the deadline.`;
}

type DeadlineActor = {
  companyId: Id<"companies">;
  projectId: string;
  userId: string;
  role: string;
  vendorId?: Id<"vendorOrganizations">;
};

async function assertProjectDeadlineAccess(ctx: any, projectId: string): Promise<{ project: Doc<"projects">; identity: any; member: DeadlineActor }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not signed in");
  }

  const access = await loadProjectAccess(ctx, projectId as Id<"projects">, identity);
  const project = access.project;

  if (access.isVendorIdentity) {
    const contact = access.vendor;
    if (!contact) throw new Error("Project access denied");
    return {
      project, identity,
      member: { companyId: project.companyId, projectId, userId: contact.member.userId, vendorId: contact.organization._id, role: "vendor" as const },
    };
  }

  // Order kept from before: the caller's own project role first, then company admin, then Consultant.
  if (access.projectMember) {
    const row = access.projectMember;
    return { project, identity, member: { companyId: row.companyId, projectId, userId: row.userId, role: row.role } };
  }

  const manager = access.companyAdmin ?? access.consultant;
  if (manager) {
    return {
      project,
      identity,
      member: {
        companyId: project.companyId,
        projectId,
        userId: manager.userId,
        role: "company-admin",
      },
    };
  }

  throw new Error("Project access denied");
}

export const listProjectDeadlines = query({
  args: { projectId: v.id("projects") },
  returns: v.array(deadlineRowValidator),
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return [];
    }

    const { member } = await assertProjectDeadlineAccess(ctx, args.projectId);
    if (await vendorDeadlinesNeedMigration(ctx, args.projectId)) {
      throw new Error("Vendor deadline history needs migration. Ask a workspace admin for help.");
    }

    const rows = await ctx.db
      .query("projectDeadlines")
      .withIndex("by_project_target", (q) => q.eq("projectId", args.projectId))
      .collect();

    const visibleRows = member.role === "vendor"
      ? rows.filter((row) => row.targetType === "vendor" && row.vendorId === member.vendorId)
      : rows;
    const seenVendors = new Set<string>();
    for (const row of visibleRows) {
      if (row.targetType !== "vendor" || !row.vendorId) continue;
      if (seenVendors.has(row.vendorId)) {
        throw new Error("Vendor deadlines conflict. Ask a workspace admin to resolve them.");
      }
      seenVendors.add(row.vendorId);
    }

    return visibleRows.map((row) => ({
      _id: row._id,
      companyId: row.companyId,
      projectId: row.projectId,
      targetType: row.targetType,
      targetUserId: member.role === "vendor" ? member.userId : row.targetUserId,
      dueAt: row.dueAt,
      status: getDeadlineStatus(row.status),
      submittedAt: row.submittedAt,
      lastReminderAt: row.lastReminderAt,
      reminderMessage: getReminderMessage(member.role === "vendor" ? member.userId : row.targetUserId, row.status, row.dueAt),
    }));
  },
});

export const upsertProjectDeadline = mutation({
  args: projectDeadlineValidator,
  handler: async (ctx, args) => {
    const { project, member } = await assertProjectDeadlineAccess(ctx, args.projectId);

    if (member.role !== "company-admin" && member.role !== "company-scorer") {
      throw new Error("Project access denied");
    }

    let vendorId;
    if (args.targetType === "vendor") {
      const vendor = findProjectVendorByUserId(await getProjectVendors(ctx, project), args.targetUserId);
      if (!vendor) {
        throw new Error("Target user is not a vendor on this project");
      }
      vendorId = vendor.vendorId;
    } else {
      const targetMembership = await ctx.db
        .query("projectMembers")
        .withIndex("by_project_user", (q) => q.eq("projectId", args.projectId).eq("userId", args.targetUserId))
        .first();
      if (!targetMembership || !targetMembership.isActive || targetMembership.companyId !== project.companyId) {
        throw new Error("Target user is not on this project");
      }
      if (targetMembership.role !== "company-scorer" && targetMembership.role !== "company-admin") {
        throw new Error("Target user is not a scorer on this project");
      }
    }

    const existing = vendorId
      ? await requireWritableVendorDeadline(ctx, args.projectId, vendorId)
      : await ctx.db.query("projectDeadlines")
        .withIndex("by_project_target", (q) => q.eq("projectId", args.projectId).eq("targetType", args.targetType).eq("targetUserId", args.targetUserId))
        .first();

    const now = Date.now();
    const record = {
      companyId: project.companyId,
      projectId: args.projectId,
      targetType: args.targetType,
      targetUserId: existing?.targetUserId ?? args.targetUserId,
      vendorId,
      dueAt: args.dueAt,
      status: existing?.status ?? "not-started",
      submittedAt: existing?.submittedAt,
      lastReminderAt: existing?.lastReminderAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, record);
      return { ...record, _id: existing._id };
    }

    const id = await ctx.db.insert("projectDeadlines", record);
    return { ...record, _id: id };
  },
});

export const markDeadlineSubmitted = mutation({
  args: projectDeadlineSubmitValidator,
  returns: deadlineRowValidator,
  handler: async (ctx, args) => {
    const { member, project } = await assertProjectDeadlineAccess(ctx, args.projectId);

    if (member.role === "vendor" && (args.targetType !== "vendor" || args.targetUserId !== member.userId)) {
      throw new Error("Project access denied");
    }

    if (member.role !== "vendor" && member.role !== "company-admin" && member.role !== "company-scorer") {
      throw new Error("Project access denied");
    }

    let row;
    if (args.targetType === "vendor") {
      const vendorId = member.role === "vendor" ? member.vendorId
        : findProjectVendorByUserId(await getProjectVendors(ctx, project), args.targetUserId)?.vendorId;
      if (!vendorId) throw new Error("Target user is not a vendor on this project");
      row = await requireWritableVendorDeadline(ctx, args.projectId, vendorId);
    } else {
      row = await ctx.db.query("projectDeadlines")
        .withIndex("by_project_target", (q) => q.eq("projectId", args.projectId).eq("targetType", args.targetType).eq("targetUserId", args.targetUserId))
        .first();
    }

    if (!row) {
      throw new Error("Deadline not found");
    }

    const now = Date.now();
    const updated = {
      ...row,
      status: "submitted" as const,
      submittedAt: now,
      updatedAt: now,
    };

    await ctx.db.patch(row._id, updated);
    return {
      _id: row._id,
      companyId: row.companyId,
      projectId: row.projectId,
      targetType: row.targetType,
      targetUserId: member.role === "vendor" ? member.userId : row.targetUserId,
      dueAt: row.dueAt,
      status: updated.status,
      submittedAt: updated.submittedAt,
      lastReminderAt: row.lastReminderAt,
      reminderMessage: getReminderMessage(row.targetUserId, updated.status, row.dueAt),
    };
  },
});
