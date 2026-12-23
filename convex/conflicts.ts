// Conflict-of-interest declarations. Each assigned scorer declares, once per project and before
// scoring, either no conflicts or the vendors they have a conflict with. Consultants and company
// admins see every declaration; it is recorded in the activity log and the sign-off report.
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { loadProjectAccess, identityUserIds } from "./projectAccess";
import { getProjectVendors } from "./projectVendors";
import { getWorkspacePersonName } from "./scorerNames";
import { loadConflictDeclaration, loadConflictDeclarations } from "./conflictData";

async function findOwnScorerRow(ctx: any, projectId: Id<"projects">, identity: any) {
  for (const userId of identityUserIds(identity)) {
    const rows = await ctx.db.query("projectMembers")
      .withIndex("by_project_user", (q: any) => q.eq("projectId", projectId).eq("userId", userId))
      .take(10);
    const row = rows.find((item: any) => item.role === "company-scorer" && item.isActive);
    if (row) return row;
  }
  return null;
}

export const declareConflicts = mutation({
  args: {
    projectId: v.id("projects"),
    conflictVendorIds: v.array(v.id("vendorOrganizations")),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const access = await loadProjectAccess(ctx, args.projectId, identity);
    if (access.isVendorIdentity) throw new Error("Only assigned scorers declare conflicts of interest.");
    const scorerRow = await findOwnScorerRow(ctx, args.projectId, identity);
    if (!scorerRow) throw new Error("Only assigned scorers declare conflicts of interest.");
    const project = access.project;

    const vendors = await getProjectVendors(ctx, project);
    const vendorIds = [...new Set(args.conflictVendorIds.map(String))];
    if (!vendorIds.every((id) => vendors.some((vendor) => String(vendor.vendorId) === id))) {
      throw new Error("Only vendors on this project can be named.");
    }
    const notes = args.notes?.trim().slice(0, 2000) || undefined;
    const names = vendors.filter((vendor) => vendorIds.includes(String(vendor.vendorId))).map((vendor) => vendor.vendorName);

    const now = Date.now();
    const scorerDisplayName = await getWorkspacePersonName(ctx, project.companyId, scorerRow.userId, identity.name);
    const existing = await loadConflictDeclaration(ctx, args.projectId, scorerRow.userId);
    const record = {
      companyId: project.companyId,
      projectId: args.projectId,
      scorerUserId: scorerRow.userId,
      scorerDisplayName,
      conflictVendorIds: vendorIds as Id<"vendorOrganizations">[],
      notes,
      declaredAt: existing?.declaredAt ?? now,
      updatedAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, record);
    else await ctx.db.insert("conflictDeclarations", record);

    await ctx.db.insert("activityLogs", {
      actorUserId: scorerRow.userId,
      actorEmail: identity.email ?? undefined,
      action: existing ? "conflict_declaration_changed" : "conflict_declared",
      details: `${scorerDisplayName} ${existing ? "changed their" : "made a"} conflict-of-interest declaration: ${names.length === 0 ? "no conflicts" : `conflict with ${names.join(", ")}`}${notes ? `. Note: ${notes}` : ""}.`,
      workspaceName: "workspace",
      companyId: project.companyId,
      projectId: args.projectId,
      createdAt: now,
    });
    return { conflictVendorIds: vendorIds, declaredAt: record.declaredAt, updatedAt: now };
  },
});

/** For Consultants and company admins: every assigned scorer and what they declared. */
export const listProjectConflictDeclarations = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");
    const access = await loadProjectAccess(ctx, args.projectId, identity);
    if (access.isVendorIdentity || !(access.companyAdmin || access.consultant)) throw new Error("Project access denied");
    const vendors = await getProjectVendors(ctx, access.project);
    const vendorName = new Map(vendors.map((vendor) => [String(vendor.vendorId), vendor.vendorName]));
    const declarations = await loadConflictDeclarations(ctx, args.projectId);
    const scorers = (await ctx.db.query("projectMembers")
      .withIndex("by_company_project", (q) => q.eq("companyId", access.project.companyId).eq("projectId", args.projectId))
      .take(200))
      .filter((row) => row.role === "company-scorer" && row.isActive);
    return await Promise.all(scorers.map(async (scorer) => {
      const declaration = declarations.find((row) => row.scorerUserId === scorer.userId) ?? null;
      return {
        scorerUserId: scorer.userId,
        scorerName: await getWorkspacePersonName(ctx, access.project.companyId, scorer.userId, scorer.displayName),
        declared: Boolean(declaration),
        conflictVendorNames: declaration ? declaration.conflictVendorIds.map((id) => vendorName.get(String(id)) ?? "Vendor no longer on this project") : [],
        notes: declaration?.notes ?? "",
        declaredAt: declaration?.declaredAt ?? null,
        updatedAt: declaration?.updatedAt ?? null,
      };
    }));
  },
});
