// "My to-do": what the signed-in person needs to do in a workspace, worked out
// live from existing data (nothing extra is stored, so it is always up to date).
// Queries never read the clock: deadlines are returned as dates and the page
// shows "in 3 days" or "overdue" itself.
import { query, type QueryCtx } from "./_generated/server";
import { loadConflictDeclaration } from "./conflictData";
import { loadProjectClarifications } from "./clarificationData";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { findActiveConsultant, loadCompanyManager, loadProjectAccess, type AccessIdentity } from "./projectAccess";
import { buildProjectDashboard } from "./dashboard";
import { buildScorerWorkboardRows, buildVendorProgress, findScorerScopes } from "./scores";

export type TodoItem = {
  key: string;
  role: "admin" | "scorer" | "vendor";
  /** "action" items count towards the badge; "info" items are good news. */
  tone: "action" | "info";
  projectId: Id<"projects"> | null;
  projectName: string | null;
  title: string;
  detail: string | null;
  href: string;
  deadlineAt: number | null;
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function earliest(values: Array<number | null | undefined>) {
  const dates = values.filter((value): value is number => typeof value === "number");
  return dates.length > 0 ? Math.min(...dates) : null;
}

async function projectTodos(ctx: QueryCtx, project: Doc<"projects">, identity: AccessIdentity): Promise<TodoItem[]> {
  const access = await loadProjectAccess(ctx, project._id, identity);
  const base = `/workspaces/${project.companyId}`;
  const projectHref = `${base}/projects/${project._id}`;
  const items: TodoItem[] = [];
  const item = (partial: Omit<TodoItem, "projectId" | "projectName" | "detail" | "deadlineAt"> & Partial<TodoItem>): TodoItem => ({
    projectId: project._id, projectName: project.name, detail: null, deadlineAt: null, ...partial,
  });

  // Vendor contacts: answer, then submit.
  if (access.isVendorIdentity) {
    if (!access.vendor) return items;
    const progress = await buildVendorProgress(ctx, project, access.vendor.organization._id);
    if (progress.status === "submitted" || progress.totalRequirements === 0) return items;
    const left = progress.totalRequirements - progress.answeredCount;
    items.push(item({
      key: `vendor:${project._id}`,
      role: "vendor",
      tone: "action",
      title: left > 0
        ? `Answer ${left} of ${progress.totalRequirements} requirements`
        : "Submit your answers",
      href: `${projectHref}/answer-requirements`,
      deadlineAt: progress.deadlineAt,
    }));
    return items;
  }

  // Scorers (including admins who are also assigned as scorers).
  const scopes = await findScorerScopes(ctx, project, access.userIds);
  if (scopes.length > 0) {
    const rows = await buildScorerWorkboardRows(ctx, project, scopes[0].scopeKey);
    const scorerDeadlineAt = typeof project.scorerDeadline === "number" ? project.scorerDeadline : null;
    const scorerUserId = scopes[0].scopeKey.startsWith("individual:") ? scopes[0].scopeKey.slice("individual:".length) : null;
    const declaration = scorerUserId ? await loadConflictDeclaration(ctx, project._id, scorerUserId) : null;
    if (rows.length > 0 && scorerUserId && !declaration) {
      // Scoring needs a conflict-of-interest declaration first.
      items.push(item({
        key: `scorer:${project._id}:conflicts`,
        role: "scorer",
        tone: "action",
        title: "Declare any conflicts of interest",
        detail: "You'll be able to score once you've declared.",
        href: projectHref,
        deadlineAt: scorerDeadlineAt,
      }));
    }
    const conflictIds = new Set((declaration?.conflictVendorIds ?? []).map(String));
    for (const row of rows) {
      if (row.status === "completed" || row.totalRequirements === 0) continue;
      if (conflictIds.has(String(row.vendorId))) continue;
      const vendorProgress = await buildVendorProgress(ctx, project, row.vendorId);
      const left = Math.max(row.totalRequirements - row.answeredCount, 0);
      items.push(item({
        key: `scorer:${project._id}:${row.vendorId}`,
        role: "scorer",
        tone: "action",
        title: left > 0
          ? `Score ${row.vendorName}: ${left} of ${row.totalRequirements} left`
          : `Mark ${row.vendorName} as complete`,
        detail: vendorProgress.status === "submitted" ? null : "This vendor hasn't submitted their answers yet.",
        href: `${base}/scoring`,
        deadlineAt: scorerDeadlineAt,
      }));
    }
  }

  // Consultants and company admins: what is blocking the project.
  if (access.canManage) {
    const hasRequirement = await ctx.db.query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", project._id))
      .first();
    const dashboard = await buildProjectDashboard(ctx, project, project._id);

    if (!hasRequirement) {
      items.push(item({ key: `admin:${project._id}:requirements`, role: "admin", tone: "action", title: "Add requirements", href: projectHref }));
    }
    if (dashboard.assignedScorerCount === 0) {
      items.push(item({ key: `admin:${project._id}:scorers`, role: "admin", tone: "action", title: "Assign scorers", href: projectHref }));
    }
    if (dashboard.vendors.length === 0) {
      items.push(item({ key: `admin:${project._id}:vendors`, role: "admin", tone: "action", title: "Add vendors", href: projectHref }));
    }

    const notSubmitted = dashboard.vendors.filter((vendor) => vendor.submission.status !== "submitted");
    if (dashboard.vendors.length > 0 && notSubmitted.length > 0) {
      items.push(item({
        key: `admin:${project._id}:vendor-submissions`,
        role: "admin",
        tone: "action",
        title: `${notSubmitted.length} of ${plural(dashboard.vendors.length, "vendor", "vendors")} ${notSubmitted.length === 1 ? "hasn't" : "haven't"} submitted`,
        detail: notSubmitted.map((vendor) => vendor.vendorName).join(", "),
        href: `${projectHref}/dashboard`,
        deadlineAt: earliest(notSubmitted.map((vendor) => vendor.submission.deadlineAt)),
      }));
    }

    const unfinished = new Map<string, string>();
    for (const vendor of dashboard.vendors) {
      if (dashboard.selectionStage === "rfp" || !vendor.shortlisted) continue;
      if (vendor.submission.status !== "submitted") continue;
      for (const scorer of vendor.scorerProgress) {
        if (!scorer.completed && !scorer.conflicted) unfinished.set(scorer.userId, scorer.name);
      }
    }
    if (unfinished.size > 0) {
      items.push(item({
        key: `admin:${project._id}:scorers-unfinished`,
        role: "admin",
        tone: "action",
        title: `${plural(unfinished.size, "scorer is", "scorers are")} still scoring`,
        detail: [...unfinished.values()].join(", "),
        href: `${projectHref}/dashboard`,
        deadlineAt: dashboard.scorerDeadlineAt,
      }));
    }

    if (dashboard.selectionStage === "rfp" && dashboard.vendors.length > 0 && notSubmitted.length === 0) {
      items.push(item({
        key: `admin:${project._id}:shortlist`,
        role: "admin",
        tone: "action",
        title: "All vendors have submitted: shortlist for the demos",
        detail: "Move the project to the Demos stage and choose the shortlist; scoring then opens.",
        href: `${projectHref}#selection-stage`,
      }));
    }

    const openQuestions = (await loadProjectClarifications(ctx, project._id)).filter((row) => !row.answer);
    if (openQuestions.length > 0) {
      items.push(item({
        key: `admin:${project._id}:clarifications`,
        role: "admin",
        tone: "action",
        title: `${plural(openQuestions.length, "vendor question needs", "vendor questions need")} an answer`,
        detail: [...new Set(openQuestions.map((row) => row.requirementId))].join(", "),
        href: `${projectHref}#clarifications`,
      }));
    }

    const splitVendors = dashboard.vendors.filter((vendor) => vendor.totals.coverage.splitUnresolved > 0);
    const splitCount = splitVendors.reduce((sum, vendor) => sum + vendor.totals.coverage.splitUnresolved, 0);
    if (splitCount > 0) {
      items.push(item({
        key: `admin:${project._id}:split`,
        role: "admin",
        tone: "action",
        title: `${plural(splitCount, "split requirement needs", "split requirements need")} an agreed verdict`,
        detail: splitVendors.map((vendor) => `${vendor.vendorName} (${vendor.totals.coverage.splitUnresolved})`).join(", "),
        href: projectHref,
      }));
    }

    if (dashboard.vendors.length > 0 && dashboard.assignedScorerCount > 0 && !dashboard.leader.scorers.isProvisional) {
      items.push(item({
        key: `admin:${project._id}:report-ready`,
        role: "admin",
        tone: "info",
        title: "Scoring complete: the sign-off report is ready",
        href: `${projectHref}/report`,
      }));
    }
  }

  return items;
}

async function workspaceTodos(ctx: QueryCtx, companyId: Id<"companies">, identity: AccessIdentity): Promise<TodoItem[]> {
  const company = await ctx.db.get(companyId);
  if (!company || company.isActive === false) return [];

  const items: TodoItem[] = [];
  const projects = ctx.db.query("projects").withIndex("by_company", (q) => q.eq("companyId", companyId));
  for await (const project of projects) {
    if (project.isArchived) continue;
    items.push(...await projectTodos(ctx, project, identity));
  }

  const manager = await loadCompanyManager(ctx, companyId, identity);
  if (manager.canManage) {
    let pending = 0;
    const invites = ctx.db.query("workspaceInvites")
      .withIndex("by_company_status", (q) => q.eq("companyId", companyId).eq("status", "invited"));
    for await (const invite of invites) {
      if (invite.role !== "vendor") pending += 1;
    }
    if (pending > 0) {
      items.push({
        key: "admin:invitations",
        role: "admin",
        tone: "action",
        projectId: null,
        projectName: null,
        title: `${plural(pending, "invitation hasn't", "invitations haven't")} been accepted yet`,
        detail: "Resend them from the People page with Copy invitation or Open in email.",
        href: `/workspaces/${companyId}/people`,
        deadlineAt: null,
      });
    }
  }

  return items;
}

export const getMyWorkspaceTodos = query({
  args: { companyId: v.id("companies") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { items: [] as TodoItem[], actionCount: 0 };
    const items = await workspaceTodos(ctx, args.companyId, identity);
    return { items, actionCount: items.filter((entry) => entry.tone === "action").length };
  },
});

/** For Consultants' workspace list: how many things need attention in each workspace. */
export const listConsultantTodoCounts = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [] as Array<{ companyId: Id<"companies">; actionCount: number }>;
    // Only Consultants see counts across every workspace.
    if (!await findActiveConsultant(ctx, identity)) return [];
    const companies = await ctx.db.query("companies").take(500);
    const results: Array<{ companyId: Id<"companies">; actionCount: number }> = [];
    for (const company of companies) {
      if (company.isActive === false) continue;
      const items = await workspaceTodos(ctx, company._id, identity);
      results.push({ companyId: company._id, actionCount: items.filter((entry) => entry.tone === "action").length });
    }
    return results;
  },
});

export type WorkspaceSetupStep = {
  key: "departments" | "people" | "vendors" | "project" | "projectReady";
  title: string;
  detail: string;
  href: string;
  done: boolean;
};

/**
 * Getting started: the first things a new workspace needs, ticked off live from existing data.
 * Only Consultants and company admins get the steps; everyone else gets null.
 */
export const getWorkspaceSetup = query({
  args: { companyId: v.id("companies") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const company = await ctx.db.get(args.companyId);
    if (!company || company.isActive === false) return null;
    const manager = await loadCompanyManager(ctx, args.companyId, identity);
    if (!manager.canManage) return null;
    const base = `/workspaces/${args.companyId}`;

    let hasDepartment = false;
    for await (const department of ctx.db.query("workspaceDepartments").withIndex("by_company_name", (q) => q.eq("companyId", args.companyId))) {
      // Every new workspace starts with "General", so only a department someone added counts.
      if (department.isActive && department.name.trim().toLowerCase() !== "general") { hasDepartment = true; break; }
    }

    // People: a scorer or admin who is not a Consultant, or an invitation waiting to be accepted.
    let hasPeople = false;
    for (const role of ["company-scorer", "company-admin"] as const) {
      if (hasPeople) break;
      for await (const member of ctx.db.query("companyMembers").withIndex("by_company_role", (q) => q.eq("companyId", args.companyId).eq("role", role))) {
        if (!member.isActive) continue;
        const isConsultant = await ctx.db.query("consultants").withIndex("by_user", (q) => q.eq("userId", member.userId)).first();
        if (isConsultant && isConsultant.isActive !== false) continue;
        hasPeople = true;
        break;
      }
    }
    if (!hasPeople) {
      for await (const invite of ctx.db.query("workspaceInvites").withIndex("by_company_status", (q) => q.eq("companyId", args.companyId).eq("status", "invited"))) {
        if (invite.role !== "vendor") { hasPeople = true; break; }
      }
    }

    const hasVendor = Boolean(await ctx.db.query("vendorOrganizations")
      .withIndex("by_company_status", (q) => q.eq("companyId", args.companyId).eq("status", "active"))
      .first());

    let firstProject: Doc<"projects"> | null = null;
    let hasReadyProject = false;
    for await (const project of ctx.db.query("projects").withIndex("by_company", (q) => q.eq("companyId", args.companyId))) {
      if (project.isArchived) continue;
      firstProject ??= project;
      const hasRequirement = await ctx.db.query("requirements")
        .withIndex("by_company_project", (q) => q.eq("companyId", args.companyId).eq("projectId", project._id))
        .first();
      const hasProjectVendor = await ctx.db.query("projectVendors")
        .withIndex("by_company_project", (q) => q.eq("companyId", args.companyId).eq("projectId", project._id))
        .first();
      if (!hasRequirement || !hasProjectVendor) continue;
      const dashboard = await buildProjectDashboard(ctx, project, project._id);
      if (dashboard.assignedScorerCount > 0) { hasReadyProject = true; break; }
    }

    const steps: WorkspaceSetupStep[] = [
      { key: "departments", title: "Add departments", detail: "Rename General to your first real department, or add your own, for example IT, Finance and HR.", href: `${base}/departments`, done: hasDepartment },
      { key: "people", title: "Invite admins and scorers", detail: "The people who will score the vendors' answers.", href: `${base}/people`, done: hasPeople },
      { key: "vendors", title: "Add vendor organisations", detail: "The companies you are choosing between, and their contacts.", href: `${base}/vendors`, done: hasVendor },
      { key: "project", title: "Create a project", detail: "One project holds one selection: its requirements, vendors, scorers and deadlines.", href: `${base}/projects`, done: Boolean(firstProject) },
      {
        key: "projectReady",
        title: "Set up the project",
        detail: "Import the requirements, then assign scorers and vendors.",
        href: firstProject ? `${base}/projects/${firstProject._id}` : `${base}/projects`,
        done: hasReadyProject,
      },
    ];
    return { steps, doneCount: steps.filter((step) => step.done).length, allDone: steps.every((step) => step.done) };
  },
});
