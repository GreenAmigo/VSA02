// Commercial comparison: Consultants and company admins enter each vendor's quoted costs
// and the project's currency and comparison period.
import { mutation, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { assertVendorReviewAccess } from "./scores";
import { getProjectVendors } from "./projectVendors";
import { assertValidPeriodYears, cleanCost } from "./commercialMaths";

export async function loadVendorCosts(ctx: Pick<QueryCtx, "db">, projectId: Id<"projects">, vendorId: Id<"vendorOrganizations">): Promise<Doc<"vendorCosts"> | null> {
  return await ctx.db.query("vendorCosts")
    .withIndex("by_project_vendor", (q) => q.eq("projectId", projectId).eq("vendorId", vendorId))
    .first();
}

async function recordActivity(ctx: any, project: any, actorUserId: string, email: string | undefined, action: string, details: string) {
  await ctx.db.insert("activityLogs", {
    actorUserId, actorEmail: email, action, details, workspaceName: "workspace",
    companyId: project.companyId, projectId: project._id, createdAt: Date.now(),
  });
}

export const setVendorCosts = mutation({
  args: {
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    oneOffCost: v.number(),
    annualCost: v.number(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId, actorDisplayName } = await assertVendorReviewAccess(ctx, args.projectId);
    const vendor = (await getProjectVendors(ctx, project)).find((row) => row.vendorId === args.vendorId);
    if (!vendor) throw new Error("Vendor not assigned to this project");
    const oneOffCost = cleanCost(args.oneOffCost, "The one-off cost");
    const annualCost = cleanCost(args.annualCost, "The annual cost");
    const notes = args.notes?.trim().slice(0, 2000) || undefined;
    const now = Date.now();
    const record = {
      companyId: project.companyId, projectId: args.projectId, vendorId: args.vendorId,
      oneOffCost, annualCost, notes,
      updatedByUserId: actorUserId, updatedByDisplayName: actorDisplayName, updatedAt: now,
    };
    const existing = await loadVendorCosts(ctx, args.projectId, args.vendorId);
    if (existing) await ctx.db.patch(existing._id, record);
    else await ctx.db.insert("vendorCosts", record);
    await recordActivity(ctx, project, actorUserId, identity.email ?? undefined, "vendor_costs_set",
      `Costs for ${vendor.vendorName}: one-off ${oneOffCost}, annual ${annualCost}${existing ? ` (were ${existing.oneOffCost} and ${existing.annualCost})` : ""}.`);
    return { vendorId: args.vendorId, oneOffCost, annualCost, updatedAt: now };
  },
});

export const clearVendorCosts = mutation({
  args: { projectId: v.id("projects"), vendorId: v.id("vendorOrganizations") },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    const existing = await loadVendorCosts(ctx, args.projectId, args.vendorId);
    if (!existing) return { removed: false };
    await ctx.db.delete(existing._id);
    await recordActivity(ctx, project, actorUserId, identity.email ?? undefined, "vendor_costs_removed", `Removed the costs for vendor ${args.vendorId}.`);
    return { removed: true };
  },
});

export const updateCommercialSettings = mutation({
  args: {
    projectId: v.id("projects"),
    costCurrency: v.union(v.literal("GBP"), v.literal("EUR")),
    costPeriodYears: v.number(),
  },
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    assertValidPeriodYears(args.costPeriodYears);
    await ctx.db.patch(args.projectId, { costCurrency: args.costCurrency, costPeriodYears: args.costPeriodYears });
    await recordActivity(ctx, project, actorUserId, identity.email ?? undefined, "commercial_settings",
      `Commercial comparison: currency ${args.costCurrency}, period ${args.costPeriodYears} years.`);
    return { costCurrency: args.costCurrency, costPeriodYears: args.costPeriodYears };
  },
});
