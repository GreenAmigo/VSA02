import { query, type QueryCtx } from "./_generated/server";
import { conflictedScopeKeys, loadConflictDeclarations } from "./conflictData";
import { isScoringOpen, projectSelectionStage } from "./selectionStage";
import { loadVendorCosts } from "./commercial";
import { periodTotal, pickCheapest, projectCostCurrency, projectCostPeriodYears } from "./commercialMaths";
import { loadAgreedVerdicts, verdictValues } from "./agreedVerdictData";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getProjectVendors } from "./projectVendors";
import { getProjectVendorAnswerState, getUnconflictedVendorAnswers } from "./vendorAnswers";
import { getVendorScorerCompletion, getVendorScorerHistory, scorerHistoryNeedsMigration } from "./scorerHistory";
import { assertVendorReviewAccess } from "./scores";
import { effectiveVendorDueAt, getVendorDeadline } from "./vendorDeadlines";
import { computeMaximumTotals, computeVendorTotals, isScorable, pickLeaders, type TotalsRequirement } from "./scoreTotals";
import { projectScoringScale } from "./scoringScale";

/**
 * Project dashboard (Phase 6b). Consultants and company admins only.
 * Official totals use the company scorers' scores (priority x average score);
 * vendor self-score totals are returned alongside for comparison.
 * One answer per vendor organisation per requirement; nothing is subtracted.
 */
export const getProjectDashboard = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);
    return await buildProjectDashboard(ctx, project, args.projectId);
  },
});

/**
 * Builds the dashboard figures. Shared by the dashboard and the sign-off report so
 * both always show the same numbers. Callers MUST check access first.
 */
export async function buildProjectDashboard(ctx: QueryCtx, project: Doc<"projects">, projectId: Id<"projects">) {
    const args = { projectId };

    const requirementDocs = await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .take(2000);
    const requirements: TotalsRequirement[] = requirementDocs.map((row) => ({
      requirementId: row.requirementId,
      type: row.type,
      priority: row.priority,
      status: row.status,
    }));

    const scorerAssignments = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) => q.eq("projectId", args.projectId))
      .take(500);
    const assignedScorerUserIds = [...new Set(scorerAssignments
      .filter((row) => row.isActive && row.role === "company-scorer")
      .map((row) => row.userId))];

    // Scorer names and CURRENT departments (per-score department snapshots are used for score reporting).
    const scorers = await Promise.all(assignedScorerUserIds.map(async (userId) => {
      const membership = await ctx.db.query("companyMembers")
        .withIndex("by_company_user", (q) => q.eq("companyId", project.companyId).eq("userId", userId))
        .first();
      const assignment = scorerAssignments.find((row) => row.userId === userId);
      const department = membership?.departmentId ? await ctx.db.get(membership.departmentId) : null;
      const name = membership?.displayName && !membership.displayName.includes("@")
        ? membership.displayName
        : assignment?.displayName ?? membership?.email ?? "Unnamed scorer";
      return { userId, name, departmentName: department?.name ?? null };
    }));
    const scorableRequirementDocs = requirementDocs
      .filter((row) => isScorable(row))
      .sort((a, b) => a.requirementId.localeCompare(b.requirementId));

    const answerState = await getProjectVendorAnswerState(ctx, project);
    const scorerHistoryMigrationRequired = await scorerHistoryNeedsMigration(ctx, args.projectId);
    const vendors = await getProjectVendors(ctx, project);

    const declarations = await loadConflictDeclarations(ctx, args.projectId);
    const vendorRows = await Promise.all(vendors.map(async (vendor) => {
      // Scorers who declared a conflict with this vendor aren't expected to score it.
      const conflicted = conflictedScopeKeys(declarations, vendor.vendorId);
      const expectedScorers = assignedScorerUserIds.filter((userId) => !conflicted.has(`individual:${userId}`)).length;
      const scorerHistory = await getVendorScorerHistory(ctx, args.projectId, vendor.vendorId);
      const vendorAnswers = [...getUnconflictedVendorAnswers(answerState, vendor.vendorId).values()];
      const agreedVerdicts = verdictValues(await loadAgreedVerdicts(ctx, args.projectId, vendor.vendorId));
      const totals = computeVendorTotals({
        agreedVerdicts,
        requirements,
        assignedScorerCount: expectedScorers,
        scale: projectScoringScale(project),
        scorerScores: scorerHistory.scores.map((row) => ({
          requirementId: row.requirementId,
          scorerKey: row.scorerScopeKey,
          score: row.score,
        })),
        vendorAnswers: vendorAnswers.map((row) => ({ requirementId: row.requirementId, score: row.score })),
      });

      const scorableIds = new Set(scorableRequirementDocs.map((row) => row.requirementId));
      const scorerProgress = await Promise.all(scorers.map(async (scorer) => {
        const scopeKey = `individual:${scorer.userId}`;
        const { completion } = await getVendorScorerCompletion(ctx, args.projectId, vendor.vendorId, scopeKey);
        const answered = new Set(scorerHistory.scores
          .filter((row) => row.scorerScopeKey === scopeKey && scorableIds.has(row.requirementId))
          .map((row) => row.requirementId)).size;
        return {
          userId: scorer.userId,
          name: scorer.name,
          departmentName: scorer.departmentName,
          answered,
          total: scorableIds.size,
          completed: completion?.status === "completed",
          completedAt: completion?.status === "completed" ? completion.completedAt ?? null : null,
          conflicted: conflicted.has(scopeKey),
        };
      }));
      const scorersCompleted = scorerProgress.filter((row) => row.completed && !row.conflicted).length;

      const scoredIds = new Set(scorerHistory.scores.map((row) => row.requirementId));
      const unscoredRequirements = scorableRequirementDocs
        .filter((row) => !scoredIds.has(row.requirementId))
        .map((row) => ({ requirementId: row.requirementId, text: row.text, type: row.type, priority: row.priority }));

      // Vendor submission status. The page compares deadlineAt with the current time to show CLOSED.
      const deadlineState = await getVendorDeadline(ctx, args.projectId, vendor.vendorId);
      const deadline = deadlineState.deadline;
      const deadlineAt = effectiveVendorDueAt(project, deadline);
      const submissionStatus: "not-started" | "in-progress" | "submitted" = deadline?.status === "submitted"
        ? "submitted"
        : totals.coverage.vendorAnswered > 0 ? "in-progress" : "not-started";

      const hasAnswerConflicts = [...(answerState.grouped.get(vendor.vendorId)?.values() ?? [])]
        .some((answers) => answers.length > 1);

      return {
        vendorId: vendor.vendorId,
        vendorName: vendor.vendorName,
        shortlisted: vendor.shortlisted,
        totals,
        scorersCompleted,
        expectedScorers,
        scorerProgress,
        unscoredRequirements,
        submission: {
          status: submissionStatus,
          submittedAt: deadline?.submittedAt ?? null,
          deadlineAt,
          hasConflict: deadlineState.hasConflict,
        },
        hasScorerConflicts: scorerHistory.hasConflicts,
        hasAnswerConflicts,
      };
    }));

    const blockedByData = answerState.migrationRequired || scorerHistoryMigrationRequired
      || vendorRows.some((row) => row.hasScorerConflicts || row.hasAnswerConflicts);

    // Only shortlisted vendors are scored, so only they can lead or hold up "scoring complete".
    const scoredRows = vendorRows.filter((row) => row.shortlisted);
    const scorerLeader = blockedByData || !isScoringOpen(project) ? { vendorIds: [], isTie: false } : pickLeaders(scoredRows.map((row) => ({
      vendorId: row.vendorId,
      combined: row.totals.scorers.combined,
      hasAnyScore: row.totals.coverage.fullyScored + row.totals.coverage.partlyScored > 0,
    })));
    const vendorSelfLeader = blockedByData ? { vendorIds: [], isTie: false } : pickLeaders(vendorRows.map((row) => ({
      vendorId: row.vendorId,
      combined: row.totals.vendorSelf.combined,
      hasAnyScore: row.totals.coverage.vendorAnswered > 0,
    })));

    // Commercial comparison: beside the fit score, never added into it.
    const costPeriodYears = projectCostPeriodYears(project);
    const costRows = await Promise.all(vendorRows.map(async (row) => {
      const costs = await loadVendorCosts(ctx, args.projectId, row.vendorId);
      return {
        vendorId: row.vendorId,
        vendorName: row.vendorName,
        oneOffCost: costs?.oneOffCost ?? null,
        annualCost: costs?.annualCost ?? null,
        periodTotal: costs ? periodTotal(costs.oneOffCost, costs.annualCost, costPeriodYears) : null,
        notes: costs?.notes ?? "",
        updatedByDisplayName: costs?.updatedByDisplayName ?? null,
        updatedAt: costs?.updatedAt ?? null,
      };
    }));
    const commercial = {
      currency: projectCostCurrency(project),
      periodYears: costPeriodYears,
      vendors: costRows,
      cheapestVendorIds: pickCheapest(costRows.map((row) => ({ vendorId: row.vendorId, total: row.periodTotal }))),
    };

    const allScoringComplete = isScoringOpen(project) && assignedScorerUserIds.length > 0 && scoredRows.length > 0
      && scoredRows.every((row) => row.scorersCompleted === row.expectedScorers);

    return {
      projectId: args.projectId,
      projectName: project.name as string,
      scoringScale: projectScoringScale(project),
      selectionStage: projectSelectionStage(project),
      scorerDeadlineAt: typeof project.scorerDeadline === "number" ? project.scorerDeadline as number : null,
      assignedScorerCount: assignedScorerUserIds.length,
      // The range: totals if every requirement were Met.
      maximum: computeMaximumTotals(requirements),
      migrationRequired: answerState.migrationRequired,
      scorerHistoryMigrationRequired,
      hasDataConflicts: vendorRows.some((row) => row.hasScorerConflicts || row.hasAnswerConflicts),
      vendors: vendorRows,
      commercial,
      leader: {
        scorers: { ...scorerLeader, isProvisional: !allScoringComplete },
        vendorSelf: { ...vendorSelfLeader, isProvisional: !allScoringComplete },
      },
    };
}
