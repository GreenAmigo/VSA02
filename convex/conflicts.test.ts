/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest({ schema, modules });
  const seeded = await t.mutation(internal.access.seedScenario, {
    companyAName: "Acme Health", companyBName: "Beta Logistics", projectAName: "HR Platform", projectBName: "Supply Chain",
  });
  const admin = t.withIdentity({ tokenIdentifier: "beta-admin", name: "Beta Admin" });
  const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer", name: "Beta Scorer" });
  await admin.mutation((api as any).admin.updateWorkspacePersonDepartment, {
    companyId: seeded.companyBId,
    userId: "beta-scorer",
    departmentId: (await admin.query((api as any).admin.listWorkspaceDepartments, { companyId: seeded.companyBId }))[0].departmentId,
  });
  await admin.mutation(api.requirements.applyRequirementImport, {
    projectId: seeded.projectBId,
    rows: [{ id: "R1", text: "Must", type: "user-story", priority: 9 }],
    confirm: true,
  });
  const vendorId = await t.run(async (ctx) => {
    // Start without the test data's ready-made declaration.
    for (const row of await ctx.db.query("conflictDeclarations").collect()) await ctx.db.delete(row._id);
    const member = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "northwind-vendor"))
      .first();
    return member!.vendorId as Id<"vendorOrganizations">;
  });
  const declare = (conflictVendorIds: Id<"vendorOrganizations">[], who = scorer) =>
    who.mutation((api as any).conflicts.declareConflicts, { projectId: seeded.projectBId, conflictVendorIds });
  const score = () => scorer.mutation((api as any).scores.saveScorerScore, {
    projectId: seeded.projectBId, vendorUserId: "northwind-vendor", requirementId: "R1", score: 1,
  });
  const mustTotal = async () => {
    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    return dashboard.vendors[0].totals.scorers.must;
  };
  return { t, seeded, admin, scorer, vendorId, declare, score, mustTotal };
}

describe("Conflict-of-interest declarations", () => {
  test("a scorer must declare before scoring", async () => {
    const { declare, score } = await setup();
    await expect(score()).rejects.toThrow("Declare any conflicts of interest before you score.");
    await declare([]);
    await score();
  });

  test("a declared conflict blocks scoring that vendor, and earlier scores stop counting", async () => {
    const { seeded, admin, vendorId, declare, score, mustTotal } = await setup();
    await declare([]);
    await score();
    expect(await mustTotal()).toBe(9);

    await declare([vendorId]);
    await expect(score()).rejects.toThrow("You declared a conflict of interest with this vendor, so you can't score them.");
    expect(await mustTotal()).toBe(0);

    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.vendors[0].scorerProgress[0].conflicted).toBe(true);
    expect(dashboard.vendors[0].expectedScorers).toBe(0);
  });

  test("admins see every assigned scorer's declaration; scorers and vendors can't list them", async () => {
    const { t, seeded, admin, scorer, vendorId, declare } = await setup();
    let rows = await admin.query((api as any).conflicts.listProjectConflictDeclarations, { projectId: seeded.projectBId });
    expect(rows).toEqual([expect.objectContaining({ scorerUserId: "beta-scorer", declared: false })]);
    await declare([vendorId]);
    rows = await admin.query((api as any).conflicts.listProjectConflictDeclarations, { projectId: seeded.projectBId });
    expect(rows[0]).toMatchObject({ declared: true, conflictVendorNames: ["Northwind Labs"] });

    await expect(scorer.query((api as any).conflicts.listProjectConflictDeclarations, { projectId: seeded.projectBId })).rejects.toThrow();
    const vendor = t.withIdentity({ tokenIdentifier: "northwind-vendor" });
    await expect(declare([], vendor)).rejects.toThrow("Only assigned scorers declare conflicts of interest.");
  });
});
