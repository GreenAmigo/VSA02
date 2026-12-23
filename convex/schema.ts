import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  companies: defineTable({
    name: v.string(),
    slug: v.string(),
    createdBy: v.string(),
    createdAt: v.number(),
    isActive: v.boolean(),
    ssoProvider: v.optional(v.string()),
    isTestData: v.optional(v.boolean()),
    // Client branding, set by VS Consultants only (shown in the app header and on reports).
    brandName: v.optional(v.string()),
    brandLogoStorageId: v.optional(v.id("_storage")),
  }).index("by_slug", ["slug"]),

  consultants: defineTable({
    userId: v.string(),
    email: v.optional(v.string()),
    displayName: v.string(),
    isActive: v.boolean(),
    grantedAt: v.number(),
    grantedBy: v.optional(v.string()),
    isTestData: v.optional(v.boolean()),
  }).index("by_user", ["userId"]),

  companyMembers: defineTable({
    companyId: v.id("companies"),
    userId: v.string(),
    email: v.optional(v.string()),
    displayName: v.string(),
    role: v.union(v.literal("company-admin"), v.literal("company-scorer"), v.literal("vendor")),
    departmentId: v.optional(v.id("workspaceDepartments")),
    vendorId: v.optional(v.id("vendorOrganizations")),
    isActive: v.boolean(),
    createdAt: v.number(),
    isTestData: v.optional(v.boolean()),
  }).index("by_company_user", ["companyId", "userId"])
    .index("by_company_role", ["companyId", "role"])
    .index("by_user", ["userId"])
    .index("by_email", ["email"]),

  vendorOrganizations: defineTable({
    companyId: v.id("companies"),
    name: v.string(),
    contactEmail: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("deactivated")),
    createdByUserId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    isTestData: v.optional(v.boolean()),
  }).index("by_company_name", ["companyId", "name"])
    .index("by_company_status", ["companyId", "status"]),

  workspaceInvites: defineTable({
    companyId: v.id("companies"),
    email: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("company-admin"), v.literal("company-scorer"), v.literal("vendor")),
    departmentId: v.optional(v.id("workspaceDepartments")),
    vendorId: v.optional(v.id("vendorOrganizations")),
    status: v.union(v.literal("invited"), v.literal("active"), v.literal("deactivated"), v.literal("cancelled"), v.literal("expired")),
    invitedByUserId: v.string(),
    invitedAt: v.number(),
    expiresAt: v.number(),
    acceptedAt: v.optional(v.number()),
    deactivatedAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
    expiredAt: v.optional(v.number()),
    isTestData: v.optional(v.boolean()),
  }).index("by_company_email", ["companyId", "email"])
    .index("by_email", ["email"])
    .index("by_company_status", ["companyId", "status"]),

  workspaceDepartments: defineTable({
    companyId: v.id("companies"),
    name: v.string(),
    createdByUserId: v.string(),
    createdAt: v.number(),
    isActive: v.boolean(),
    isTestData: v.optional(v.boolean()),
  }).index("by_company_name", ["companyId", "name"]),

  departmentMembers: defineTable({
    companyId: v.id("companies"),
    departmentId: v.id("workspaceDepartments"),
    userId: v.string(),
    email: v.optional(v.string()),
    displayName: v.string(),
    role: v.optional(v.union(v.literal("company-admin"), v.literal("company-scorer"), v.literal("vendor"))),
    createdAt: v.number(),
    isActive: v.boolean(),
  }).index("by_department_user", ["departmentId", "userId"])
    .index("by_company_department", ["companyId", "departmentId"])
    .index("by_company_user", ["companyId", "userId"]),

  projects: defineTable({
    companyId: v.id("companies"),
    name: v.string(),
    description: v.optional(v.string()),
    vendorDeadline: v.optional(v.number()),
    scorerDeadline: v.optional(v.number()),
    scorerCanSeePeerScores: v.optional(v.boolean()),
    scoringScale: v.optional(v.union(v.literal("met-not-met"), v.literal("three-point"))),
    // Commercial comparison: one currency and one comparison period per project.
    costCurrency: v.optional(v.union(v.literal("GBP"), v.literal("EUR"))),
    costPeriodYears: v.optional(v.number()),
    // Selection stage: "rfp" (vendors answer) then "demos" (shortlisted vendors are scored). Missing = "demos".
    selectionStage: v.optional(v.union(v.literal("rfp"), v.literal("demos"))),
    createdBy: v.string(),
    createdAt: v.number(),
    status: v.union(v.literal("draft"), v.literal("active")),
    isArchived: v.optional(v.boolean()),
    isTestData: v.optional(v.boolean()),
  }).index("by_company", ["companyId"]),

  projectMembers: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    userId: v.string(),
    role: v.union(v.literal("company-admin"), v.literal("company-scorer"), v.literal("vendor")),
    displayName: v.string(),
    departmentId: v.optional(v.id("workspaceDepartments")),
    departmentName: v.optional(v.string()),
    isActive: v.boolean(),
    createdAt: v.number(),
    isTestData: v.optional(v.boolean()),
  }).index("by_project_user", ["projectId", "userId"])
    .index("by_company_project", ["companyId", "projectId"])
    .index("by_company_user", ["companyId", "userId"]),

  projectVendors: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    createdAt: v.number(),
    // Shortlisted for the demos. Missing = shortlisted (older projects).
    shortlisted: v.optional(v.boolean()),
    isTestData: v.optional(v.boolean()),
  }).index("by_project_vendor", ["projectId", "vendorId"])
    .index("by_company_project", ["companyId", "projectId"]),

  // UNUSED since Nov 2026: the vendor magic-link sign-in was removed (vendors sign in via WorkOS).
  // Kept only so existing rows don't block deploys; remove once the table is confirmed empty.
  vendorLoginTokens: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    userId: v.string(),
    email: v.string(),
    token: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
  }).index("by_token", ["token"])
    .index("by_project_user", ["projectId", "userId"]),

  requirements: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    requirementId: v.string(),
    text: v.string(),
    type: v.union(v.literal("user-story"), v.literal("nfr")),
    priority: v.union(v.literal(9), v.literal(3), v.literal(1), v.literal(0)),
    status: v.union(v.literal("active"), v.literal("withdrawn")),
    createdAt: v.number(),
  }).index("by_company_project", ["companyId", "projectId"])
    .index("by_company_requirement", ["companyId", "requirementId"]),

  scores: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    requirementId: v.string(),
    score: v.union(v.literal(0), v.literal(0.5), v.literal(1)),
    comment: v.optional(v.string()),
    // Vendor evidence: https:// links only (see convex/evidenceLinks.ts).
    evidenceLinks: v.optional(v.array(v.object({ url: v.string(), label: v.optional(v.string()) }))),
    enteredBy: v.string(),
    enteredAt: v.number(),
    amendedByUserId: v.optional(v.string()),
    amendedByDisplayName: v.optional(v.string()),
    amendedAt: v.optional(v.number()),
    amendmentReason: v.optional(v.string()),
  }).index("by_project_vendor", ["projectId", "vendorUserId"])
    .index("by_project_requirement", ["projectId", "requirementId"])
    .index("by_project_vendor_id_requirement", ["projectId", "vendorId", "requirementId"]),

  scorerScores: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    scorerScopeKey: v.string(),
    scorerScopeLabel: v.string(),
    scorerScopeType: v.union(v.literal("individual"), v.literal("department")),
    requirementId: v.string(),
    score: v.union(v.literal(0), v.literal(0.5), v.literal(1)),
    comment: v.optional(v.string()),
    enteredByUserId: v.string(),
    enteredByDisplayName: v.string(),
    scorerDepartmentId: v.optional(v.id("workspaceDepartments")),
    scorerDepartmentName: v.optional(v.string()),
    enteredAt: v.number(),
    updatedAt: v.number(),
  }).index("by_project_vendor", ["projectId", "vendorUserId"])
    .index("by_project_vendor_scope", ["projectId", "vendorUserId", "scorerScopeKey"])
    .index("by_project_vendor_scope_requirement", ["projectId", "vendorUserId", "scorerScopeKey", "requirementId"])
    .index("by_project_scope_requirement", ["projectId", "scorerScopeKey", "requirementId"])
    .index("by_project_vendor_id_scope_requirement", ["projectId", "vendorId", "scorerScopeKey", "requirementId"]),

  scorerCompletions: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    scorerScopeKey: v.string(),
    scorerScopeLabel: v.string(),
    scorerScopeType: v.union(v.literal("individual"), v.literal("department")),
    status: v.union(v.literal("not-started"), v.literal("in-progress"), v.literal("completed")),
    answeredCount: v.number(),
    totalRequirements: v.number(),
    lastScoredAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    updatedByUserId: v.string(),
    updatedByDisplayName: v.string(),
    scorerDepartmentId: v.optional(v.id("workspaceDepartments")),
    scorerDepartmentName: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_project_vendor", ["projectId", "vendorUserId"])
    .index("by_project_scope", ["projectId", "scorerScopeKey"])
    .index("by_project_vendor_scope", ["projectId", "vendorUserId", "scorerScopeKey"])
    .index("by_project_vendor_id_scope", ["projectId", "vendorId", "scorerScopeKey"]),

  scoreAmendments: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    requirementId: v.string(),
    originalScore: v.union(v.literal(0), v.literal(0.5), v.literal(1)),
    newScore: v.union(v.literal(0), v.literal(0.5), v.literal(1)),
    originalComment: v.optional(v.string()),
    newComment: v.optional(v.string()),
    originalEnteredBy: v.optional(v.string()),
    originalEnteredAt: v.optional(v.number()),
    amendedByUserId: v.string(),
    amendedByDisplayName: v.string(),
    reason: v.string(),
    amendedAt: v.number(),
  }).index("by_project_vendor", ["projectId", "vendorUserId"])
    .index("by_project_requirement", ["projectId", "requirementId"])
    .index("by_project_vendor_id_requirement", ["projectId", "vendorId", "requirementId"]),

  projectViews: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    scorerUserId: v.string(),
    vendorUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    viewText: v.string(),
    scorerDepartmentId: v.optional(v.id("workspaceDepartments")),
    scorerDepartmentName: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  }).index("by_project_vendor", ["projectId", "vendorUserId"])
    .index("by_project_scorer", ["projectId", "scorerUserId"])
    .index("by_project_vendor_id", ["projectId", "vendorId"]),

  projectDeadlines: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    targetType: v.union(v.literal("vendor"), v.literal("scorer")),
    targetUserId: v.string(),
    vendorId: v.optional(v.id("vendorOrganizations")),
    dueAt: v.number(),
    status: v.union(v.literal("not-started"), v.literal("in-progress"), v.literal("submitted")),
    submittedAt: v.optional(v.number()),
    lastReminderAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_project_target", ["projectId", "targetType", "targetUserId"])
    .index("by_project_user", ["projectId", "targetUserId"])
    .index("by_project_vendor_id", ["projectId", "vendorId"]),

  // Conflict-of-interest declarations: one per scorer per project, made before scoring.
  // A scorer can't score a vendor they declared a conflict with, and any scores they had for
  // that vendor stop counting.
  conflictDeclarations: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    scorerUserId: v.string(),
    scorerDisplayName: v.string(),
    conflictVendorIds: v.array(v.id("vendorOrganizations")),
    notes: v.optional(v.string()),
    declaredAt: v.number(),
    updatedAt: v.number(),
  }).index("by_project_scorer", ["projectId", "scorerUserId"]),

  // Clarification log: vendors ask about a requirement; Consultants or company admins answer.
  // Answers go to every vendor on the project (without saying who asked) unless answered privately.
  clarifications: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    requirementId: v.string(),
    vendorId: v.id("vendorOrganizations"),
    askedByUserId: v.string(),
    askedByDisplayName: v.string(),
    question: v.string(),
    askedAt: v.number(),
    answer: v.optional(v.string()),
    visibility: v.optional(v.union(v.literal("all-vendors"), v.literal("asker-only"))),
    answeredByUserId: v.optional(v.string()),
    answeredByDisplayName: v.optional(v.string()),
    answeredAt: v.optional(v.number()),
  }).index("by_project", ["projectId"]),

  // Commercial comparison: each vendor's quoted costs, entered by Consultants or company admins.
  // Shown beside the fit score, never added into it.
  vendorCosts: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    oneOffCost: v.number(),
    annualCost: v.number(),
    notes: v.optional(v.string()),
    updatedByUserId: v.string(),
    updatedByDisplayName: v.string(),
    updatedAt: v.number(),
  }).index("by_project_vendor", ["projectId", "vendorId"]),

  // Agreed verdicts for "Split" requirements (scorers disagree, average 0.34-0.66).
  // One per vendor organisation per requirement; it replaces the scorers' result in totals.
  agreedVerdicts: defineTable({
    companyId: v.id("companies"),
    projectId: v.id("projects"),
    vendorId: v.id("vendorOrganizations"),
    requirementId: v.string(),
    verdict: v.union(v.literal(0), v.literal(0.5), v.literal(1)),
    reason: v.string(),
    decidedByUserId: v.string(),
    decidedByDisplayName: v.string(),
    decidedAt: v.number(),
  }).index("by_project_vendor_requirement", ["projectId", "vendorId", "requirementId"]),

  activityLogs: defineTable({
    actorUserId: v.string(),
    actorEmail: v.optional(v.string()),
    action: v.string(),
    details: v.string(),
    workspaceName: v.optional(v.string()),
    companyId: v.optional(v.id("companies")),
    projectId: v.optional(v.id("projects")),
    createdAt: v.number(),
  }).index("by_company", ["companyId"])
    .index("by_actor", ["actorUserId"]),
});
