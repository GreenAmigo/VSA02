/// <reference types="vite/client" />

import { describe, expect, test } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { loadProjectAccess } from "./projectAccess";
import { api } from "./_generated/api";

const modules: Record<string, () => Promise<unknown>> = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest({ schema, modules });
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const company = await ctx.db.insert("companies", { name: "Client", slug: "client", createdBy: "seed", createdAt: now, isActive: true });
    const otherCompany = await ctx.db.insert("companies", { name: "Other", slug: "other", createdBy: "seed", createdAt: now, isActive: true });
    const project = await ctx.db.insert("projects", { companyId: company, name: "Project", createdBy: "seed", createdAt: now, status: "active" });
    const vendorOrg = await ctx.db.insert("vendorOrganizations", { companyId: company, name: "Acme", status: "active", createdByUserId: "seed", createdAt: now, updatedAt: now });
    await ctx.db.insert("projectVendors", { companyId: company, projectId: project, vendorId: vendorOrg, createdAt: now });
    await ctx.db.insert("consultants", { userId: "user_consultant", displayName: "Consultant", isActive: true, grantedAt: now });
    const member = (userId: string, role: "company-admin" | "company-scorer" | "vendor", companyId = company, email?: string) =>
      ctx.db.insert("companyMembers", { companyId, userId, displayName: userId, role, isActive: true, createdAt: now, email, vendorId: role === "vendor" ? vendorOrg : undefined });
    await member("user_admin", "company-admin", company, "admin@client.example");
    await member("user_scorer", "company-scorer");
    await member("user_admin_scorer", "company-admin");
    await member("user_other_admin", "company-admin", otherCompany);
    await member("user_vendor", "vendor");
    await member("user_stale_vendor", "vendor");
    await member("user_stale_vendor", "company-admin");
    const projectMember = (userId: string, role: "company-admin" | "company-scorer") =>
      ctx.db.insert("projectMembers", { companyId: company, projectId: project, userId, role, displayName: userId, isActive: true, createdAt: now });
    await projectMember("user_scorer", "company-scorer");
    await projectMember("user_admin_scorer", "company-scorer");
    await projectMember("user_stale_vendor", "company-admin");
    await projectMember("user_project_only_admin", "company-admin");
    return { project };
  });
  const access = (identity: { tokenIdentifier?: string; subject?: string; email?: string; emailVerified?: boolean }) =>
    t.run((ctx) => loadProjectAccess(ctx, ids.project, identity));
  return { t, ...ids, access };
}

describe("shared project access", () => {
  test("a Consultant who is not a project member can manage the project", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_consultant" });
    expect(result.canManage).toBe(true);
    expect(result.consultant?.userId).toBe("user_consultant");
  });

  test("a company admin who is not a project member can manage the project", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_admin" });
    expect(result.canManage).toBe(true);
    expect(result.projectMember).toBeNull();
  });

  test("an assigned scorer can view but not manage", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_scorer" });
    expect(result.canView).toBe(true);
    expect(result.canManage).toBe(false);
  });

  test("a company admin who is also an assigned scorer keeps both facts", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_admin_scorer" });
    expect(result.canManage).toBe(true);
    expect(result.projectMember?.role).toBe("company-scorer");
  });

  test("an assigned vendor contact can view only as a vendor", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_vendor" });
    expect(result.isVendorIdentity).toBe(true);
    expect(result.vendor?.organization.name).toBe("Acme");
    expect(result.canView).toBe(true);
    expect(result.canManage).toBe(false);
  });

  test("a vendor with an old admin row never gets admin powers", async () => {
    const { access } = await setup();
    const result = await access({ tokenIdentifier: "user_stale_vendor" });
    expect(result.isVendorIdentity).toBe(true);
    expect(result.canManage).toBe(false);
    expect(result.companyAdmin).toBeNull();
    expect(result.projectMember).toBeNull();
  });

  test("another company's admin and strangers get nothing", async () => {
    const { access } = await setup();
    for (const tokenIdentifier of ["user_other_admin", "user_stranger"]) {
      const result = await access({ tokenIdentifier });
      expect(result.canView).toBe(false);
      expect(result.canManage).toBe(false);
    }
  });

  test("an email only counts when it is verified", async () => {
    const { access } = await setup();
    const impostor = await access({ tokenIdentifier: "user_impostor", email: "admin@client.example", emailVerified: false });
    expect(impostor.canManage).toBe(false);
    const verified = await access({ tokenIdentifier: "user_new_login", email: "admin@client.example", emailVerified: true });
    expect(verified.canManage).toBe(true);
  });

  test("a missing project is reported clearly", async () => {
    const { t, project } = await setup();
    await t.run(async (ctx) => ctx.db.delete(project));
    await expect(t.run((ctx) => loadProjectAccess(ctx, project, { tokenIdentifier: "user_admin" }))).rejects.toThrow("Project not found");
  });

  test("dashboard: Consultants and company admins only (not vendors, scorers or project-level-only admins)", async () => {
    const { t, project } = await setup();
    const dashboard = (tokenIdentifier: string) => t.withIdentity({ tokenIdentifier }).query(api.dashboard.getProjectDashboard, { projectId: project });
    await expect(dashboard("user_consultant")).resolves.toBeDefined();
    await expect(dashboard("user_admin")).resolves.toBeDefined();
    await expect(dashboard("user_admin_scorer")).resolves.toBeDefined();
    for (const refused of ["user_scorer", "user_vendor", "user_stale_vendor", "user_project_only_admin", "user_other_admin", "user_stranger"]) {
      await expect(dashboard(refused)).rejects.toThrow("Only consultants and company admins can review vendor responses");
    }
  });

  test("scorer workboard: assigned scorers only; vendors and unassigned admins are refused", async () => {
    const { t, project } = await setup();
    const workboard = (tokenIdentifier: string) => t.withIdentity({ tokenIdentifier }).query(api.scores.getScorerWorkboard, { projectId: project });
    const scorer = await workboard("user_scorer");
    expect(scorer.activeScopeKey).toBe("individual:user_scorer");
    const adminScorer = await workboard("user_admin_scorer");
    expect(adminScorer.activeScopeKey).toBe("individual:user_admin_scorer");
    for (const refused of ["user_vendor", "user_stale_vendor", "user_admin", "user_consultant", "user_stranger"]) {
      await expect(workboard(refused)).rejects.toThrow("Only assigned scorers can score this project");
    }
  });

  test("requirement priorities: Consultants and company admins pass the access check; others are refused", async () => {
    const { t, project } = await setup();
    const change = (tokenIdentifier: string) => t.withIdentity({ tokenIdentifier })
      .mutation(api.requirements.updateRequirementPriority, { projectId: project, requirementId: "REQ-404", priority: 9 });
    // Passing the access check means the next error is about the missing requirement.
    for (const allowed of ["user_consultant", "user_admin", "user_project_only_admin"]) {
      await expect(change(allowed)).rejects.toThrow("Requirement not found");
    }
    for (const refused of ["user_scorer", "user_vendor", "user_stale_vendor", "user_other_admin", "user_stranger"]) {
      await expect(change(refused)).rejects.toThrow("Only consultants and company admins can change priorities");
    }
  });

  test("project page and member list: the right people get in", async () => {
    const { t, project } = await setup();
    const asUser = (tokenIdentifier: string) => t.withIdentity({ tokenIdentifier });
    await expect(asUser("user_admin").query(api.access.getProject, { projectId: project })).resolves.toMatchObject({ _id: project });
    await expect(asUser("user_consultant").query(api.access.getProject, { projectId: project })).resolves.toMatchObject({ _id: project });
    await expect(asUser("user_other_admin").query(api.access.getProject, { projectId: project })).rejects.toThrow("Project access denied");

    await expect(asUser("user_scorer").query(api.admin.listProjectMembers, { projectId: project })).resolves.toBeDefined();
    await expect(asUser("user_admin").query(api.admin.listProjectMembers, { projectId: project })).resolves.toBeDefined();
    const vendorView = await asUser("user_vendor").query(api.admin.listProjectMembers, { projectId: project });
    expect(vendorView).toHaveLength(1);
    expect(vendorView[0].role).toBe("vendor");
    await expect(asUser("user_other_admin").query(api.admin.listProjectMembers, { projectId: project })).rejects.toThrow("Project access denied");
  });
});
