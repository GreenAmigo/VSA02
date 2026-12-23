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
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const member = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "northwind-vendor"))
      .first();
    const southwind = await ctx.db.insert("vendorOrganizations", {
      companyId: seeded.companyBId, name: "Southwind Systems", status: "active", createdAt: now, updatedAt: now, createdByUserId: "beta-admin",
    });
    await ctx.db.insert("companyMembers", {
      companyId: seeded.companyBId, userId: "southwind-vendor", displayName: "Southwind Contact", role: "vendor", isActive: true, createdAt: now, vendorId: southwind,
    });
    await ctx.db.insert("projectVendors", { companyId: seeded.companyBId, projectId: seeded.projectBId, vendorId: southwind, createdAt: now });
    // Start this project at the RFP stage, like a new project.
    await ctx.db.patch(seeded.projectBId, { selectionStage: "rfp" });
    return { northwind: member!.vendorId as Id<"vendorOrganizations">, southwind };
  });
  const workboard = () => scorer.query((api as any).scores.getScorerWorkboard, { projectId: seeded.projectBId });
  const score = (vendorUserId: string) => scorer.mutation((api as any).scores.saveScorerScore, {
    projectId: seeded.projectBId, vendorUserId, requirementId: "R1", score: 1,
  });
  return { t, seeded, admin, scorer, ...ids, workboard, score };
}

describe("Selection stages and the demo shortlist", () => {
  test("at the RFP stage scorers see no vendors and can't score", async () => {
    const { workboard, score } = await setup();
    const board = await workboard();
    expect(board.selectionStage).toBe("rfp");
    expect(board.vendors).toHaveLength(0);
    await expect(score("northwind-vendor")).rejects.toThrow("Scoring opens once the project moves to the Demos stage.");
  });

  test("moving to Demos opens scoring for shortlisted vendors only", async () => {
    const { seeded, admin, northwind, workboard, score } = await setup();
    await admin.mutation((api as any).selection.moveToDemos, { projectId: seeded.projectBId, shortlistedVendorIds: [northwind] });
    const board = await workboard();
    expect(board.vendors.map((row: any) => row.vendorName)).toEqual(["Northwind Labs"]);
    await score("northwind-vendor");
    await expect(score("southwind-vendor")).rejects.toThrow();

    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.selectionStage).toBe("demos");
    expect(dashboard.vendors.find((row: any) => row.vendorName === "Southwind Systems")?.shortlisted).toBe(false);
    expect(dashboard.leader.scorers.vendorIds).toEqual([northwind]);
  });

  test("the shortlist can change during demos, but never to nobody, and going back needs no scores", async () => {
    const { seeded, admin, northwind, southwind, score } = await setup();
    await expect(admin.mutation((api as any).selection.moveToDemos, { projectId: seeded.projectBId, shortlistedVendorIds: [] }))
      .rejects.toThrow("Shortlist at least one vendor for the demos.");
    await admin.mutation((api as any).selection.moveToDemos, { projectId: seeded.projectBId, shortlistedVendorIds: [northwind] });
    await admin.mutation((api as any).selection.setVendorShortlisted, { projectId: seeded.projectBId, vendorId: southwind, shortlisted: true });
    await expect(admin.mutation((api as any).selection.setVendorShortlisted, { projectId: seeded.projectBId, vendorId: northwind, shortlisted: false }))
      .resolves.toBeTruthy();
    await expect(admin.mutation((api as any).selection.setVendorShortlisted, { projectId: seeded.projectBId, vendorId: southwind, shortlisted: false }))
      .rejects.toThrow("At least one vendor must stay on the shortlist.");
    await admin.mutation((api as any).selection.setVendorShortlisted, { projectId: seeded.projectBId, vendorId: northwind, shortlisted: true });
    await score("northwind-vendor");
    await expect(admin.mutation((api as any).selection.moveBackToRfp, { projectId: seeded.projectBId }))
      .rejects.toThrow("Scorers have already started scoring");
  });

  test("older projects with no stage keep scoring open with every vendor shortlisted", async () => {
    const { t, seeded, workboard } = await setup();
    await t.run(async (ctx) => { await ctx.db.patch(seeded.projectBId, { selectionStage: undefined }); });
    expect((await workboard()).vendors.length).toBe(2);
  });
});
