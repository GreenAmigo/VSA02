import { query, type QueryCtx } from "./_generated/server";
import { loadConflictDeclarations } from "./conflictData";
import { loadProjectClarifications } from "./clarificationData";
import { safeEvidenceLinks, type EvidenceLink } from "./evidenceLinks";
import type { Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { assertVendorReviewAccess } from "./scores";
import { buildProjectDashboard } from "./dashboard";
import { getProjectVendors } from "./projectVendors";
import { getProjectVendorAnswerState, getUnconflictedVendorAnswers } from "./vendorAnswers";
import { getVendorScorerHistory } from "./scorerHistory";
import { averageScorerScore, isScorable, isSplit, requirementValue } from "./scoreTotals";
import { loadAgreedVerdicts } from "./agreedVerdictData";
import { projectScoringScale, type ScoreValue } from "./scoringScale";
import { getCompanyBranding } from "./branding";

function isEmailLike(value: string | null | undefined) {
  return Boolean(value && value.includes("@"));
}

/** A person's display name in this workspace; never an ID, and an email only as a last resort. */
async function personName(ctx: QueryCtx, companyId: Id<"companies">, userId: string, recorded?: string | null) {
  const member = await ctx.db.query("companyMembers")
    .withIndex("by_company_user", (q) => q.eq("companyId", companyId).eq("userId", userId))
    .first();
  for (const candidate of [member?.displayName, recorded]) {
    if (candidate && !isEmailLike(candidate) && !candidate.startsWith("user_") && !candidate.startsWith("https://")) return candidate;
  }
  return member?.email ?? recorded ?? "Unknown person";
}

/**
 * Sign-off report for one project (consultants and company admins only).
 * Summary figures come from the same calculation as the dashboard.
 */
export const getProjectReport = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const { project } = await assertVendorReviewAccess(ctx, args.projectId);
    const company = await ctx.db.get(project.companyId as Id<"companies">);
    const summary = await buildProjectDashboard(ctx, project, args.projectId);

    const requirementDocs = (await ctx.db
      .query("requirements")
      .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
      .take(2000))
      .sort((a, b) => a.requirementId.localeCompare(b.requirementId));

    const vendors = await getProjectVendors(ctx, project);
    const answerState = await getProjectVendorAnswerState(ctx, project);
    const names = new Map<string, string>();
    const nameOf = async (userId: string, recorded?: string | null) => {
      if (!names.has(userId)) names.set(userId, await personName(ctx, project.companyId, userId, recorded));
      return names.get(userId)!;
    };

    const scorerScores: Array<{
      requirementId: string; vendorName: string; scorerName: string; departmentName: string;
      score: ScoreValue; comment: string; enteredAt: number;
    }> = [];
    const views: Array<{ vendorName: string; scorerName: string; departmentName: string; viewText: string; updatedAt: number }> = [];
    const amendments: Array<{
      requirementId: string; vendorName: string; originalScore: ScoreValue; newScore: ScoreValue;
      originalComment: string; newComment: string; amendedBy: string; reason: string; amendedAt: number;
    }> = [];
    const perVendor = new Map<string, {
      scorer: Map<string, Array<{ requirementId: string; scorerKey: string; score: ScoreValue }>>;
      answers: Map<string, { score: ScoreValue; comment: string; amended: boolean; evidenceLinks: EvidenceLink[] }>;
      agreed: Map<string, Doc<"agreedVerdicts">>;
    }>();
    const agreedVerdicts: Array<{
      requirementId: string; vendorName: string; verdict: ScoreValue; reason: string; decidedBy: string; decidedAt: number;
    }> = [];

    for (const vendor of vendors) {
      const history = await getVendorScorerHistory(ctx, args.projectId, vendor.vendorId);
      const scorerByRequirement = new Map<string, Array<{ requirementId: string; scorerKey: string; score: ScoreValue }>>();
      for (const row of history.scores) {
        const list = scorerByRequirement.get(row.requirementId) ?? [];
        list.push({ requirementId: row.requirementId, scorerKey: row.scorerScopeKey, score: row.score });
        scorerByRequirement.set(row.requirementId, list);
        scorerScores.push({
          requirementId: row.requirementId,
          vendorName: vendor.vendorName,
          scorerName: await nameOf(row.enteredByUserId, row.enteredByDisplayName),
          departmentName: row.scorerDepartmentName ?? "",
          score: row.score,
          comment: row.comment ?? "",
          enteredAt: row.enteredAt,
        });
      }
      const answers = new Map<string, { score: ScoreValue; comment: string; amended: boolean; evidenceLinks: EvidenceLink[] }>();
      for (const [requirementId, answer] of getUnconflictedVendorAnswers(answerState, vendor.vendorId)) {
        answers.set(requirementId, { score: answer.score, comment: answer.comment ?? "", amended: Boolean(answer.amendedAt), evidenceLinks: safeEvidenceLinks(answer.evidenceLinks) });
      }
      const agreed = await loadAgreedVerdicts(ctx, args.projectId, vendor.vendorId);
      for (const row of agreed.values()) {
        agreedVerdicts.push({
          requirementId: row.requirementId,
          vendorName: vendor.vendorName,
          verdict: row.verdict,
          reason: row.reason,
          decidedBy: await nameOf(row.decidedByUserId, row.decidedByDisplayName),
          decidedAt: row.decidedAt,
        });
      }
      perVendor.set(vendor.vendorId, { scorer: scorerByRequirement, answers, agreed });

      const viewRows = await ctx.db.query("projectViews")
        .withIndex("by_project_vendor_id", (q) => q.eq("projectId", args.projectId).eq("vendorId", vendor.vendorId))
        .take(500);
      for (const row of viewRows) {
        if (!row.viewText.trim()) continue;
        views.push({
          vendorName: vendor.vendorName,
          scorerName: await nameOf(row.scorerUserId),
          departmentName: row.scorerDepartmentName ?? "",
          viewText: row.viewText,
          updatedAt: row.updatedAt ?? row.createdAt,
        });
      }

      const amendmentRows = await ctx.db.query("scoreAmendments")
        .withIndex("by_project_vendor_id_requirement", (q) => q.eq("projectId", args.projectId).eq("vendorId", vendor.vendorId))
        .take(2000);
      for (const row of amendmentRows) {
        amendments.push({
          requirementId: row.requirementId,
          vendorName: vendor.vendorName,
          originalScore: row.originalScore,
          newScore: row.newScore,
          originalComment: row.originalComment ?? "",
          newComment: row.newComment ?? "",
          amendedBy: await nameOf(row.amendedByUserId, row.amendedByDisplayName),
          reason: row.reason,
          amendedAt: row.amendedAt,
        });
      }
    }

    const comparison = requirementDocs.map((requirement) => ({
      requirementId: requirement.requirementId,
      text: requirement.text,
      type: requirement.type,
      priority: requirement.priority,
      status: requirement.status,
      counted: isScorable(requirement),
      cells: vendors.map((vendor) => {
        const data = perVendor.get(vendor.vendorId);
        const requirementScores = data?.scorer.get(requirement.requirementId) ?? [];
        const { average, count } = averageScorerScore(requirementScores);
        const answer = data?.answers.get(requirement.requirementId) ?? null;
        const agreed = data?.agreed.get(requirement.requirementId) ?? null;
        return {
          vendorId: vendor.vendorId,
          // An agreed verdict replaces the scorers' result.
          scorerVerdict: agreed ? agreed.verdict : average === null ? null : requirementValue(average, projectScoringScale(project)),
          isSplit: isSplit(requirementScores),
          hasAgreedVerdict: Boolean(agreed),
          scorersScored: count,
          vendorScore: answer?.score ?? null,
          vendorComment: answer?.comment ?? "",
          vendorEvidenceLinks: answer?.evidenceLinks ?? [],
          vendorAmended: answer?.amended ?? false,
        };
      }),
    }));

    const sortRows = <T extends { vendorName: string }>(rows: T[], key: (row: T) => string) =>
      rows.sort((a, b) => a.vendorName.localeCompare(b.vendorName) || key(a).localeCompare(key(b)));

    const branding = company ? await getCompanyBranding(ctx, company) : null;

    return {
      companyName: company?.name ?? "",
      brandName: branding?.brandName ?? null,
      brandLogoUrl: branding?.logoUrl ?? null,
      projectName: project.name as string,
      projectDescription: (project.description as string | undefined) ?? "",
      scoringScale: projectScoringScale(project),
      vendorDeadlineAt: typeof project.vendorDeadline === "number" ? project.vendorDeadline as number : null,
      scorerDeadlineAt: typeof project.scorerDeadline === "number" ? project.scorerDeadline as number : null,
      summary,
      vendorNames: vendors.map((vendor) => ({ vendorId: vendor.vendorId, vendorName: vendor.vendorName })),
      comparison,
      scorerScores: sortRows(scorerScores, (row) => `${row.requirementId} ${row.scorerName}`),
      views: sortRows(views, (row) => row.scorerName),
      amendments: sortRows(amendments, (row) => `${row.requirementId} ${row.amendedAt}`),
      agreedVerdicts: sortRows(agreedVerdicts, (row) => row.requirementId),
      conflictDeclarations: await (async () => {
        const declarations = await loadConflictDeclarations(ctx, args.projectId);
        const scorerRows = (await ctx.db.query("projectMembers")
          .withIndex("by_company_project", (q) => q.eq("companyId", project.companyId).eq("projectId", args.projectId))
          .take(200)).filter((row) => row.role === "company-scorer" && row.isActive);
        return await Promise.all(scorerRows.map(async (row) => {
          const declaration = declarations.find((item) => item.scorerUserId === row.userId) ?? null;
          return {
            scorerName: await nameOf(row.userId, row.displayName),
            declaration: !declaration
              ? "Not declared"
              : declaration.conflictVendorIds.length === 0
                ? "No conflicts"
                : `Conflict with ${declaration.conflictVendorIds.map((id) => vendors.find((vendor) => vendor.vendorId === id)?.vendorName ?? "a former vendor").join(", ")} (did not score ${declaration.conflictVendorIds.length === 1 ? "that vendor" : "those vendors"})`,
            notes: declaration?.notes ?? "",
            declaredAt: declaration?.updatedAt ?? null,
          };
        }));
      })(),
      clarifications: await Promise.all((await loadProjectClarifications(ctx, args.projectId)).map(async (row) => ({
        requirementId: row.requirementId,
        vendorName: vendors.find((vendor) => vendor.vendorId === row.vendorId)?.vendorName ?? "Vendor no longer on this project",
        question: row.question,
        askedAt: row.askedAt,
        answer: row.answer ?? "",
        answeredAt: row.answeredAt ?? null,
        answeredBy: row.answeredByUserId ? await nameOf(row.answeredByUserId, row.answeredByDisplayName) : "",
        sharedWith: !row.answer ? "Not answered yet" : row.visibility === "asker-only" ? "The asking vendor only" : "All vendors",
      }))),
    };
  },
});
