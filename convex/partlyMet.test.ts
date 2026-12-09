/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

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
  const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer", name: "Beta Scorer" });
  const vendor = t.withIdentity({ tokenIdentifier: "northwind-vendor", name: "Northwind Labs" });

  await admin.mutation((api as any).admin.updateWorkspacePersonDepartment, {
    companyId: seeded.companyBId,
    userId: "beta-scorer",
    departmentId: (await admin.query((api as any).admin.listWorkspaceDepartments, { companyId: seeded.companyBId }))[0].departmentId,
  });
  await admin.mutation(api.requirements.applyRequirementImport, {
    projectId: seeded.projectBId,
    rows: [{ id: "REQ-P1", text: "Core capability", type: "user-story", priority: 9, status: "active" }],
    confirm: true,
  });

  const setScale = async (scoringScale: "met-not-met" | "three-point") => {
    const project = await admin.query(api.access.getProject, { projectId: seeded.projectBId }) as any;
    return admin.mutation(api.admin.updateProject, {
      companyId: seeded.companyBId,
      projectId: seeded.projectBId,
      name: project.name,
      scoringScale,
    });
  };
  const scorerSave = (score: 0 | 0.5 | 1, comment?: string) => scorer.mutation((api as any).scores.saveScorerScore, {
    projectId: seeded.projectBId, vendorUserId: "northwind-vendor", requirementId: "REQ-P1", score, comment,
  });
  const vendorSave = (score: 0 | 0.5 | 1, comment?: string) => vendor.mutation((api as any).scores.saveVendorAnswer, {
    projectId: seeded.projectBId, requirementId: "REQ-P1", score, comment,
  });
  return { t, seeded, admin, scorer, vendor, setScale, scorerSave, vendorSave };
}

describe("Partly met", () => {
  test("is refused on projects that use Met / Not met only", async () => {
    const { scorerSave, vendorSave } = await setup();
    await expect(scorerSave(0.5, "Only in the premium plan.")).rejects.toThrow("Partly met isn't switched on for this project.");
    await expect(vendorSave(0.5, "Only in the premium plan.")).rejects.toThrow("Partly met isn't switched on for this project.");
  });

  test("always needs a comment, for scorers and vendors", async () => {
    const { setScale, scorerSave, vendorSave } = await setup();
    await setScale("three-point");
    await expect(scorerSave(0.5)).rejects.toThrow("Add a comment explaining why this is only partly met.");
    await expect(scorerSave(0.5, "   ")).rejects.toThrow("Add a comment explaining why this is only partly met.");
    await expect(vendorSave(0.5)).rejects.toThrow("Add a comment explaining why this is only partly met.");
    await scorerSave(0.5, "Reporting needs a workaround.");
    await vendorSave(0.5, "Available from next release.");
  });

  test("a Partly met Must earns half its points on the dashboard", async () => {
    const { admin, seeded, setScale, scorerSave } = await setup();
    await setScale("three-point");
    await scorerSave(0.5, "Reporting needs a workaround.");
    const dashboard = await admin.query((api as any).dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.scoringScale).toBe("three-point");
    const northwind = dashboard.vendors.find((row: any) => row.totals.scorers.combined > 0);
    expect(northwind.totals.scorers.must).toBe(4.5);
  });

  test("the project can't go back to Met / Not met while Partly met scores exist", async () => {
    const { setScale, scorerSave } = await setup();
    await setScale("three-point");
    await scorerSave(0.5, "Reporting needs a workaround.");
    await expect(setScale("met-not-met")).rejects.toThrow("Some answers or scores are already Partly met");
    await scorerSave(1, "Confirmed in the demo.");
    await setScale("met-not-met");
  });
});
