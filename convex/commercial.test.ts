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
  const vendorId = await t.run(async (ctx) => {
    const member = await ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", seeded.companyBId).eq("userId", "northwind-vendor"))
      .first();
    return member!.vendorId as Id<"vendorOrganizations">;
  });
  return { t, seeded, admin, vendorId };
}

describe("Commercial comparison", () => {
  test("an admin enters costs; the dashboard shows the period total in the project's currency", async () => {
    const { admin, seeded, vendorId } = await setup();
    await admin.mutation((api as any).commercial.setVendorCosts, {
      projectId: seeded.projectBId, vendorId, oneOffCost: 25000, annualCost: 12000, notes: "Includes training",
    });
    let dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.commercial).toMatchObject({ currency: "GBP", periodYears: 5, cheapestVendorIds: [vendorId] });
    expect(dashboard.commercial.vendors[0]).toMatchObject({ oneOffCost: 25000, annualCost: 12000, periodTotal: 85000, notes: "Includes training" });

    await admin.mutation((api as any).commercial.updateCommercialSettings, { projectId: seeded.projectBId, costCurrency: "EUR", costPeriodYears: 3 });
    dashboard = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(dashboard.commercial).toMatchObject({ currency: "EUR", periodYears: 3 });
    expect(dashboard.commercial.vendors[0].periodTotal).toBe(61000);
  });

  test("costs are never added into the fit score", async () => {
    const { admin, seeded, vendorId } = await setup();
    const before = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    await admin.mutation((api as any).commercial.setVendorCosts, { projectId: seeded.projectBId, vendorId, oneOffCost: 1, annualCost: 1 });
    const after = await admin.query(api.dashboard.getProjectDashboard, { projectId: seeded.projectBId });
    expect(after.vendors[0].totals).toEqual(before.vendors[0].totals);
  });

  test("only Consultants and company admins can enter costs, and the period must be 1 to 10 years", async () => {
    const { t, admin, seeded, vendorId } = await setup();
    const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer", name: "Beta Scorer" });
    const vendor = t.withIdentity({ tokenIdentifier: "northwind-vendor", name: "Northwind" });
    for (const who of [scorer, vendor]) {
      await expect(who.mutation((api as any).commercial.setVendorCosts, { projectId: seeded.projectBId, vendorId, oneOffCost: 1, annualCost: 1 })).rejects.toThrow();
    }
    await expect(admin.mutation((api as any).commercial.updateCommercialSettings, { projectId: seeded.projectBId, costCurrency: "GBP", costPeriodYears: 0 }))
      .rejects.toThrow("The comparison period must be a whole number of years from 1 to 10.");
    await expect(admin.mutation((api as any).commercial.setVendorCosts, { projectId: seeded.projectBId, vendorId, oneOffCost: -5, annualCost: 1 }))
      .rejects.toThrow("The one-off cost must be zero or more.");
  });
});
