/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest({ schema, modules });
  const seeded = await t.mutation(internal.access.seedScenario, {
    companyAName: "Acme Health", companyBName: "Beta Logistics", projectAName: "HR Platform", projectBName: "Supply Chain",
  });
  const admin = t.withIdentity({ tokenIdentifier: "beta-admin", name: "Beta Admin" });
  const scorer = t.withIdentity({ tokenIdentifier: "beta-scorer", name: "Beta Scorer" });
  const northwind = t.withIdentity({ tokenIdentifier: "northwind-vendor", name: "Northwind Labs" });
  const southwind = t.withIdentity({ tokenIdentifier: "southwind-vendor", name: "Southwind Contact" });
  await admin.mutation(api.requirements.applyRequirementImport, {
    projectId: seeded.projectBId,
    rows: [{ id: "REQ-C1", text: "Single sign-on", type: "nfr", priority: 9, status: "active" }],
    confirm: true,
  });
  await t.run(async (ctx) => {
    const now = Date.now();
    const vendorId = await ctx.db.insert("vendorOrganizations", {
      companyId: seeded.companyBId, name: "Southwind Systems", status: "active", createdAt: now, updatedAt: now, createdByUserId: "beta-admin",
    });
    await ctx.db.insert("companyMembers", {
      companyId: seeded.companyBId, userId: "southwind-vendor", displayName: "Southwind Contact", role: "vendor", isActive: true, createdAt: now, vendorId,
    });
    await ctx.db.insert("projectVendors", { companyId: seeded.companyBId, projectId: seeded.projectBId, vendorId, createdAt: now });
  });
  const ask = (who: typeof northwind, question: string) =>
    who.mutation((api as any).clarifications.askClarification, { projectId: seeded.projectBId, requirementId: "REQ-C1", question });
  const vendorView = async (who: typeof northwind) =>
    (await who.query((api as any).scores.listVendorAnswerRequirements, { projectId: seeded.projectBId })).rows[0].clarifications;
  const staffView = (who: typeof admin) => who.query((api as any).clarifications.listProjectClarifications, { projectId: seeded.projectBId });
  return { seeded, admin, scorer, northwind, southwind, ask, vendorView, staffView };
}

describe("Clarification log", () => {
  test("a shared answer reaches every vendor and scorers, without saying who asked", async () => {
    const { admin, scorer, northwind, southwind, ask, vendorView, staffView } = await setup();
    const { clarificationId } = await ask(northwind, "Do you support Azure AD?");

    // Before an answer: only the asking vendor sees the question.
    expect(await vendorView(northwind)).toHaveLength(1);
    expect(await vendorView(southwind)).toHaveLength(0);

    await admin.mutation((api as any).clarifications.answerClarification, { clarificationId, answer: "Yes, Azure AD (Entra ID) is required.", answerPrivately: false });

    const south = await vendorView(southwind);
    expect(south).toHaveLength(1);
    expect(south[0]).toMatchObject({ question: "Do you support Azure AD?", answer: "Yes, Azure AD (Entra ID) is required.", askedByYou: false });
    expect(JSON.stringify(south)).not.toContain("Northwind");

    const scorerView = await staffView(scorer);
    expect(scorerView.canAnswer).toBe(false);
    expect(scorerView.items[0]).toMatchObject({ answer: "Yes, Azure AD (Entra ID) is required.", vendorName: null });

    const adminView = await staffView(admin);
    expect(adminView.canAnswer).toBe(true);
    expect(adminView.items[0].vendorName).toBe("Northwind Labs");
  });

  test("a private answer reaches only the vendor who asked", async () => {
    const { admin, scorer, northwind, southwind, ask, vendorView, staffView } = await setup();
    const { clarificationId } = await ask(northwind, "Can we send our pricing separately?");
    await admin.mutation((api as any).clarifications.answerClarification, { clarificationId, answer: "Yes, email it to the project lead.", answerPrivately: true });
    expect((await vendorView(northwind))[0]).toMatchObject({ answer: "Yes, email it to the project lead.", isPrivate: true });
    expect(await vendorView(southwind)).toHaveLength(0);
    expect((await staffView(scorer)).items).toHaveLength(0);
  });

  test("only vendors ask, only admins answer, and empty text is refused", async () => {
    const { seeded, admin, scorer, northwind, ask } = await setup();
    await expect(ask(northwind, "   ")).rejects.toThrow("Type your question first.");
    await expect(scorer.mutation((api as any).clarifications.askClarification, {
      projectId: seeded.projectBId, requirementId: "REQ-C1", question: "Scorer question",
    })).rejects.toThrow("Only vendors can ask clarification questions.");
    const { clarificationId } = await ask(northwind, "Another question");
    await expect(scorer.mutation((api as any).clarifications.answerClarification, { clarificationId, answer: "No", answerPrivately: false })).rejects.toThrow();
    await expect(admin.mutation((api as any).clarifications.answerClarification, { clarificationId, answer: " ", answerPrivately: false })).rejects.toThrow("Type the answer first.");
  });
});
