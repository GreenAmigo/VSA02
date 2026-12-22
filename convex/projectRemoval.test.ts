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
  const vendor = t.withIdentity({ tokenIdentifier: "northwind-vendor", name: "Northwind Labs" });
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
    const member = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "northwind-vendor"))
      .first();
    const id = member!.vendorId as Id<"vendorOrganizations">;
    await ctx.db.insert("scorerScores", {
      companyId: seeded.companyBId, projectId: seeded.projectBId, vendorUserId: "northwind-vendor", vendorId: id,
      scorerScopeKey: "individual:beta-scorer", scorerScopeLabel: "Beta Scorer", scorerScopeType: "individual",
      requirementId: "R1", score: 1, enteredByUserId: "beta-scorer", enteredByDisplayName: "Beta Scorer", enteredAt: 1, updatedAt: 1,
    });
    return id;
  });
  const mustTotal = async () => {
    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    return dashboard.vendors.find((row: any) => row.vendorId === vendorId)?.totals.scorers.must ?? null;
  };
  return { t, seeded, admin, scorer, vendor, vendorId, mustTotal };
}

describe("Removing people and vendors from a project", () => {
  test("a removed scorer loses access and their scores stop counting; re-adding brings them back", async () => {
    const { seeded, admin, scorer, mustTotal } = await setup();
    expect(await mustTotal()).toBe(9);

    await admin.mutation((api as any).admin.removeProjectScorer, { companyId: seeded.companyBId, projectId: seeded.projectBId, userId: "beta-scorer" });
    expect(await mustTotal()).toBe(0);
    await expect(scorer.query((api as any).scores.getScorerWorkboard, { projectId: seeded.projectBId })).rejects.toThrow();
    const members = await admin.query(api.admin.listProjectMembers, { projectId: seeded.projectBId });
    expect(members.some((row: any) => row.userId === "beta-scorer")).toBe(false);

    await admin.mutation(api.admin.addProjectScorer, { companyId: seeded.companyBId, projectId: seeded.projectBId, userId: "beta-scorer" });
    expect(await mustTotal()).toBe(9);
  });

  test("a removed vendor's contact loses access; re-adding brings their answers back", async () => {
    const { seeded, admin, vendor, vendorId } = await setup();
    await vendor.mutation((api as any).scores.saveVendorAnswer, { projectId: seeded.projectBId, requirementId: "R1", score: 1, comment: "Yes" });

    await admin.mutation((api as any).admin.removeProjectVendor, { companyId: seeded.companyBId, projectId: seeded.projectBId, vendorId });
    await expect(vendor.query((api as any).scores.listVendorAnswerRequirements, { projectId: seeded.projectBId })).rejects.toThrow();
    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.vendors.some((row: any) => row.vendorId === vendorId)).toBe(false);

    await admin.mutation(api.admin.addProjectVendor, { companyId: seeded.companyBId, projectId: seeded.projectBId, vendorId });
    const panel = await vendor.query((api as any).scores.listVendorAnswerRequirements, { projectId: seeded.projectBId });
    expect(panel.rows[0]).toMatchObject({ score: 1, comment: "Yes" });
  });

  test("only Consultants and company admins can remove", async () => {
    const { seeded, scorer, vendorId } = await setup();
    await expect(scorer.mutation((api as any).admin.removeProjectVendor, { companyId: seeded.companyBId, projectId: seeded.projectBId, vendorId })).rejects.toThrow();
    await expect(scorer.mutation((api as any).admin.removeProjectScorer, { companyId: seeded.companyBId, projectId: seeded.projectBId, userId: "beta-scorer" })).rejects.toThrow();
  });
});
