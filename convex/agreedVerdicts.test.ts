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
    companyAName: "Acme Health",
    companyBName: "Beta Logistics",
    projectAName: "HR Platform",
    projectBName: "Supply Chain",
  });
  const admin = t.withIdentity({ tokenIdentifier: "beta-admin", name: "Beta Admin" });
  await admin.mutation(api.requirements.applyRequirementImport, {
    projectId: seeded.projectBId,
    rows: [
      { id: "R1", text: "Must, split", type: "user-story", priority: 9 },
      { id: "R2", text: "Must, agreed by scorers", type: "user-story", priority: 9 },
    ],
    confirm: true,
  });
  const vendorId = await t.run(async (ctx) => {
    const member = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "northwind-vendor"))
      .first();
    const vendorId = member!.vendorId as Id<"vendorOrganizations">;
    await ctx.db.insert("projectMembers", {
      companyId: seeded.companyBId, projectId: seeded.projectBId, userId: "beta-scorer-2",
      role: "company-scorer", displayName: "Beta Scorer 2", isActive: true, createdAt: 1,
    });
    const score = (requirementId: string, scorer: string, value: 0 | 1) => ctx.db.insert("scorerScores", {
      companyId: seeded.companyBId, projectId: seeded.projectBId, vendorUserId: "northwind-vendor", vendorId,
      scorerScopeKey: `individual:${scorer}`, scorerScopeLabel: scorer, scorerScopeType: "individual",
      requirementId, score: value, enteredByUserId: scorer, enteredByDisplayName: scorer, enteredAt: 1, updatedAt: 1,
    });
    await score("R1", "beta-scorer", 1); await score("R1", "beta-scorer-2", 0);
    await score("R2", "beta-scorer", 1); await score("R2", "beta-scorer-2", 1);
    return vendorId;
  });
  const verdict = (requirementId: string, value: 0 | 0.5 | 1, reason: string, who = admin) =>
    who.mutation((api as any).agreedVerdicts.setAgreedVerdict, { projectId: seeded.projectBId, vendorId, requirementId, verdict: value, reason });
  const mustTotal = async () => {
    const dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    return dashboard.vendors.find((row: any) => row.vendorId === vendorId)!.totals;
  };
  return { t, seeded, admin, vendorId, verdict, mustTotal };
}

describe("Split requirements", () => {
  test("a recorded verdict replaces the scorers' result on the dashboard and in the report", async () => {
    const { admin, seeded, verdict, mustTotal } = await setup();
    expect((await mustTotal()).scorers.must).toBe(18); // R1 50/50 counts as Met, R2 Met
    expect((await mustTotal()).coverage.splitUnresolved).toBe(1);

    await verdict("R1", 0, "Agreed at moderation: needs a paid add-on.");
    const totals = await mustTotal();
    expect(totals.scorers.must).toBe(9);
    expect(totals.coverage.splitUnresolved).toBe(0);
    expect(totals.coverage.agreed).toBe(1);

    const report = await admin.query((api as any).report.getProjectReport, { projectId: seeded.projectBId });
    expect(report.agreedVerdicts).toHaveLength(1);
    expect(report.agreedVerdicts[0]).toMatchObject({ requirementId: "R1", verdict: 0, reason: "Agreed at moderation: needs a paid add-on." });
    const r1 = report.comparison.find((row: any) => row.requirementId === "R1");
    expect(r1.cells[0]).toMatchObject({ scorerVerdict: 0, isSplit: true, hasAgreedVerdict: true });
  });

  test("needs a reason, a split, and an admin", async () => {
    const { t, verdict } = await setup();
    await expect(verdict("R1", 0, "  ")).rejects.toThrow("Add a reason for the agreed verdict.");
    await expect(verdict("R2", 0, "Overrule")).rejects.toThrow("An agreed verdict can only be recorded where the scorers are split.");
    await expect(verdict("R1", 0.5, "Halfway")).rejects.toThrow("Partly met isn't switched on for this project.");
    const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer", name: "Beta Scorer" });
    await expect(verdict("R1", 0, "Scorer trying", scorer)).rejects.toThrow();
  });

  test("removing the verdict brings the scorers' result back", async () => {
    const { admin, seeded, vendorId, verdict, mustTotal } = await setup();
    await verdict("R1", 0, "Agreed at moderation.");
    await admin.mutation((api as any).agreedVerdicts.clearAgreedVerdict, { projectId: seeded.projectBId, vendorId, requirementId: "R1" });
    expect((await mustTotal()).scorers.must).toBe(18);
    expect((await mustTotal()).coverage.splitUnresolved).toBe(1);
  });
});
