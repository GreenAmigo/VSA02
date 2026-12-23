/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

async function setup(options: { withSetup: boolean; declared?: boolean }) {
  const t = convexTest({ schema, modules });
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const company = await ctx.db.insert("companies", { name: "Client", slug: "client", createdBy: "seed", createdAt: now, isActive: true });
    const otherCompany = await ctx.db.insert("companies", { name: "Other", slug: "other", createdBy: "seed", createdAt: now, isActive: true });
    const project = await ctx.db.insert("projects", { companyId: company, name: "HR System", createdBy: "seed", createdAt: now, status: "active" });
    await ctx.db.insert("consultants", { userId: "user_consultant", displayName: "Consultant", isActive: true, grantedAt: now });
    const vendorOrg = await ctx.db.insert("vendorOrganizations", { companyId: company, name: "Acme", status: "active", createdByUserId: "seed", createdAt: now, updatedAt: now });
    const member = (userId: string, role: "company-admin" | "company-scorer" | "vendor", companyId = company) =>
      ctx.db.insert("companyMembers", { companyId, userId, displayName: userId, role, isActive: true, createdAt: now, vendorId: role === "vendor" ? vendorOrg : undefined });
    await member("user_admin", "company-admin");
    await member("user_scorer", "company-scorer");
    await member("user_vendor", "vendor");
    await member("user_other_admin", "company-admin", otherCompany);
    await ctx.db.insert("workspaceInvites", {
      companyId: company, email: "new.scorer@client.example", displayName: "New Scorer", role: "company-scorer",
      status: "invited", invitedByUserId: "user_admin", invitedAt: now, expiresAt: now + 7 * 24 * 3600 * 1000,
    });
    if (options.withSetup) {
      for (const [requirementId, priority] of [["REQ-1", 9], ["REQ-2", 3]] as const) {
        await ctx.db.insert("requirements", { companyId: company, projectId: project, requirementId, text: requirementId, type: "user-story", priority, status: "active", createdAt: now });
      }
      await ctx.db.insert("projectVendors", { companyId: company, projectId: project, vendorId: vendorOrg, createdAt: now });
      await ctx.db.insert("projectMembers", { companyId: company, projectId: project, userId: "user_scorer", role: "company-scorer", displayName: "Scorer", isActive: true, createdAt: now });
      if (options.declared !== false) {
        await ctx.db.insert("conflictDeclarations", { companyId: company, projectId: project, scorerUserId: "user_scorer", scorerDisplayName: "Scorer", conflictVendorIds: [], declaredAt: now, updatedAt: now });
      }
    }
    return { company, project };
  });
  const todos = (tokenIdentifier: string) =>
    t.withIdentity({ tokenIdentifier }).query(api.todo.getMyWorkspaceTodos, { companyId: ids.company });
  return { t, ...ids, todos };
}

describe("My to-do", () => {
  test("an admin sees the setup gaps of a new project and the pending invitation", async () => {
    const { todos } = await setup({ withSetup: false });
    const result = await todos("user_admin");
    const titles = result.items.map((item) => item.title);
    expect(titles).toEqual(expect.arrayContaining([
      "Add requirements",
      "Assign scorers",
      "Add vendors",
      "1 invitation hasn't been accepted yet",
    ]));
    expect(result.actionCount).toBe(4);
  });

  test("a vendor contact is asked to answer, with nothing about other people", async () => {
    const { todos } = await setup({ withSetup: true });
    const result = await todos("user_vendor");
    expect(result.items.map((item) => item.title)).toEqual(["Answer 2 of 2 requirements"]);
    expect(result.items[0].href).toContain("/answer-requirements");
  });

  test("a scorer is asked to score each vendor, and told when the vendor hasn't submitted", async () => {
    const { todos } = await setup({ withSetup: true });
    const result = await todos("user_scorer");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      role: "scorer",
      title: "Score Acme: 2 of 2 left",
      detail: "This vendor hasn't submitted their answers yet.",
    });
  });

  test("a scorer who hasn't declared conflicts of interest is asked to first", async () => {
    const { todos } = await setup({ withSetup: true, declared: false });
    const result = await todos("user_scorer");
    expect(result.items.map((item) => item.title)).toEqual(["Declare any conflicts of interest", "Score Acme: 2 of 2 left"]);
  });

  test("an admin of a set-up project is told which vendors haven't submitted", async () => {
    const { todos } = await setup({ withSetup: true });
    const result = await todos("user_admin");
    const submissions = result.items.find((item) => item.title === "1 of 1 vendor hasn't submitted");
    expect(submissions?.detail).toBe("Acme");
    expect(result.items.some((item) => item.title === "Add requirements")).toBe(false);
  });

  test("other companies' admins and strangers see nothing", async () => {
    const { todos } = await setup({ withSetup: true });
    for (const tokenIdentifier of ["user_other_admin", "user_stranger"]) {
      const result = await todos(tokenIdentifier);
      expect(result.items).toEqual([]);
      expect(result.actionCount).toBe(0);
    }
  });

  test("only Consultants get counts across workspaces", async () => {
    const { t, company } = await setup({ withSetup: false });
    const consultantCounts = await t.withIdentity({ tokenIdentifier: "user_consultant" }).query(api.todo.listConsultantTodoCounts, {});
    expect(consultantCounts.find((row) => row.companyId === company)?.actionCount).toBe(4);
    const adminCounts = await t.withIdentity({ tokenIdentifier: "user_admin" }).query(api.todo.listConsultantTodoCounts, {});
    expect(adminCounts).toEqual([]);
  });
});

describe("Getting started", () => {
  const setupSteps = async (withSetup: boolean) => {
    const context = await setup({ withSetup });
    const steps = (tokenIdentifier: string) =>
      context.t.withIdentity({ tokenIdentifier }).query(api.todo.getWorkspaceSetup, { companyId: context.company });
    return { ...context, steps };
  };

  test("an admin sees which first steps are done, ticked off from existing data", async () => {
    const { steps } = await setupSteps(false);
    const result = await steps("user_admin");
    expect(result?.steps.map((step) => [step.key, step.done])).toEqual([
      ["departments", false],
      ["people", true],
      ["vendors", true],
      ["project", true],
      ["projectReady", false],
    ]);
    expect(result?.doneCount).toBe(3);
    expect(result?.allDone).toBe(false);
    expect(result?.steps.find((step) => step.key === "projectReady")?.href).toContain("/projects/");
  });

  test("the automatic General department doesn't tick the departments step", async () => {
    const { t, company, steps } = await setupSteps(false);
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaceDepartments", { companyId: company, name: "General", createdByUserId: "seed", createdAt: Date.now(), isActive: true });
    });
    expect((await steps("user_admin"))?.steps[0]).toMatchObject({ key: "departments", done: false });
  });

  test("the list is complete once a department exists and a project has requirements, vendors and scorers", async () => {
    const { t, company, steps } = await setupSteps(true);
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaceDepartments", { companyId: company, name: "IT", createdByUserId: "seed", createdAt: Date.now(), isActive: true });
    });
    expect((await steps("user_consultant"))?.allDone).toBe(true);
  });

  test("scorers, vendors and admins of other workspaces get nothing", async () => {
    const { steps } = await setupSteps(true);
    expect(await steps("user_scorer")).toBeNull();
    expect(await steps("user_vendor")).toBeNull();
    expect(await steps("user_other_admin")).toBeNull();
  });
});
