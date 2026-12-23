import { internalMutation, mutation, query } from "./_generated/server";
import { CONFLICTED_VENDOR, DECLARE_BEFORE_SCORING, loadConflictDeclaration } from "./conflictData";
import { isScoringOpen, projectSelectionStage, SCORING_NOT_OPEN, VENDOR_NOT_SHORTLISTED } from "./selectionStage";
import { clarificationsForScorers, clarificationsForVendor, loadProjectClarifications } from "./clarificationData";
import { cleanEvidenceLinks, evidenceLinkValidator, safeEvidenceLinks } from "./evidenceLinks";
import { computeVendorTotals, isSplit, requirementValue } from "./scoreTotals";
import { loadAgreedVerdicts, verdictValues } from "./agreedVerdictData";
import { assertScoreAllowed, projectScoringScale, scoreValueValidator, type ScoreValue } from "./scoringScale";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { findProjectVendorByUserId, getProjectVendors } from "./projectVendors";
import { getScorerDisplayNames, getWorkspacePersonName, personDisplayName, recordedPersonName, resolveScorerDisplayName } from "./scorerNames";
import { getProjectVendorAnswerState, getUnconflictedVendorAnswers, requireWritableVendorAnswer } from "./vendorAnswers";
import { assertWritableScorerHistory, getVendorScorerCompletion, getVendorScorerHistory, scorerHistoryNeedsMigration } from "./scorerHistory";
import { effectiveVendorDueAt, getVendorDeadline, requireWritableVendorDeadline, vendorDeadlinesNeedMigration } from "./vendorDeadlines";
import { loadProjectAccess } from "./projectAccess";

const scoreRowValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  requirementId: v.string(),
  score: scoreValueValidator,
  comment: v.optional(v.string()),
});

const scoreAmendmentValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  requirementId: v.string(),
  score: scoreValueValidator,
  comment: v.optional(v.string()),
  reason: v.string(),
});

const vendorResponseReviewValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.optional(v.string()),
  vendorId: v.optional(v.id("vendorOrganizations")),
});

const requirementComparisonValidator = v.object({
  projectId: v.id("projects"),
});

const reopenVendorAnswersValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  dueAt: v.number(),
});

const vendorAnswerValidator = v.object({
  projectId: v.id("projects"),
  requirementId: v.string(),
  score: scoreValueValidator,
  comment: v.optional(v.string()),
  evidenceLinks: v.optional(v.array(evidenceLinkValidator)),
});

const vendorSubmitValidator = v.object({
  projectId: v.id("projects"),
  confirm: v.boolean(),
});

const scorerWorkboardValidator = v.object({
  projectId: v.id("projects"),
  scopeKey: v.optional(v.string()),
});

const scorerVendorGridValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.optional(v.string()),
  vendorId: v.optional(v.id("vendorOrganizations")),
  scopeKey: v.optional(v.string()),
});

const scorerScoreValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  requirementId: v.string(),
  score: scoreValueValidator,
  comment: v.optional(v.string()),
  scopeKey: v.optional(v.string()),
});

const completeScorerVendorValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  scopeKey: v.optional(v.string()),
});

const reopenScorerVendorValidator = v.object({
  projectId: v.id("projects"),
  vendorUserId: v.string(),
  scopeKey: v.optional(v.string()),
});

const backfillScorerSnapshotsValidator = v.object({
  projectId: v.optional(v.id("projects")),
});

const clearProjectScorerDataValidator = v.object({
  projectId: v.id("projects"),
});

function getIdentityUserIds(identity: { subject?: string; tokenIdentifier?: string }) {
  return Array.from(new Set([identity.subject, identity.tokenIdentifier].filter((value): value is string => Boolean(value))));
}

function isDeadlineLocked(deadline: { status?: string; dueAt?: number } | null, now = Date.now()) {
  if (!deadline) {
    return false;
  }

  return typeof deadline.dueAt === "number" && deadline.dueAt <= now;
}

function getEffectiveVendorDueAt(project: { vendorDeadline?: number | null }, deadline: { dueAt?: number; createdAt?: number } | null) {
  return effectiveVendorDueAt(project, deadline);
}

async function recordActivity(
  ctx: any,
  payload: {
    actorUserId: string;
    actorEmail?: string;
    action: string;
    details: string;
    companyId: string;
    projectId: string;
  },
) {
  await ctx.db.insert("activityLogs", {
    actorUserId: payload.actorUserId,
    actorEmail: payload.actorEmail,
    action: payload.action,
    details: payload.details,
    workspaceName: "workspace",
    companyId: payload.companyId,
    projectId: payload.projectId,
    createdAt: Date.now(),
  });
}

type ScoringActor =
  | { companyId: Id<"companies">; projectId: string; userId: string; role: "vendor"; vendorId: Id<"vendorOrganizations">; vendorName: string }
  | { companyId: Id<"companies">; projectId: string; userId: string; role: "company-admin" | "company-scorer"; vendorId?: undefined; vendorName?: undefined };

async function assertScoringAccess(ctx: any, projectId: string): Promise<{ project: any; identity: any; member: ScoringActor }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not signed in");
  }

  const access = await loadProjectAccess(ctx, projectId as Id<"projects">, identity);
  const project: any = access.project;

  if (access.isVendorIdentity) {
    const contact = access.vendor;
    if (!contact) throw new Error("Project access denied");
    return {
      project, identity,
      member: { companyId: project.companyId, projectId, userId: contact.member.userId, role: "vendor", vendorId: contact.organization._id, vendorName: contact.organization.name },
    };
  }

  // Order matters for scoring: the caller's own project role comes first, so a company admin
  // who is also an assigned scorer scores as a scorer. Then company admin, then Consultant.
  if (access.projectMember) {
    const row = access.projectMember;
    return { project, identity, member: { companyId: row.companyId, projectId, userId: row.userId, role: row.role as "company-admin" | "company-scorer" } };
  }

  const manager = access.companyAdmin ?? access.consultant;
  if (manager) {
    return {
      project,
      identity,
      member: { companyId: project.companyId, projectId, userId: manager.userId, role: "company-admin" },
    };
  }

  throw new Error("Project access denied");
}

export async function assertVendorReviewAccess(ctx: any, projectId: string): Promise<{ project: any; identity: any; actorUserId: string; actorDisplayName: string }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not signed in");
  }

  const denied = "Only consultants and company admins can review vendor responses";
  if (getIdentityUserIds(identity).length === 0) {
    throw new Error(denied);
  }

  const access = await loadProjectAccess(ctx, projectId as Id<"projects">, identity);
  const project: any = access.project;
  // Reviewing vendor responses (dashboard, comparison, report) needs a company-level admin
  // or a Consultant; a project-level admin row alone is not enough. Vendors never qualify.
  if (access.isVendorIdentity || (!access.companyAdmin && !access.consultant)) {
    throw new Error(denied);
  }

  const actorUserId = access.companyAdmin?.userId ?? access.consultant?.userId ?? identity.subject ?? identity.tokenIdentifier ?? "system";
  const actorDisplayName = await getWorkspacePersonName(ctx, project.companyId, actorUserId, identity.name);

  return { project, identity, actorUserId, actorDisplayName };
}

async function resolveVendorReviewContext(ctx: any, project: any, vendorUserId: string) {
  const trimmedVendorUserId = vendorUserId.trim();
  if (!trimmedVendorUserId) {
    throw new Error("Select a vendor before opening vendor responses");
  }

  const vendor = findProjectVendorByUserId(await getProjectVendors(ctx, project), trimmedVendorUserId);
  if (!vendor) {
    throw new Error("Vendor not assigned to this project");
  }

  const contact = vendor.contacts.find((row) => row.userId === trimmedVendorUserId)!;
  return {
    vendorUserId: trimmedVendorUserId,
    vendorId: vendor.vendorId,
    vendorName: vendor.vendorName,
    vendorDisplayName: personDisplayName(contact.displayName, contact.userId),
  };
}

async function assertScorerAccess(ctx: any, projectId: string): Promise<{ project: any; identity: any; userIds: string[] }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Not signed in");
  }

  const access = await loadProjectAccess(ctx, projectId as Id<"projects">, identity);
  if (access.isVendorIdentity) {
    throw new Error("Only assigned scorers can score this project");
  }
  // Whether the caller is an assigned scorer is decided by resolveScorerScopes.
  return { project: access.project as any, identity, userIds: access.userIds };
}

async function resolveScorerScopes(ctx: any, project: any, userIds: string[]) {
  const scopeMap = new Map<string, { scopeKey: string; scopeType: "individual" | "department"; label: string }>();

  const projectScorerMemberships = await ctx.db
    .query("projectMembers")
    .withIndex("by_project_user", (q: any) => q.eq("projectId", project._id))
    .filter((q: any) => q.eq(q.field("role"), "company-scorer"))
    .filter((q: any) => q.eq(q.field("isActive"), true))
    .collect();

  const individualAssignments = projectScorerMemberships.filter((row: any) => userIds.includes(row.userId));

  const displayNameByUserId = await getScorerDisplayNames(ctx, project);
  for (const assignment of individualAssignments) {
    scopeMap.set(`individual:${assignment.userId}`, {
      scopeKey: `individual:${assignment.userId}`,
      scopeType: "individual",
      label: resolveScorerDisplayName({ enteredByUserId: assignment.userId, enteredByDisplayName: assignment.displayName, displayNameByUserId }),
    });
  }

  const scopes = Array.from(scopeMap.values());
  if (scopes.length === 0) {
    throw new Error("Only assigned scorers can score this project");
  }

  return scopes;
}

async function getScorerDepartmentSnapshot(ctx: any, companyId: Id<"companies">, scorerUserId: string) {
  const member = await ctx.db
    .query("companyMembers")
    .withIndex("by_company_user", (q: any) => q.eq("companyId", companyId).eq("userId", scorerUserId))
    .filter((q: any) => q.eq(q.field("isActive"), true))
    .first();

  if (!member || !member.departmentId) {
    throw new Error("Assign this scorer to a department before they enter scores.");
  }

  const department = await ctx.db.get(member.departmentId);
  if (!department || department.companyId !== companyId || department.isActive === false) {
    throw new Error("This scorer's department is not active. Reassign their department before scoring.");
  }

  return {
    scorerDepartmentId: member.departmentId,
    scorerDepartmentName: department.name,
  };
}

function resolveActiveScope(scopes: Array<{ scopeKey: string; scopeType: "individual" | "department"; label: string }>, requestedScopeKey?: string) {
  if (requestedScopeKey) {
    const exact = scopes.find((scope) => scope.scopeKey === requestedScopeKey);
    if (exact) {
      return exact;
    }

    throw new Error("You can only score as yourself.");
  }

  return scopes[0];
}

function resolveScorerUserId(
  activeScope: { scopeKey: string; scopeType: "individual" | "department" },
  identity: { subject?: string; tokenIdentifier?: string },
) {
  if (activeScope.scopeType === "individual" && activeScope.scopeKey.startsWith("individual:")) {
    return activeScope.scopeKey.slice("individual:".length);
  }

  return identity.subject ?? identity.tokenIdentifier ?? "system";
}

/** Scorers must declare conflicts of interest first, and can't score a vendor they declared a conflict with. */
async function assertNoConflict(ctx: any, projectId: Id<"projects">, scorerUserId: string, vendorId: Id<"vendorOrganizations">) {
  const declaration = await loadConflictDeclaration(ctx, projectId, scorerUserId);
  if (!declaration) throw new Error(DECLARE_BEFORE_SCORING);
  if (declaration.conflictVendorIds.some((id) => id === vendorId)) throw new Error(CONFLICTED_VENDOR);
}

function isProductionEnvironment(): boolean {
  const environment = (process.env.APP_ENVIRONMENT ?? "production").trim().toLowerCase();
  return environment !== "development" && environment !== "preview";
}

async function resolveMemberDepartmentSnapshot(ctx: any, companyId: Id<"companies">, scorerUserId: string) {
  const member = await ctx.db
    .query("companyMembers")
    .withIndex("by_company_user", (q: any) => q.eq("companyId", companyId).eq("userId", scorerUserId))
    .first();
  if (!member?.departmentId) {
    return { scorerDepartmentId: undefined, scorerDepartmentName: undefined };
  }

  const department = await ctx.db.get(member.departmentId);
  if (!department || department.companyId !== companyId) {
    return { scorerDepartmentId: undefined, scorerDepartmentName: undefined };
  }

  return {
    scorerDepartmentId: member.departmentId,
    scorerDepartmentName: department.name,
  };
}

async function listScoringRequirements(ctx: any, project: any) {
  const requirements = await ctx.db
    .query("requirements")
    .withIndex("by_company_project", (q: any) => q.eq("companyId", project.companyId).eq("projectId", project._id))
    .collect();

  return requirements
    .filter((row: any) => row.status === "active" && row.priority !== 0)
    .sort((a: any, b: any) => a.requirementId.localeCompare(b.requirementId));
}

/** Vendors scorers can score: shortlisted, and only once the project is at the Demos stage. */
async function listAssignedVendorUsers(ctx: any, project: any) {
  if (!isScoringOpen(project)) return [];
  const vendors = (await getProjectVendors(ctx, project)).filter((vendor) => vendor.shortlisted);
  return vendors.flatMap((vendor) => vendor.primaryContact ? [{
    vendorId: vendor.vendorId,
    vendorName: vendor.vendorName,
    vendorUserId: vendor.primaryContact.userId,
    vendorContactName: personDisplayName(vendor.primaryContact.displayName, vendor.primaryContact.userId),
  }] : []);
}

async function vendorAmendmentsNeedMigration(ctx: Pick<QueryCtx, "db">, projectId: Id<"projects">) {
  return Boolean(await ctx.db.query("scoreAmendments")
    .withIndex("by_project_vendor_id_requirement", (q) => q.eq("projectId", projectId).eq("vendorId", undefined))
    .first());
}

export const listScoreHistory = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return [] as const;
    }

    const { member, project } = await assertScoringAccess(ctx, args.projectId);
    const state = await getProjectVendorAnswerState(ctx, project);
    const visibleRows = member.role === "vendor"
      ? [...getUnconflictedVendorAnswers(state, member.vendorId).values()]
      : (await getProjectVendors(ctx, project)).flatMap((vendor) => [...getUnconflictedVendorAnswers(state, vendor.vendorId).values()]);

    return visibleRows.slice(0, 200).map((row) => ({
      _id: row._id,
      projectId: row.projectId,
      vendorId: row.vendorId,
      vendorUserId: row.vendorUserId,
      requirementId: row.requirementId,
      score: row.score,
      comment: row.comment,
      enteredBy: row.enteredBy,
      enteredAt: row.enteredAt,
      amendedByUserId: row.amendedByUserId,
      amendedByDisplayName: row.amendedByDisplayName,
      amendedAt: row.amendedAt,
      amendmentReason: row.amendmentReason,
    }));
  },
});

export const listVendorAnswerRequirements = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project, member } = await assertScoringAccess(ctx, args.projectId);
    if (member.role !== "vendor") {
      throw new Error("Project access denied");
    }

    const company = await ctx.db.get(project.companyId) as { name?: string } | null;
    const vendorOrganization = await ctx.db.get(member.vendorId) as { name: string } | null;
    if (!vendorOrganization) throw new Error("Vendor organisation not found in this workspace.");

    const allRequirements = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .collect();

    const visibleRequirements = allRequirements
      .filter((row) => row.status === "active" && row.priority !== 0)
      .sort((a, b) => a.requirementId.localeCompare(b.requirementId));

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const scoreByRequirementId = getUnconflictedVendorAnswers(answerState, member.vendorId);
    const vendorScores = [...scoreByRequirementId.values()];
    const amendmentNames = new Map(await Promise.all(
      [...new Set(vendorScores.map((row) => row.amendedByUserId).filter((id): id is string => Boolean(id)))]
        .map(async (id) => [id, await getWorkspacePersonName(ctx, project.companyId, id)] as const),
    ));
    const answeredCount = visibleRequirements.filter((row) => scoreByRequirementId.has(row.requirementId)).length;
    const vendorClarifications = clarificationsForVendor(await loadProjectClarifications(ctx, args.projectId), member.vendorId);
    const deadlineState = await getVendorDeadline(ctx, args.projectId, member.vendorId);
    const deadline = deadlineState.deadline;
    const deadlineMigrationRequired = await vendorDeadlinesNeedMigration(ctx, args.projectId);
    const deadlineAt = getEffectiveVendorDueAt(project, deadline);
    const deadlineLocked = isDeadlineLocked(deadlineAt ? { dueAt: deadlineAt } : null);

    let status: "not-started" | "in-progress" | "submitted" = "not-started";
    if (deadline?.status === "submitted") {
      status = "submitted";
    } else if (answeredCount > 0) {
      status = "in-progress";
    }

    return {
      projectId: args.projectId,
      companyId: project.companyId,
      companyName: company?.name ?? "Workspace",
      projectName: project.name,
      projectDescription: project.description ?? null,
      scoringScale: projectScoringScale(project),
      vendorOrganizationName: vendorOrganization.name,
      vendorUserId: member.userId,
      migrationRequired: answerState.migrationRequired,
      deadlineMigrationRequired,
      deadlineConflict: deadlineState.hasConflict,
      conflictingRequirementIds: [...(answerState.grouped.get(member.vendorId)?.entries() ?? [])]
        .filter(([, answers]) => answers.length > 1).map(([requirementId]) => requirementId),
      deadlineAt,
      deadlineLocked,
      submittedAt: deadline?.submittedAt ?? null,
      status,
      answeredCount,
      totalRequirements: visibleRequirements.length,
      rows: visibleRequirements.map((requirement) => {
        const answer = scoreByRequirementId.get(requirement.requirementId);
        return {
          requirementId: requirement.requirementId,
          text: requirement.text,
          score: answer?.score ?? null,
          comment: answer?.comment ?? "",
          evidenceLinks: safeEvidenceLinks(answer?.evidenceLinks),
          clarifications: vendorClarifications.filter((item) => item.requirementId === requirement.requirementId),
          enteredAt: answer?.enteredAt ?? null,
          amendedByDisplayName: answer?.amendedByUserId
            ? recordedPersonName(amendmentNames.get(answer.amendedByUserId), answer.amendedByDisplayName, answer.amendedByUserId)
            : answer?.amendedByDisplayName ? personDisplayName(answer.amendedByDisplayName) : null,
          amendedAt: answer?.amendedAt ?? null,
        };
      }),
    };
  },
});

export const saveVendorAnswer = mutation({
  args: vendorAnswerValidator,
  handler: async (ctx, args) => {
    const { project, identity, member } = await assertScoringAccess(ctx, args.projectId);
    if (member.role !== "vendor") {
      throw new Error("Project access denied");
    }

    const deadline = await requireWritableVendorDeadline(ctx, args.projectId, member.vendorId);
    const effectiveDueAt = getEffectiveVendorDueAt(project, deadline);
    if (isDeadlineLocked(effectiveDueAt ? { dueAt: effectiveDueAt } : null)) {
      throw new Error("Vendor scoring is locked after the deadline");
    }

    const requirement = await ctx.db
      .query("requirements")
      .withIndex("by_company_requirement", (q: any) => q.eq("companyId", project.companyId).eq("requirementId", args.requirementId))
      .filter((q: any) => q.eq(q.field("projectId"), args.projectId))
      .first();

    if (!requirement) {
      throw new Error("Requirement not found in project");
    }

    if (requirement.status === "withdrawn" || requirement.priority === 0) {
      throw new Error("This requirement is not active for scoring");
    }
    assertScoreAllowed(project, args.score, args.comment);
    const evidenceLinks = cleanEvidenceLinks(args.evidenceLinks);

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const existing = requireWritableVendorAnswer(answerState, member.vendorId, args.requirementId);

    const now = Date.now();
    const scoreRecord = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: existing?.vendorUserId ?? member.userId,
      vendorId: member.vendorId,
      requirementId: args.requirementId,
      score: args.score,
      comment: args.comment?.trim() || undefined,
      // Links are only replaced when the screen sends them.
      evidenceLinks: args.evidenceLinks === undefined ? existing?.evidenceLinks : evidenceLinks,
      enteredBy: member.userId,
      enteredAt: now,
      amendedByUserId: existing?.amendedByUserId,
      amendedByDisplayName: existing?.amendedByDisplayName,
      amendedAt: existing?.amendedAt,
      amendmentReason: existing?.amendmentReason,
    };

    if (existing) {
      if (existing.score !== args.score || (existing.comment ?? "") !== (scoreRecord.comment ?? "")) {
        await ctx.db.insert("scoreAmendments", {
          companyId: project.companyId,
          projectId: args.projectId,
          vendorUserId: existing.vendorUserId,
          vendorId: member.vendorId,
          requirementId: args.requirementId,
          originalScore: existing.score,
          newScore: args.score,
          originalComment: existing.comment,
          newComment: scoreRecord.comment,
          originalEnteredBy: existing.enteredBy,
          originalEnteredAt: existing.enteredAt,
          amendedByUserId: member.userId,
          amendedByDisplayName: await getWorkspacePersonName(ctx, project.companyId, member.userId, identity.name),
          reason: "Vendor answer edited",
          amendedAt: now,
        });
      }
      await ctx.db.patch(existing._id, scoreRecord);
    } else {
      await ctx.db.insert("scores", scoreRecord);
    }

    if (deadline) {
      if (deadline.status !== "submitted") {
        await ctx.db.patch(deadline._id, {
          status: "in-progress",
          updatedAt: now,
        });
      }
    } else {
      await ctx.db.insert("projectDeadlines", {
        companyId: project.companyId,
        projectId: args.projectId,
        targetType: "vendor",
        targetUserId: member.userId,
        vendorId: member.vendorId,
        dueAt: project.vendorDeadline ?? now,
        status: "in-progress",
        createdAt: now,
        updatedAt: now,
      });
    }

    await recordActivity(ctx, {
      actorUserId: identity.subject ?? identity.tokenIdentifier ?? member.userId,
      actorEmail: identity.email ?? undefined,
      action: "vendor_score_edit",
      details: `Saved vendor score for ${member.vendorName}, ${args.requirementId}, as ${args.score}.`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: member.userId,
      requirementId: args.requirementId,
      score: args.score,
      comment: scoreRecord.comment ?? "",
      savedAt: now,
      updated: Boolean(existing),
    };
  },
});

export const submitVendorAnswers = mutation({
  args: vendorSubmitValidator,
  handler: async (ctx, args) => {
    if (!args.confirm) {
      throw new Error("Please confirm before submitting your answers");
    }

    const { project, identity, member } = await assertScoringAccess(ctx, args.projectId);
    if (member.role !== "vendor") {
      throw new Error("Project access denied");
    }

    const answerState = await getProjectVendorAnswerState(ctx, project);
    if (answerState.migrationRequired) {
      throw new Error("Vendor answers need migration before they can be submitted. Ask a workspace admin for help.");
    }
    if ([...(answerState.grouped.get(member.vendorId)?.values() ?? [])].some((answers) => answers.length > 1)) {
      throw new Error("Conflicting vendor answers must be resolved before submission. Ask a workspace admin for help.");
    }

    const deadline = await requireWritableVendorDeadline(ctx, args.projectId, member.vendorId);
    const effectiveDueAt = getEffectiveVendorDueAt(project, deadline);
    if (isDeadlineLocked(effectiveDueAt ? { dueAt: effectiveDueAt } : null)) {
      throw new Error("Vendor scoring is locked after the deadline");
    }

    const now = Date.now();
    if (deadline) {
      await ctx.db.patch(deadline._id, {
        status: "submitted",
        submittedAt: now,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("projectDeadlines", {
        companyId: project.companyId,
        projectId: args.projectId,
        targetType: "vendor",
        targetUserId: member.userId,
        vendorId: member.vendorId,
        dueAt: project.vendorDeadline ?? now,
        status: "submitted",
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }

    await recordActivity(ctx, {
      actorUserId: identity.subject ?? identity.tokenIdentifier ?? member.userId,
      actorEmail: identity.email ?? undefined,
      action: "vendor_score_submit",
      details: `Submitted vendor requirement answers for ${member.vendorName}.`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: member.userId,
      submittedAt: now,
      status: "submitted" as const,
    };
  },
});

/** A vendor's answering progress on a project. Shared by the vendor status screen and the to-do list. */
export async function buildVendorProgress(ctx: any, project: any, vendorId: Id<"vendorOrganizations">) {
  const activeRequirements = await ctx.db
    .query("requirements")
    .withIndex("by_company_project", (q: any) => q.eq("companyId", project.companyId).eq("projectId", project._id))
    .collect();

  const eligibleRequirements = activeRequirements.filter((row: any) => row.status === "active" && row.priority !== 0);
  const answerState = await getProjectVendorAnswerState(ctx, project);
  const answeredIds = new Set(getUnconflictedVendorAnswers(answerState, vendorId).keys());
  const answeredCount = eligibleRequirements.filter((row: any) => answeredIds.has(row.requirementId)).length;
  const deadlineState = await getVendorDeadline(ctx, project._id, vendorId);
  const deadline = deadlineState.deadline;
  const deadlineAt = getEffectiveVendorDueAt(project, deadline);
  const hasSubmitted = deadline?.status === "submitted";

  let status: "not-started" | "in-progress" | "submitted" = "not-started";
  if (hasSubmitted) {
    status = "submitted";
  } else if (answeredCount > 0) {
    status = "in-progress";
  }

  return {
    status,
    answeredCount,
    totalRequirements: eligibleRequirements.length as number,
    submittedAt: deadline?.submittedAt ?? null,
    deadlineAt,
    migrationRequired: answerState.migrationRequired,
    deadlineConflict: deadlineState.hasConflict,
  };
}

export const getVendorScoringStatus = query({
  args: {
    projectId: v.id("projects"),
    vendorUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not signed in");
    }

    const { member, project }: { member: any; project: any } = await assertScoringAccess(ctx, args.projectId);
    if (member.role === "vendor" && member.userId !== args.vendorUserId) {
      throw new Error("Vendor can only view their own scoring status");
    }

    const vendor = member.role === "vendor"
      ? { vendorId: member.vendorId }
      : findProjectVendorByUserId(await getProjectVendors(ctx, project), args.vendorUserId);
    if (!vendor) throw new Error("Vendor not assigned to this project");
    const progress = await buildVendorProgress(ctx, project, vendor.vendorId);

    return {
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      migrationRequired: progress.migrationRequired,
      deadlineMigrationRequired: await vendorDeadlinesNeedMigration(ctx, args.projectId),
      deadlineConflict: progress.deadlineConflict,
      status: progress.status,
      answeredCount: progress.answeredCount,
      totalRequirements: progress.totalRequirements,
      submittedAt: progress.submittedAt,
      deadlineAt: progress.deadlineAt,
    };
  },
});

export const listProjectVendorResponses = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);

    const allRequirements = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .collect();
    const totalRequirements = allRequirements.filter((row) => row.status === "active" && row.priority !== 0).length;

    const vendors = await getProjectVendors(ctx, project);
    const answerState = await getProjectVendorAnswerState(ctx, project);
    const deadlineMigrationRequired = await vendorDeadlinesNeedMigration(ctx, args.projectId);
    const rows = await Promise.all(vendors.map(async (vendor) => {
      const selectedContact = vendor.primaryContact;
      const answeredRequirementIds = new Set(getUnconflictedVendorAnswers(answerState, vendor.vendorId).keys());

      const deadlineState = await getVendorDeadline(ctx, args.projectId, vendor.vendorId);
      const submittedAt = deadlineState.deadline?.status === "submitted" ? deadlineState.deadline.submittedAt ?? null : null;
      const deadlineAt = getEffectiveVendorDueAt(project, deadlineState.deadline);
      const answeredCount = answeredRequirementIds.size;
      const status = submittedAt
        ? "submitted"
        : answeredCount > 0
          ? "in-progress"
          : "not-started";

      return {
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        vendorUserId: selectedContact?.userId ?? null,
        vendorContactName: selectedContact ? personDisplayName(selectedContact.displayName, selectedContact.userId) : null,
        contactConflict: vendor.contacts.length > 1,
        migrationRequired: answerState.migrationRequired,
        hasConflicts: [...(answerState.grouped.get(vendor.vendorId)?.values() ?? [])].some((answers) => answers.length > 1),
        deadlineMigrationRequired,
        deadlineConflict: deadlineState.hasConflict,
        answeredCount,
        totalRequirements,
        status,
        submittedAt,
        deadlineAt,
      };
    }));

    return rows.sort((a, b) => a.vendorName.localeCompare(b.vendorName));
  },
});

export const getProjectScoringProgress = query({
  args: {
    projectId: v.id("projects"),
    departmentId: v.optional(v.id("workspaceDepartments")),
  },
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);
    const selectedDepartment = args.departmentId ? await ctx.db.get(args.departmentId) : null;
    if (args.departmentId && (!selectedDepartment || selectedDepartment.companyId !== project.companyId || selectedDepartment.isActive === false)) {
      throw new Error("Department not found");
    }

    const vendorRows = (await getProjectVendors(ctx, project)).map((vendor) => ({
      vendorId: vendor.vendorId,
      vendorUserId: vendor.primaryContact?.userId ?? null,
      vendorName: vendor.vendorName,
      vendorContactName: vendor.primaryContact
        ? personDisplayName(vendor.primaryContact.displayName, vendor.primaryContact.userId)
        : null,
    }));

    const scorerAssignments = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("role"), "company-scorer"))
      .filter((q: any) => q.eq(q.field("isActive"), true))
      .collect();
    // Oldest assignment first, as before the index was used (sets the on-screen order within a department).
    scorerAssignments.sort((a: any, b: any) => a._creationTime - b._creationTime);

    const displayNameByUserId = await getScorerDisplayNames(ctx, project);
    const scorerRows: Array<{
      userId: string;
      displayName: string;
      departmentId: Id<"workspaceDepartments"> | null;
      departmentName: string;
      historicalDepartmentNames: string[];
      selectedDepartmentScoreCount: number;
      scopeKey: string;
      completedPairs: number;
      totalPairs: number;
      vendors: Array<{ vendorId: Id<"vendorOrganizations">; vendorUserId: string | null; status: "not-started" | "in-progress" | "completed"; answeredCount: number; totalRequirements: number; completedAt: number | null }>;
    }> = [];
    let hasScorerHistoryConflicts = false;

    for (const assignment of scorerAssignments) {
      if (assignment.userId.startsWith("department:")) {
        continue;
      }

      const member = await ctx.db
        .query("companyMembers")
        .withIndex("by_company_user", (q: any) => q.eq("companyId", project.companyId).eq("userId", assignment.userId))
        .filter((q: any) => q.eq(q.field("isActive"), true))
        .first();

      const memberDepartment = member?.departmentId ? await ctx.db.get(member.departmentId) : null;
      const departmentId = member?.departmentId ?? null;
      const departmentName = memberDepartment?.name ?? "No department";

      const scopeKey = `individual:${assignment.userId}`;
      const snapshotDepartments = new Set<string>();
      let selectedDepartmentScoreCount = 0;
      const scorerVendorRows: typeof scorerRows[number]["vendors"] = [];

      for (const vendor of vendorRows) {
        const { completion, hasConflict } = await getVendorScorerCompletion(ctx, args.projectId, vendor.vendorId, scopeKey);
        const history = await getVendorScorerHistory(ctx, args.projectId, vendor.vendorId);
        hasScorerHistoryConflicts ||= hasConflict || history.hasConflicts;
        const scorerScoreRows = history.scores
          .filter((row) => row.scorerScopeKey === scopeKey);
        for (const scorerScoreRow of scorerScoreRows) {
          if (scorerScoreRow.scorerDepartmentName) {
            snapshotDepartments.add(scorerScoreRow.scorerDepartmentName);
          }
          if (
            args.departmentId
            && (
              (scorerScoreRow.scorerDepartmentId && String(scorerScoreRow.scorerDepartmentId) === String(args.departmentId))
              || (!scorerScoreRow.scorerDepartmentId && scorerScoreRow.scorerDepartmentName === selectedDepartment?.name)
            )
          ) {
            selectedDepartmentScoreCount += 1;
          }
        }

        scorerVendorRows.push({
          vendorId: vendor.vendorId,
          vendorUserId: vendor.vendorUserId,
          status: completion?.status ?? "not-started",
          answeredCount: completion?.answeredCount ?? 0,
          totalRequirements: completion?.totalRequirements ?? 0,
          completedAt: completion?.completedAt ?? null,
        });
      }

      const completedPairs = scorerVendorRows.filter((row) => row.status === "completed").length;
      const historicalDepartmentNames = Array.from(snapshotDepartments)
        .filter((name) => name !== departmentName)
        .sort((a, b) => a.localeCompare(b));

      if (args.departmentId && departmentId !== args.departmentId && selectedDepartmentScoreCount === 0) {
        continue;
      }

      scorerRows.push({
        userId: assignment.userId,
        displayName: resolveScorerDisplayName({ enteredByUserId: assignment.userId, enteredByDisplayName: assignment.displayName, displayNameByUserId }),
        departmentId,
        departmentName,
        historicalDepartmentNames,
        selectedDepartmentScoreCount,
        scopeKey,
        completedPairs,
        totalPairs: vendorRows.length,
        vendors: scorerVendorRows,
      });
    }

    if (args.departmentId && selectedDepartment) {
      const selectedDepartmentName = selectedDepartment.name;
      const currentlyIn = scorerRows
        .filter((scorer) => scorer.departmentId === args.departmentId)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
      const alsoScoredWhileIn = scorerRows
        .filter((scorer) => scorer.departmentId !== args.departmentId && scorer.selectedDepartmentScoreCount > 0)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));

      const currentlyCompletedPairs = currentlyIn.reduce((sum, scorer) => sum + scorer.completedPairs, 0);
      const currentlyTotalPairs = currentlyIn.reduce((sum, scorer) => sum + scorer.totalPairs, 0);
      const historicalCompletedPairs = alsoScoredWhileIn.reduce((sum, scorer) => sum + scorer.completedPairs, 0);
      const historicalTotalPairs = alsoScoredWhileIn.reduce((sum, scorer) => sum + scorer.totalPairs, 0);

      return {
        projectId: args.projectId,
        scorerHistoryMigrationRequired: await scorerHistoryNeedsMigration(ctx, args.projectId),
        hasScorerHistoryConflicts,
        vendors: vendorRows,
        groups: [
          {
            departmentId: args.departmentId,
            departmentName: `Currently in ${selectedDepartmentName}`,
            groupType: "current" as const,
            completedPairs: currentlyCompletedPairs,
            totalPairs: currentlyTotalPairs,
            scorers: currentlyIn,
          },
          {
            departmentId: args.departmentId,
            departmentName: `Also scored while in ${selectedDepartmentName}`,
            groupType: "historical" as const,
            completedPairs: historicalCompletedPairs,
            totalPairs: historicalTotalPairs,
            scorers: alsoScoredWhileIn,
          },
        ],
      };
    }

    const grouped = new Map<string, { departmentId: string | null; departmentName: string; scorers: typeof scorerRows; completedPairs: number; totalPairs: number }>();
    for (const scorer of scorerRows) {
      const key = scorer.departmentId ?? "none";
      const current = grouped.get(key) ?? {
        departmentId: scorer.departmentId,
        departmentName: scorer.departmentName,
        scorers: [],
        completedPairs: 0,
        totalPairs: 0,
      };
      current.scorers.push(scorer);
      current.completedPairs += scorer.completedPairs;
      current.totalPairs += scorer.totalPairs;
      grouped.set(key, current);
    }

    return {
      projectId: args.projectId,
      scorerHistoryMigrationRequired: await scorerHistoryNeedsMigration(ctx, args.projectId),
      hasScorerHistoryConflicts,
      vendors: vendorRows,
      groups: Array.from(grouped.values())
        .map((group) => ({
          ...group,
          groupType: "default" as const,
          scorers: group.scorers.sort((a, b) => a.displayName.localeCompare(b.displayName)),
        }))
        .sort((a, b) => a.departmentName.localeCompare(b.departmentName)),
    };
  },
});

export const getVendorResponseReview = query({
  args: vendorResponseReviewValidator,
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);
    if (Boolean(args.vendorId) === Boolean(args.vendorUserId)) {
      throw new Error("Select exactly one vendor organisation for review.");
    }
    let vendorContext;
    if (args.vendorId) {
      const assigned = (await getProjectVendors(ctx, project)).find((vendor) => vendor.vendorId === args.vendorId);
      if (!assigned) throw new Error("Vendor not assigned to this project");
      vendorContext = {
        vendorUserId: assigned.primaryContact?.userId ?? null,
        vendorId: assigned.vendorId,
        vendorName: assigned.vendorName,
        vendorDisplayName: assigned.primaryContact
          ? personDisplayName(assigned.primaryContact.displayName, assigned.primaryContact.userId)
          : null,
      };
    } else if (args.vendorUserId) {
      vendorContext = await resolveVendorReviewContext(ctx, project, args.vendorUserId);
    } else {
      throw new Error("Select exactly one vendor organisation for review.");
    }
    const requirements = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .collect();
    const requirementRows = requirements
      .filter((row) => row.status === "active" && row.priority !== 0)
      .sort((a, b) => a.requirementId.localeCompare(b.requirementId));

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const scoreByRequirementId = getUnconflictedVendorAnswers(answerState, vendorContext.vendorId);
    const scoreRows = [...scoreByRequirementId.values()];
    const amendmentMigrationRequired = await vendorAmendmentsNeedMigration(ctx, args.projectId);

    const scorerHistory = await getVendorScorerHistory(ctx, args.projectId, vendorContext.vendorId);
    const scorerRows = scorerHistory.scores;
    const scorerDisplayNamesByUserId = await getScorerDisplayNames(ctx, project, scorerRows.map((row) => row.enteredByUserId));
    const scorerRowsByRequirementId = new Map<string, Array<{
      scopeKey: string;
      scopeLabel: string;
      score: ScoreValue;
      comment: string;
      enteredByDisplayName: string;
      scorerDepartmentName: string;
      enteredAt: number;
    }>>();
    for (const scorerRow of scorerRows) {
      const current = scorerRowsByRequirementId.get(scorerRow.requirementId) ?? [];
      current.push({
        scopeKey: scorerRow.scorerScopeKey,
        scopeLabel: scorerRow.scorerScopeType === "individual" ? resolveScorerDisplayName({
          enteredByUserId: scorerRow.enteredByUserId,
          enteredByDisplayName: scorerRow.scorerScopeLabel,
          displayNameByUserId: scorerDisplayNamesByUserId,
        }) : scorerRow.scorerScopeLabel,
        score: scorerRow.score,
        comment: scorerRow.comment ?? "",
        enteredByDisplayName: resolveScorerDisplayName({
          enteredByUserId: scorerRow.enteredByUserId,
          enteredByDisplayName: scorerRow.enteredByDisplayName,
          displayNameByUserId: scorerDisplayNamesByUserId,
        }),
        scorerDepartmentName: scorerRow.scorerDepartmentName ?? "No department snapshot",
        enteredAt: scorerRow.enteredAt,
      });
      scorerRowsByRequirementId.set(scorerRow.requirementId, current);
    }

    const amendments = amendmentMigrationRequired || answerState.migrationRequired ? [] : await ctx.db
      .query("scoreAmendments")
      .withIndex("by_project_vendor_id_requirement", (q) => q.eq("projectId", args.projectId).eq("vendorId", vendorContext.vendorId))
      .collect();

    const amendmentUserIds = new Set([
      ...amendments.map((entry) => entry.amendedByUserId),
      ...scoreRows.map((entry) => entry.amendedByUserId).filter((id): id is string => Boolean(id)),
    ]);
    const amendmentNames = new Map(await Promise.all(
      [...amendmentUserIds].map(async (id) => [id, await getWorkspacePersonName(ctx, project.companyId, id)] as const),
    ));
    const amendmentsByRequirementId = new Map<string, Array<any>>();
    for (const amendment of amendments) {
      const current = amendmentsByRequirementId.get(amendment.requirementId) ?? [];
      current.push(amendment);
      amendmentsByRequirementId.set(amendment.requirementId, current);
    }

    const deadlineState = await getVendorDeadline(ctx, args.projectId, vendorContext.vendorId);
    const deadline = deadlineState.deadline;
    const deadlineAt = getEffectiveVendorDueAt(project, deadline);
    const deadlineLocked = isDeadlineLocked(deadlineAt ? { dueAt: deadlineAt } : null);

    const rows = requirementRows.map((requirement) => {
      const score = scoreByRequirementId.get(requirement.requirementId);
      const history = (scoreByRequirementId.has(requirement.requirementId) ? amendmentsByRequirementId.get(requirement.requirementId) ?? [] : [])
        .sort((a, b) => b.amendedAt - a.amendedAt)
        .map((entry) => ({
          originalScore: entry.originalScore,
          newScore: entry.newScore,
          originalComment: entry.originalComment ?? "",
          newComment: entry.newComment ?? "",
          amendedByDisplayName: recordedPersonName(amendmentNames.get(entry.amendedByUserId), entry.amendedByDisplayName, entry.amendedByUserId),
          amendedAt: entry.amendedAt,
          reason: entry.reason,
        }));

      return {
        requirementId: requirement.requirementId,
        text: requirement.text,
        type: requirement.type,
        priority: requirement.priority,
        score: score?.score ?? null,
        comment: score?.comment ?? "",
        evidenceLinks: safeEvidenceLinks(score?.evidenceLinks),
        amendedByDisplayName: score?.amendedByUserId
          ? recordedPersonName(amendmentNames.get(score.amendedByUserId), score.amendedByDisplayName, score.amendedByUserId)
          : score?.amendedByDisplayName ? personDisplayName(score.amendedByDisplayName) : null,
        amendedAt: score?.amendedAt ?? null,
        scorerScores: (scorerRowsByRequirementId.get(requirement.requirementId) ?? [])
          .sort((a, b) => a.scopeLabel.localeCompare(b.scopeLabel) || b.enteredAt - a.enteredAt),
        history,
      };
    });

    return {
      projectId: args.projectId,
      vendorUserId: vendorContext.vendorUserId,
      vendorName: vendorContext.vendorName,
      vendorContactName: vendorContext.vendorDisplayName,
      migrationRequired: answerState.migrationRequired,
      amendmentMigrationRequired,
      scoringScale: projectScoringScale(project),
      hasConflicts: [...(answerState.grouped.get(vendorContext.vendorId)?.values() ?? [])].some((answers) => answers.length > 1),
      scorerHistoryMigrationRequired: await scorerHistoryNeedsMigration(ctx, args.projectId),
      hasScorerHistoryConflicts: scorerHistory.hasConflicts,
      deadlineMigrationRequired: await vendorDeadlinesNeedMigration(ctx, args.projectId),
      deadlineConflict: deadlineState.hasConflict,
      deadlineAt,
      deadlineLocked,
      rows,
    };
  },
});

export const getProjectRequirementComparison = query({
  args: requirementComparisonValidator,
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);
    const requirements = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q: any) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .collect();
    const requirementRows = requirements.sort((a, b) => a.requirementId.localeCompare(b.requirementId));

    const vendors = (await getProjectVendors(ctx, project)).map((vendor) => ({
      vendorId: vendor.vendorId,
      vendorName: vendor.vendorName,
      vendorUserId: vendor.primaryContact?.userId ?? null,
      vendorContactName: vendor.primaryContact
        ? personDisplayName(vendor.primaryContact.displayName, vendor.primaryContact.userId)
        : null,
    }));
    const scorerAssignments = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q: any) => q.eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("role"), "company-scorer"))
      .filter((q: any) => q.eq(q.field("isActive"), true))
      .collect();
    const totalScorers = new Set(scorerAssignments.map((row: any) => row.userId)).size;

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const amendmentMigrationRequired = await vendorAmendmentsNeedMigration(ctx, args.projectId);
    const vendorComparison = await Promise.all(vendors.map(async (vendor) => {
      const scorerState = await getVendorScorerHistory(ctx, args.projectId, vendor.vendorId);
      const scorerRows = scorerState.scores;
      const scorerDisplayNamesByUserId = await getScorerDisplayNames(ctx, project, scorerRows.map((row) => row.enteredByUserId));
      const vendorRows = [...getUnconflictedVendorAnswers(answerState, vendor.vendorId).values()];
      const amendmentRows = amendmentMigrationRequired || answerState.migrationRequired ? [] : await ctx.db
        .query("scoreAmendments")
        .withIndex("by_project_vendor_id_requirement", (q) => q.eq("projectId", args.projectId).eq("vendorId", vendor.vendorId))
        .collect();

      const amendmentUserIds = new Set([
        ...amendmentRows.map((entry) => entry.amendedByUserId),
        ...vendorRows.map((entry) => entry.amendedByUserId).filter((id): id is string => Boolean(id)),
      ]);
      const amendmentNames = new Map(await Promise.all(
        [...amendmentUserIds].map(async (id) => [id, await getWorkspacePersonName(ctx, project.companyId, id)] as const),
      ));
      const scorerByRequirementId = new Map<string, Array<{
        scorerName: string;
        scorerDepartmentName: string;
        score: ScoreValue;
        comment: string;
        enteredAt: number;
      }>>();
      for (const row of scorerRows) {
        const current = scorerByRequirementId.get(row.requirementId) ?? [];
        current.push({
          scorerName: resolveScorerDisplayName({
            enteredByUserId: row.enteredByUserId,
            enteredByDisplayName: row.enteredByDisplayName,
            displayNameByUserId: scorerDisplayNamesByUserId,
          }),
          scorerDepartmentName: row.scorerDepartmentName ?? "No department snapshot",
          score: row.score,
          comment: row.comment ?? "",
          enteredAt: row.enteredAt,
        });
        scorerByRequirementId.set(row.requirementId, current);
      }

      const vendorByRequirementId = new Map(vendorRows.map((row) => [row.requirementId, row]));
      const amendmentsByRequirementId = new Map<string, Array<{
        originalScore: ScoreValue;
        newScore: ScoreValue;
        originalComment: string;
        newComment: string;
        amendedByDisplayName: string;
        amendedAt: number;
        reason: string;
      }>>();
      for (const row of amendmentRows) {
        if (!vendorByRequirementId.has(row.requirementId)) continue;
        const current = amendmentsByRequirementId.get(row.requirementId) ?? [];
        current.push({
          originalScore: row.originalScore,
          newScore: row.newScore,
          originalComment: row.originalComment ?? "",
          newComment: row.newComment ?? "",
          amendedByDisplayName: recordedPersonName(amendmentNames.get(row.amendedByUserId), row.amendedByDisplayName, row.amendedByUserId),
          amendedAt: row.amendedAt,
          reason: row.reason,
        });
        amendmentsByRequirementId.set(row.requirementId, current);
      }

      return {
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        vendorUserId: vendor.vendorUserId,
        vendorContactName: vendor.vendorContactName,
        scorerByRequirementId,
        scorerScoresForTotals: scorerRows.map((row) => ({ requirementId: row.requirementId, scorerKey: row.scorerScopeKey, score: row.score })),
        agreedVerdicts: await loadAgreedVerdicts(ctx, args.projectId, vendor.vendorId),
        vendorAnswersForTotals: vendorRows.map((row) => ({ requirementId: row.requirementId, score: row.score })),
        scorerHasConflicts: scorerState.hasConflicts,
        vendorByRequirementId,
        amendmentsByRequirementId,
        amendmentNames,
      };
    }));

    const rows = requirementRows.map((requirement) => {
      const cells = vendorComparison.map((vendor) => {
        const scorerDetails = (vendor.scorerByRequirementId.get(requirement.requirementId) ?? [])
          .sort((a, b) => a.scorerName.localeCompare(b.scorerName) || a.enteredAt - b.enteredAt);
        const scorerScoredCount = scorerDetails.length;
        const scorerAverage = scorerScoredCount > 0
          ? scorerDetails.reduce((sum, item) => sum + item.score, 0) / scorerScoredCount
          : null;

        const vendorAnswer = vendor.vendorByRequirementId.get(requirement.requirementId);
        const agreed = vendor.agreedVerdicts.get(requirement.requirementId) ?? null;
        const split = isSplit(vendor.scorerScoresForTotals.filter((row) => row.requirementId === requirement.requirementId));
        const amendmentHistory = (vendor.amendmentsByRequirementId.get(requirement.requirementId) ?? [])
          .sort((a, b) => b.amendedAt - a.amendedAt);

        return {
          vendorId: vendor.vendorId,
          vendorUserId: vendor.vendorUserId,
          scorerAverage,
          // An agreed verdict replaces the scorers' result.
          scorerOutcome: agreed ? agreed.verdict : scorerAverage === null ? null : requirementValue(scorerAverage, projectScoringScale(project)),
          isSplit: split,
          agreedVerdict: agreed ? {
            verdict: agreed.verdict,
            reason: agreed.reason,
            decidedByDisplayName: agreed.decidedByDisplayName,
            decidedAt: agreed.decidedAt,
          } : null,
          scorerScoredCount,
          totalScorers,
          scorerDetails,
          vendorScore: vendorAnswer?.score ?? null,
          vendorComment: vendorAnswer?.comment ?? "",
          vendorEvidenceLinks: safeEvidenceLinks(vendorAnswer?.evidenceLinks),
          vendorEnteredAt: vendorAnswer?.enteredAt ?? null,
          vendorIsAmended: Boolean(vendorAnswer?.amendedAt || vendorAnswer?.amendedByDisplayName || vendorAnswer?.amendmentReason),
          vendorAmendedByDisplayName: vendorAnswer?.amendedByUserId
            ? recordedPersonName(vendor.amendmentNames.get(vendorAnswer.amendedByUserId), vendorAnswer.amendedByDisplayName, vendorAnswer.amendedByUserId)
            : vendorAnswer?.amendedByDisplayName ? personDisplayName(vendorAnswer.amendedByDisplayName) : null,
          vendorAmendedAt: vendorAnswer?.amendedAt ?? null,
          vendorAmendmentReason: vendorAnswer?.amendmentReason ?? null,
          amendmentHistory,
        };
      });

      return {
        requirementId: requirement.requirementId,
        text: requirement.text,
        type: requirement.type,
        priority: requirement.priority,
        status: requirement.status,
        cells,
      };
    });

    const totalsRequirements = requirementRows.map((requirement) => ({
      requirementId: requirement.requirementId,
      type: requirement.type,
      priority: requirement.priority,
      status: requirement.status,
    }));
    const totalsByVendor = vendorComparison.map((vendor) => {
      // Shared with the project dashboard (convex/scoreTotals.ts) so both always agree.
      const totals = computeVendorTotals({
        requirements: totalsRequirements,
        assignedScorerCount: totalScorers,
        scale: projectScoringScale(project),
        agreedVerdicts: verdictValues(vendor.agreedVerdicts),
        scorerScores: vendor.scorerScoresForTotals,
        vendorAnswers: vendor.vendorAnswersForTotals,
      });
      return {
        vendorId: vendor.vendorId,
        vendorUserId: vendor.vendorUserId,
        mustCheck: totals.mustCheck,
        scorer: {
          requirements: totals.scorers.requirements,
          nfr: totals.scorers.nfr,
          combined: totals.scorers.combined,
        },
        vendor: {
          requirements: totals.vendorSelf.requirements,
          nfr: totals.vendorSelf.nfr,
          combined: totals.vendorSelf.combined,
        },
      };
    });

    const scorerBestCombined = totalsByVendor.reduce((max, row) => Math.max(max, row.scorer.combined), Number.NEGATIVE_INFINITY);
    const vendorBestCombined = totalsByVendor.reduce((max, row) => Math.max(max, row.vendor.combined), Number.NEGATIVE_INFINITY);
    const hasVendorAnswerConflicts = [...answerState.grouped.values()].some((requirements) =>
      [...requirements.values()].some((answers) => answers.length > 1));
    const scorerHistoryMigrationRequired = await scorerHistoryNeedsMigration(ctx, args.projectId);
    const hasScorerHistoryConflicts = vendorComparison.some((vendor) => vendor.scorerHasConflicts);

    return {
      projectId: args.projectId,
      scoringScale: projectScoringScale(project),
      migrationRequired: answerState.migrationRequired,
      amendmentMigrationRequired,
      hasVendorAnswerConflicts,
      scorerHistoryMigrationRequired,
      hasScorerHistoryConflicts,
      vendors: vendorComparison.map((vendor) => ({
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        vendorUserId: vendor.vendorUserId,
        vendorContactName: vendor.vendorContactName,
      })),
      rows,
      totalsByVendor,
      scorerBestVendorUserIds: scorerHistoryMigrationRequired || hasScorerHistoryConflicts
        ? []
        : totalsByVendor.filter((row) => row.scorer.combined === scorerBestCombined).flatMap((row) => row.vendorUserId ? [row.vendorUserId] : []),
      vendorBestVendorUserIds: answerState.migrationRequired || hasVendorAnswerConflicts
        ? []
        : totalsByVendor.filter((row) => row.vendor.combined === vendorBestCombined).flatMap((row) => row.vendorUserId ? [row.vendorUserId] : []),
    };
  },
});

/** Per-vendor scoring progress for one scorer scope. Shared by the scorer workboard and the to-do list. */
export async function buildScorerWorkboardRows(ctx: any, project: any, scopeKey: string) {
  const args = { projectId: project._id };
  const activeScope = { scopeKey };
  const requirements = await listScoringRequirements(ctx, project);
  // Scorers only see shortlisted vendors, and nothing until the Demos stage.
  const vendorRows = isScoringOpen(project) ? (await getProjectVendors(ctx, project)).filter((vendor) => vendor.shortlisted) : [];

  return await Promise.all(vendorRows.map(async (vendor) => {
      const scorerHistory = await getVendorScorerHistory(ctx, args.projectId, vendor.vendorId);
      const scorerScores = scorerHistory.scores.filter((row) => row.scorerScopeKey === activeScope.scopeKey);
      const answeredCount = new Set(scorerScores.map((row) => row.requirementId)).size;

      const { completion, hasConflict } = await getVendorScorerCompletion(ctx, args.projectId, vendor.vendorId, activeScope.scopeKey);

      const status = completion?.status === "completed"
        ? "completed"
        : answeredCount > 0
          ? "in-progress"
          : "not-started";

      return {
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        vendorUserId: vendor.primaryContact?.userId ?? null,
        vendorContactName: vendor.primaryContact
          ? personDisplayName(vendor.primaryContact.displayName, vendor.primaryContact.userId)
          : null,
        contactConflict: vendor.contacts.length > 1,
        hasScorerHistoryConflicts: scorerHistory.hasConflicts || hasConflict,
        answeredCount,
        totalRequirements: requirements.length,
        status,
        completedAt: completion?.completedAt ?? null,
        lastScoredAt: completion?.lastScoredAt ?? null,
      };
  }));
}

/** The caller's scorer scopes on a project, or none. Shared with the to-do list. */
export async function findScorerScopes(ctx: any, project: any, userIds: string[]) {
  try {
    return await resolveScorerScopes(ctx, project, userIds);
  } catch {
    return [];
  }
}

export const getScorerWorkboard = query({
  args: scorerWorkboardValidator,
  handler: async (ctx, args) => {
    const { project, identity, userIds } = await assertScorerAccess(ctx, args.projectId);
    const scopes = await resolveScorerScopes(ctx, project, userIds);
    const activeScope = resolveActiveScope(scopes, args.scopeKey);
    const rows = await buildScorerWorkboardRows(ctx, project, activeScope.scopeKey);
    const declaration = activeScope.scopeKey.startsWith("individual:")
      ? await loadConflictDeclaration(ctx, args.projectId, activeScope.scopeKey.slice("individual:".length))
      : null;
    const conflictIds = new Set((declaration?.conflictVendorIds ?? []).map(String));

    return {
      conflictDeclaration: declaration ? {
        conflictVendorIds: declaration.conflictVendorIds.map(String),
        notes: declaration.notes ?? "",
        declaredAt: declaration.declaredAt,
        updatedAt: declaration.updatedAt,
      } : null,
      projectId: args.projectId,
      scorerHistoryMigrationRequired: await scorerHistoryNeedsMigration(ctx, args.projectId),
      scorerCanSeePeerScores: Boolean(project.scorerCanSeePeerScores),
      selectionStage: projectSelectionStage(project),
      scorerScopes: scopes.map((scope) => ({ scopeKey: scope.scopeKey, scopeType: scope.scopeType, label: scope.label })),
      activeScopeKey: activeScope.scopeKey,
      vendors: rows
        .map((row) => ({ ...row, conflicted: conflictIds.has(String(row.vendorId)) }))
        .sort((a, b) => a.vendorName.localeCompare(b.vendorName)),
    };
  },
});

export const getScorerVendorGrid = query({
  args: scorerVendorGridValidator,
  handler: async (ctx, args) => {
    const { project, identity, userIds } = await assertScorerAccess(ctx, args.projectId);
    const scopes = await resolveScorerScopes(ctx, project, userIds);
    const activeScope = resolveActiveScope(scopes, args.scopeKey);
    let scorerDisplayNamesByUserId = await getScorerDisplayNames(ctx, project);
    if (Boolean(args.vendorId) === Boolean(args.vendorUserId)) {
      throw new Error("Select exactly one vendor organisation for scoring.");
    }
    const vendorRows = await getProjectVendors(ctx, project);
    const selectedVendor = args.vendorId
      ? vendorRows.find((row) => row.vendorId === args.vendorId)
      : args.vendorUserId ? findProjectVendorByUserId(vendorRows, args.vendorUserId) : null;

    if (!selectedVendor) {
      throw new Error("Vendor is not assigned to this project");
    }
    if (!isScoringOpen(project)) throw new Error(SCORING_NOT_OPEN);
    if (!selectedVendor.shortlisted) throw new Error(VENDOR_NOT_SHORTLISTED);

    const requirements = await listScoringRequirements(ctx, project);
    const scorerHistory = await getVendorScorerHistory(ctx, args.projectId, selectedVendor.vendorId);
    const ownScores = scorerHistory.scores.filter((row) => row.scorerScopeKey === activeScope.scopeKey);
    const ownScoreByRequirementId = new Map(ownScores.map((row) => [row.requirementId, row]));

    const { completion, hasConflict } = await getVendorScorerCompletion(ctx, args.projectId, selectedVendor.vendorId, activeScope.scopeKey);
    const isCompleted = completion?.status === "completed";

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const vendorSelfByRequirementId = isCompleted
      ? getUnconflictedVendorAnswers(answerState, selectedVendor.vendorId)
      : new Map();

    const peerScoresByRequirementId = new Map<string, Array<{
      scopeKey: string;
      scopeLabel: string;
      score: ScoreValue;
      comment: string;
      enteredByDisplayName: string;
      enteredAt: number;
    }>>();

    if (project.scorerCanSeePeerScores && isCompleted) {
      const allScorerScores = scorerHistory.scores;
      scorerDisplayNamesByUserId = await getScorerDisplayNames(ctx, project, allScorerScores.map((row) => row.enteredByUserId));

      for (const row of allScorerScores) {
        if (row.scorerScopeKey === activeScope.scopeKey) {
          continue;
        }

        const current = peerScoresByRequirementId.get(row.requirementId) ?? [];
        current.push({
          scopeKey: row.scorerScopeKey,
          scopeLabel: row.scorerScopeType === "individual" ? resolveScorerDisplayName({
            enteredByUserId: row.enteredByUserId,
            enteredByDisplayName: row.scorerScopeLabel,
            displayNameByUserId: scorerDisplayNamesByUserId,
          }) : row.scorerScopeLabel,
          score: row.score,
          comment: row.comment ?? "",
          enteredByDisplayName: resolveScorerDisplayName({
            enteredByUserId: row.enteredByUserId,
            enteredByDisplayName: row.enteredByDisplayName,
            displayNameByUserId: scorerDisplayNamesByUserId,
          }),
          enteredAt: row.enteredAt,
        });
        peerScoresByRequirementId.set(row.requirementId, current);
      }
    }

    const publishedClarifications = clarificationsForScorers(await loadProjectClarifications(ctx, args.projectId));
    const rows = requirements.map((requirement: any) => {
      const own = ownScoreByRequirementId.get(requirement.requirementId);
      const vendorSelf = vendorSelfByRequirementId.get(requirement.requirementId);

      return {
        requirementId: requirement.requirementId,
        text: requirement.text,
        type: requirement.type,
        priority: requirement.priority,
        ownScore: own?.score ?? null,
        ownComment: own?.comment ?? "",
        ownEnteredByDisplayName: own ? resolveScorerDisplayName({
          enteredByUserId: own.enteredByUserId,
          enteredByDisplayName: own.enteredByDisplayName,
          displayNameByUserId: scorerDisplayNamesByUserId,
        }) : null,
        ownScorerDepartmentName: own?.scorerDepartmentName ?? null,
        ownEnteredAt: own?.enteredAt ?? null,
        vendorScore: isCompleted ? (vendorSelf?.score ?? null) : null,
        vendorComment: isCompleted ? (vendorSelf?.comment ?? "") : null,
        vendorEvidenceLinks: isCompleted ? safeEvidenceLinks(vendorSelf?.evidenceLinks) : [],
        clarifications: publishedClarifications.filter((item) => item.requirementId === requirement.requirementId),
        peerScores: project.scorerCanSeePeerScores && isCompleted ? (peerScoresByRequirementId.get(requirement.requirementId) ?? []) : [],
      };
    });

    return {
      projectId: args.projectId,
      vendorId: selectedVendor.vendorId,
      vendorUserId: selectedVendor.primaryContact?.userId ?? null,
      vendorName: selectedVendor.vendorName,
      vendorContactName: selectedVendor.primaryContact
        ? personDisplayName(selectedVendor.primaryContact.displayName, selectedVendor.primaryContact.userId)
        : null,
      contactConflict: selectedVendor.contacts.length > 1,
      migrationRequired: answerState.migrationRequired,
      hasVendorAnswerConflicts: [...(answerState.grouped.get(selectedVendor.vendorId)?.values() ?? [])]
        .some((answers) => answers.length > 1),
      scorerHistoryMigrationRequired: await scorerHistoryNeedsMigration(ctx, args.projectId),
      hasScorerHistoryConflicts: scorerHistory.hasConflicts || hasConflict,
      scorerScope: {
        scopeKey: activeScope.scopeKey,
        scopeType: activeScope.scopeType,
        label: activeScope.label,
      },
      canSeePeerScores: Boolean(project.scorerCanSeePeerScores && isCompleted),
      scoringScale: projectScoringScale(project),
      isCompleted,
      completedAt: completion?.completedAt ?? null,
      rows,
    };
  },
});

export const saveScorerScore = mutation({
  args: scorerScoreValidator,
  handler: async (ctx, args) => {
    const { project, identity, userIds } = await assertScorerAccess(ctx, args.projectId);
    const scopes = await resolveScorerScopes(ctx, project, userIds);
    const activeScope = resolveActiveScope(scopes, args.scopeKey);

    if (!isScoringOpen(project)) throw new Error(SCORING_NOT_OPEN);
    const vendorRows = await listAssignedVendorUsers(ctx, project);
    const selectedVendor = vendorRows.find((row) => row.vendorUserId === args.vendorUserId);
    if (!selectedVendor) {
      throw new Error("Vendor is not assigned to this project");
    }

    const requirement = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .filter((q: any) => q.eq(q.field("requirementId"), args.requirementId))
      .first();

    if (!requirement) {
      throw new Error("Requirement not found in project");
    }

    if (requirement.status === "withdrawn" || requirement.priority === 0) {
      throw new Error("This requirement is not active for scoring");
    }
    assertScoreAllowed(project, args.score, args.comment);

    const now = Date.now();
    const scorerUserId = resolveScorerUserId(activeScope, identity);
    await assertNoConflict(ctx, args.projectId, scorerUserId, selectedVendor.vendorId);
    const departmentSnapshot = await getScorerDepartmentSnapshot(ctx, project.companyId, scorerUserId);
    const history = await assertWritableScorerHistory(ctx, args.projectId, selectedVendor.vendorId, activeScope.scopeKey);
    const existing = history.state.grouped.get(activeScope.scopeKey)?.get(args.requirementId)?.[0] ?? null;

    const payload = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: existing?.vendorUserId ?? args.vendorUserId,
      vendorId: selectedVendor.vendorId,
      scorerScopeKey: activeScope.scopeKey,
      scorerScopeLabel: activeScope.label,
      scorerScopeType: activeScope.scopeType,
      requirementId: args.requirementId,
      score: args.score,
      comment: args.comment?.trim() || undefined,
      enteredByUserId: existing?.enteredByUserId ?? scorerUserId,
      enteredByDisplayName: existing?.enteredByDisplayName ?? activeScope.label,
      scorerDepartmentId: existing?.scorerDepartmentId ?? departmentSnapshot.scorerDepartmentId,
      scorerDepartmentName: existing?.scorerDepartmentName ?? departmentSnapshot.scorerDepartmentName,
      enteredAt: existing?.enteredAt ?? now,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, payload);
    } else {
      await ctx.db.insert("scorerScores", payload);
    }

    const requirements = await listScoringRequirements(ctx, project);
    const allScopeScores = (await getVendorScorerHistory(ctx, args.projectId, selectedVendor.vendorId)).scores
      .filter((row) => row.scorerScopeKey === activeScope.scopeKey);
    const answeredCount = new Set(allScopeScores.map((row) => row.requirementId)).size;

    const completion = history.completion;

    const completionPayload = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: completion?.vendorUserId ?? args.vendorUserId,
      vendorId: selectedVendor.vendorId,
      scorerScopeKey: activeScope.scopeKey,
      scorerScopeLabel: activeScope.label,
      scorerScopeType: activeScope.scopeType,
      status: completion?.status === "completed" ? "completed" : "in-progress",
      answeredCount,
      totalRequirements: requirements.length,
      lastScoredAt: now,
      completedAt: completion?.completedAt,
      updatedByUserId: payload.enteredByUserId,
      updatedByDisplayName: payload.enteredByDisplayName,
      scorerDepartmentId: departmentSnapshot.scorerDepartmentId,
      scorerDepartmentName: departmentSnapshot.scorerDepartmentName,
      updatedAt: now,
    } as const;

    if (completion) {
      await ctx.db.patch(completion._id, completionPayload);
    } else {
      await ctx.db.insert("scorerCompletions", completionPayload);
    }

    await recordActivity(ctx, {
      actorUserId: payload.enteredByUserId,
      actorEmail: identity.email ?? undefined,
      action: "scorer_score_edit",
      details: `Saved scorer score for ${selectedVendor.vendorName}, ${args.requirementId} (${activeScope.label}), as ${args.score}.`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      requirementId: args.requirementId,
      scopeKey: activeScope.scopeKey,
      score: args.score,
      comment: payload.comment ?? "",
      answeredCount,
      totalRequirements: requirements.length,
      updated: Boolean(existing),
      savedAt: now,
    };
  },
});

export const completeScorerVendor = mutation({
  args: completeScorerVendorValidator,
  handler: async (ctx, args) => {
    const { project, identity, userIds } = await assertScorerAccess(ctx, args.projectId);
    const scopes = await resolveScorerScopes(ctx, project, userIds);
    const activeScope = resolveActiveScope(scopes, args.scopeKey);

    if (!isScoringOpen(project)) throw new Error(SCORING_NOT_OPEN);
    const vendorRows = await listAssignedVendorUsers(ctx, project);
    const selectedVendor = vendorRows.find((row) => row.vendorUserId === args.vendorUserId);
    if (!selectedVendor) {
      throw new Error("Vendor is not assigned to this project");
    }

    const requirements = await listScoringRequirements(ctx, project);
    const history = await assertWritableScorerHistory(ctx, args.projectId, selectedVendor.vendorId, activeScope.scopeKey);
    const scopeScores = history.state.scores.filter((row) => row.scorerScopeKey === activeScope.scopeKey);
    const answeredCount = new Set(scopeScores.map((row) => row.requirementId)).size;

    const now = Date.now();
    const scorerUserId = resolveScorerUserId(activeScope, identity);
    await assertNoConflict(ctx, args.projectId, scorerUserId, selectedVendor.vendorId);
    const departmentSnapshot = await getScorerDepartmentSnapshot(ctx, project.companyId, scorerUserId);
    const completion = history.completion;

    const completionPayload = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: completion?.vendorUserId ?? args.vendorUserId,
      vendorId: selectedVendor.vendorId,
      scorerScopeKey: activeScope.scopeKey,
      scorerScopeLabel: activeScope.label,
      scorerScopeType: activeScope.scopeType,
      status: "completed" as const,
      answeredCount,
      totalRequirements: requirements.length,
      lastScoredAt: completion?.lastScoredAt ?? now,
      completedAt: now,
      updatedByUserId: scorerUserId,
      updatedByDisplayName: activeScope.label,
      scorerDepartmentId: departmentSnapshot.scorerDepartmentId,
      scorerDepartmentName: departmentSnapshot.scorerDepartmentName,
      updatedAt: now,
    };

    if (completion) {
      await ctx.db.patch(completion._id, completionPayload);
    } else {
      await ctx.db.insert("scorerCompletions", completionPayload);
    }

    await recordActivity(ctx, {
      actorUserId: completionPayload.updatedByUserId,
      actorEmail: identity.email ?? undefined,
      action: "scorer_vendor_complete",
      details: `Marked scorer scoring complete for ${selectedVendor.vendorName} (${activeScope.label}).`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      scopeKey: activeScope.scopeKey,
      status: "completed" as const,
      answeredCount,
      totalRequirements: requirements.length,
      completedAt: now,
    };
  },
});

export const reopenScorerVendor = mutation({
  args: reopenScorerVendorValidator,
  handler: async (ctx, args) => {
    const { project, identity, userIds } = await assertScorerAccess(ctx, args.projectId);
    const scopes = await resolveScorerScopes(ctx, project, userIds);
    const activeScope = resolveActiveScope(scopes, args.scopeKey);

    if (isDeadlineLocked(project.scorerDeadline ? { dueAt: project.scorerDeadline } : null)) {
      throw new Error("Scorer completion can only be reopened before the scorer deadline.");
    }

    if (!isScoringOpen(project)) throw new Error(SCORING_NOT_OPEN);
    const vendorRows = await listAssignedVendorUsers(ctx, project);
    const selectedVendor = vendorRows.find((row) => row.vendorUserId === args.vendorUserId);
    if (!selectedVendor) {
      throw new Error("Vendor is not assigned to this project");
    }

    const { completion } = await assertWritableScorerHistory(ctx, args.projectId, selectedVendor.vendorId, activeScope.scopeKey);

    if (!completion || completion.status !== "completed") {
      throw new Error("This scorer vendor row is not completed.");
    }

    const now = Date.now();
    const scorerUserId = resolveScorerUserId(activeScope, identity);
    await ctx.db.patch(completion._id, {
      status: "in-progress",
      completedAt: undefined,
      updatedByUserId: scorerUserId,
      updatedByDisplayName: activeScope.label,
      updatedAt: now,
    });

    await recordActivity(ctx, {
      actorUserId: scorerUserId,
      actorEmail: identity.email ?? undefined,
      action: "scorer_vendor_reopen",
      details: `Reopened scorer completion for ${selectedVendor.vendorName} (${activeScope.label}).`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      scopeKey: activeScope.scopeKey,
      status: "in-progress" as const,
      completedAt: null,
      updatedAt: now,
    };
  },
});

export const backfillMissingScorerDepartmentSnapshots = internalMutation({
  args: backfillScorerSnapshotsValidator,
  handler: async (ctx, args) => {
    const scorerScores = args.projectId
      ? await ctx.db
          .query("scorerScores")
          .withIndex("by_project_vendor", (q: any) => q.eq("projectId", args.projectId))
          .collect()
      : await ctx.db.query("scorerScores").collect();

    let scorerScoresUpdated = 0;
    for (const row of scorerScores) {
      if (row.scorerDepartmentId && row.scorerDepartmentName) {
        continue;
      }

      const completion = await ctx.db
        .query("scorerCompletions")
        .withIndex("by_project_vendor_scope", (q) => q
          .eq("projectId", row.projectId)
          .eq("vendorUserId", row.vendorUserId)
          .eq("scorerScopeKey", row.scorerScopeKey))
        .first();

      const fallback = await resolveMemberDepartmentSnapshot(ctx, row.companyId, row.enteredByUserId);
      const scorerDepartmentId = row.scorerDepartmentId ?? completion?.scorerDepartmentId ?? fallback.scorerDepartmentId;
      const scorerDepartmentName = row.scorerDepartmentName ?? completion?.scorerDepartmentName ?? fallback.scorerDepartmentName;

      await ctx.db.patch(row._id, {
        scorerDepartmentId,
        scorerDepartmentName,
      });
      scorerScoresUpdated += 1;
    }

    const scorerCompletions = args.projectId
      ? await ctx.db
          .query("scorerCompletions")
          .withIndex("by_project_vendor", (q: any) => q.eq("projectId", args.projectId))
          .collect()
      : await ctx.db.query("scorerCompletions").collect();

    let scorerCompletionsUpdated = 0;
    for (const row of scorerCompletions) {
      if (row.scorerDepartmentId && row.scorerDepartmentName) {
        continue;
      }

      const fallback = await resolveMemberDepartmentSnapshot(ctx, row.companyId, row.updatedByUserId);
      await ctx.db.patch(row._id, {
        scorerDepartmentId: row.scorerDepartmentId ?? fallback.scorerDepartmentId,
        scorerDepartmentName: row.scorerDepartmentName ?? fallback.scorerDepartmentName,
      });
      scorerCompletionsUpdated += 1;
    }

    return {
      scorerScoresUpdated,
      scorerCompletionsUpdated,
    };
  },
});

export const clearProjectScorerData = internalMutation({
  args: clearProjectScorerDataValidator,
  handler: async (ctx, args) => {
    if (isProductionEnvironment()) {
      throw new Error("Project scorer data reset is disabled in production");
    }

    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new Error("Project not found");
    }

    const identity = await ctx.auth.getUserIdentity();
    const actorUserId = identity?.subject ?? identity?.tokenIdentifier ?? "system";

    const scorerScores = await ctx.db
      .query("scorerScores")
      .withIndex("by_project_vendor", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    const scorerCompletions = await ctx.db
      .query("scorerCompletions")
      .withIndex("by_project_vendor", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    const scorerViews = await ctx.db
      .query("projectViews")
      .withIndex("by_project_vendor", (q: any) => q.eq("projectId", args.projectId))
      .collect();

    for (const row of scorerScores) {
      await ctx.db.delete(row._id);
    }
    for (const row of scorerCompletions) {
      await ctx.db.delete(row._id);
    }
    for (const row of scorerViews) {
      await ctx.db.delete(row._id);
    }

    await recordActivity(ctx, {
      actorUserId,
      actorEmail: identity?.email ?? undefined,
      action: "clear_project_scorer_data",
      details: `Cleared scorer data for project ${args.projectId}: ${scorerScores.length} scorer scores, ${scorerCompletions.length} scorer completions, ${scorerViews.length} scorer views removed.`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      scorerScoresRemoved: scorerScores.length,
      scorerCompletionsRemoved: scorerCompletions.length,
      scorerViewsRemoved: scorerViews.length,
    };
  },
});

export const submitScore = mutation({
  args: scoreRowValidator,
  handler: async (ctx, args) => {
    const { project, identity, member }: { project: any; identity: any; member: any } = await assertScoringAccess(ctx, args.projectId);

    if (member.role === "vendor") {
      if (member.userId !== args.vendorUserId) {
        throw new Error("Vendor can only score their own submission");
      }

      const deadline = await requireWritableVendorDeadline(ctx, args.projectId, member.vendorId);
      const deadlineAt = getEffectiveVendorDueAt(project, deadline);
      if (isDeadlineLocked(deadlineAt ? { dueAt: deadlineAt } : null)) {
        throw new Error("Vendor scoring is locked after the deadline");
      }
    }
    const vendor = member.role === "vendor"
      ? { vendorId: member.vendorId }
      : findProjectVendorByUserId(await getProjectVendors(ctx, project), args.vendorUserId);
    if (!vendor) throw new Error("Vendor not assigned to this project");

    const requirement = await ctx.db
      .query("requirements")
      .withIndex("by_company_requirement", (q: any) => q.eq("companyId", project.companyId).eq("requirementId", args.requirementId))
      .filter((q: any) => q.eq(q.field("projectId"), args.projectId))
      .first();

    if (!requirement) {
      throw new Error("Requirement not found in project");
    }

    if (requirement.status === "withdrawn" || requirement.priority === 0) {
      throw new Error("This requirement is not active for scoring");
    }
    assertScoreAllowed(project, args.score, args.comment);

    const existing = requireWritableVendorAnswer(
      await getProjectVendorAnswerState(ctx, project), vendor.vendorId, args.requirementId,
    );

    const now = Date.now();
    const scoreRecord = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: existing?.vendorUserId ?? args.vendorUserId,
      vendorId: vendor.vendorId,
      requirementId: args.requirementId,
      score: args.score,
      comment: args.comment,
      enteredBy: identity.tokenIdentifier,
      enteredAt: now,
      amendedByUserId: existing?.amendedByUserId,
      amendedByDisplayName: existing?.amendedByDisplayName,
      amendedAt: existing?.amendedAt,
      amendmentReason: existing?.amendmentReason,
    };

    if (existing) {
      if (existing.score !== args.score || (existing.comment ?? "") !== (args.comment ?? "")) {
        const actorUserId = member.userId;
        await ctx.db.insert("scoreAmendments", {
          companyId: project.companyId, projectId: args.projectId, vendorUserId: existing.vendorUserId,
          vendorId: vendor.vendorId, requirementId: args.requirementId, originalScore: existing.score,
          newScore: args.score, originalComment: existing.comment, newComment: args.comment,
          originalEnteredBy: existing.enteredBy, originalEnteredAt: existing.enteredAt,
          amendedByUserId: actorUserId,
          amendedByDisplayName: await getWorkspacePersonName(ctx, project.companyId, actorUserId, identity.name),
          reason: "Vendor answer edited", amendedAt: now,
        });
      }
      await ctx.db.patch(existing._id, scoreRecord);
      return { ...scoreRecord, updated: true };
    }

    await ctx.db.insert("scores", scoreRecord);
    return { ...scoreRecord, updated: false };
  },
});

export const listScoreAmendments = query({
  args: {
    projectId: v.id("projects"),
    vendorUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return [] as const;
    }

    const { member, project }: { member: any; project: any } = await assertScoringAccess(ctx, args.projectId);
    if (member.role === "vendor" && member.userId !== args.vendorUserId) {
      throw new Error("Project access denied");
    }

    const vendor = member.role === "vendor"
      ? { vendorId: member.vendorId }
      : findProjectVendorByUserId(await getProjectVendors(ctx, project), args.vendorUserId);
    if (!vendor) throw new Error("Vendor not assigned to this project");
    if (await vendorAmendmentsNeedMigration(ctx, args.projectId)) {
      throw new Error("Vendor answer history needs migration. Ask a workspace admin for help.");
    }
    const answerState = await getProjectVendorAnswerState(ctx, project);
    if (answerState.migrationRequired) throw new Error("Vendor answers need migration before history can be viewed.");
    if ([...(answerState.grouped.get(vendor.vendorId)?.values() ?? [])].some((answers) => answers.length > 1)) {
      throw new Error("Conflicting vendor answers must be resolved before history can be viewed.");
    }
    const answers = getUnconflictedVendorAnswers(answerState, vendor.vendorId);
    const rows = await ctx.db.query("scoreAmendments")
      .withIndex("by_project_vendor_id_requirement", (q) => q.eq("projectId", args.projectId).eq("vendorId", vendor.vendorId))
      .collect();

    return rows
      .filter((row) => row.companyId === project.companyId && answers.has(row.requirementId))
      .map((row) => ({
        _id: row._id,
        projectId: row.projectId,
        vendorUserId: row.vendorUserId,
        requirementId: row.requirementId,
        originalScore: row.originalScore,
        newScore: row.newScore,
        amendedByUserId: row.amendedByUserId,
        amendedByDisplayName: row.amendedByDisplayName,
        reason: row.reason,
        amendedAt: row.amendedAt,
      }));
  },
});

export const amendVendorScore = mutation({
  args: scoreAmendmentValidator,
  handler: async (ctx, args) => {
    const { project, identity, actorUserId, actorDisplayName } = await assertVendorReviewAccess(ctx, args.projectId);
    const vendorContext = await resolveVendorReviewContext(ctx, project, args.vendorUserId);

    const deadline = await requireWritableVendorDeadline(ctx, args.projectId, vendorContext.vendorId);
    const deadlineAt = getEffectiveVendorDueAt(project, deadline);
    if (!isDeadlineLocked(deadlineAt ? { dueAt: deadlineAt } : null)) {
      throw new Error("Vendor score amendments are only allowed after the deadline");
    }

    const requirement = await ctx.db
      .query("requirements")
      .withIndex("by_company_requirement", (q: any) => q.eq("companyId", project.companyId).eq("requirementId", args.requirementId))
      .filter((q: any) => q.eq(q.field("projectId"), args.projectId))
      .first();

    if (!requirement) {
      throw new Error("Requirement not found in project");
    }

    const existing = requireWritableVendorAnswer(
      await getProjectVendorAnswerState(ctx, project), vendorContext.vendorId, args.requirementId,
    );

    if (!existing) {
      throw new Error("No vendor score found for this requirement");
    }

    const reason = args.reason.trim();
    if (!reason) {
      throw new Error("A reason is required to amend a vendor score");
    }

    const updatedComment = args.comment?.trim() ?? "";
    assertScoreAllowed(project, args.score, updatedComment);
    const amendmentRecord = {
      companyId: project.companyId,
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      vendorId: vendorContext.vendorId,
      requirementId: args.requirementId,
      originalScore: existing.score,
      newScore: args.score,
      originalComment: existing.comment ?? "",
      newComment: updatedComment,
      originalEnteredBy: existing.enteredBy,
      originalEnteredAt: existing.enteredAt,
      amendedByUserId: actorUserId,
      amendedByDisplayName: actorDisplayName,
      reason,
      amendedAt: Date.now(),
    };

    await ctx.db.insert("scoreAmendments", amendmentRecord);
    await ctx.db.patch(existing._id, {
      score: args.score,
      comment: updatedComment || undefined,
      amendedByUserId: amendmentRecord.amendedByUserId,
      amendedByDisplayName: amendmentRecord.amendedByDisplayName,
      amendedAt: amendmentRecord.amendedAt,
      amendmentReason: amendmentRecord.reason,
    });

    await recordActivity(ctx, {
      actorUserId,
      actorEmail: identity.email ?? undefined,
      action: "vendor_score_amend_admin",
      details: `Amended ${args.requirementId} for vendor ${vendorContext.vendorName}: ${existing.score} -> ${args.score}. Reason: ${reason}`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      _id: existing._id,
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      requirementId: args.requirementId,
      originalScore: existing.score,
      newScore: args.score,
      originalComment: existing.comment ?? "",
      newComment: updatedComment,
      amendedByDisplayName: actorDisplayName,
      amendedAt: amendmentRecord.amendedAt,
      reason,
    };
  },
});

export const reopenVendorAnswers = mutation({
  args: reopenVendorAnswersValidator,
  handler: async (ctx, args) => {
    const { project, identity, actorUserId } = await assertVendorReviewAccess(ctx, args.projectId);
    const vendorContext = await resolveVendorReviewContext(ctx, project, args.vendorUserId);

    if (!Number.isFinite(args.dueAt) || args.dueAt <= Date.now()) {
      throw new Error("Choose a future date to reopen this vendor response window");
    }

    const existingDeadline = await requireWritableVendorDeadline(ctx, args.projectId, vendorContext.vendorId);
    const now = Date.now();

    if (existingDeadline) {
      await ctx.db.patch(existingDeadline._id, {
        dueAt: args.dueAt,
        status: "in-progress",
        submittedAt: undefined,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("projectDeadlines", {
        companyId: project.companyId,
        projectId: args.projectId,
        targetType: "vendor",
        targetUserId: args.vendorUserId,
        vendorId: vendorContext.vendorId,
        dueAt: args.dueAt,
        status: "in-progress",
        createdAt: now,
        updatedAt: now,
      });
    }

    await recordActivity(ctx, {
      actorUserId,
      actorEmail: identity.email ?? undefined,
      action: "vendor_answers_reopened",
      details: `Reopened vendor responses for ${vendorContext.vendorName} until ${new Date(args.dueAt).toISOString()}.`,
      companyId: project.companyId,
      projectId: args.projectId,
    });

    return {
      projectId: args.projectId,
      vendorUserId: args.vendorUserId,
      deadlineAt: args.dueAt,
      status: "in-progress" as const,
    };
  },
});
