// One place that answers "who is this person, in relation to this project?".
//
// It gathers the facts once (vendor contact? Consultant? company admin?
// project member?) and derives two answers from them:
//   - canManage: Consultants and company admins (company-level or project-level).
//   - canView:   anyone who can manage, plus assigned scorers and the project's
//                assigned vendor contacts.
// Callers decide what to return from these facts, but they must not re-query
// access themselves. Read-only: safe to call from queries.
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { verifiedIdentityEmail } from "./identityEmail";
import { findVendorMembershipForIdentity, resolveProjectVendorContact } from "./projectVendors";

export type AccessIdentity = {
  subject?: string;
  tokenIdentifier?: string;
  email?: string;
  emailVerified?: boolean;
};

export type VendorContact = NonNullable<Awaited<ReturnType<typeof resolveProjectVendorContact>>>;

export type ProjectAccess = {
  project: Doc<"projects">;
  /** The caller's own user IDs (subject and tokenIdentifier). */
  userIds: string[];
  /** True when the caller holds a vendor membership in this company. Vendors never get admin or scorer powers. */
  isVendorIdentity: boolean;
  /** The caller's vendor contact link for THIS project, when they are an assigned vendor contact. */
  vendor: VendorContact | null;
  consultant: Doc<"consultants"> | null;
  /** The caller's active company-admin membership in the project's company. */
  companyAdmin: Doc<"companyMembers"> | null;
  /** The caller's active, non-vendor membership of this project. */
  projectMember: Doc<"projectMembers"> | null;
  canManage: boolean;
  canView: boolean;
};

export function identityUserIds(identity: AccessIdentity): string[] {
  return Array.from(new Set([identity.subject, identity.tokenIdentifier].filter((value): value is string => Boolean(value))));
}

export async function findActiveConsultant(
  ctx: Pick<QueryCtx, "db">,
  identity: AccessIdentity,
): Promise<Doc<"consultants"> | null> {
  for (const userId of identityUserIds(identity)) {
    const rows = ctx.db.query("consultants").withIndex("by_user", (q) => q.eq("userId", userId));
    for await (const row of rows) {
      if (row.isActive) return row;
    }
  }
  // A verified sign-in email may also match a Consultant record (existing behaviour).
  const email = verifiedIdentityEmail(identity);
  if (email) {
    for await (const row of ctx.db.query("consultants")) {
      if (row.isActive && row.email?.trim().toLowerCase() === email) return row;
    }
  }
  return null;
}

async function findActiveCompanyAdmin(
  ctx: Pick<QueryCtx, "db">,
  companyId: Id<"companies">,
  identity: AccessIdentity,
): Promise<Doc<"companyMembers"> | null> {
  for (const userId of identityUserIds(identity)) {
    const rows = ctx.db.query("companyMembers")
      .withIndex("by_company_user", (q) => q.eq("companyId", companyId).eq("userId", userId));
    for await (const row of rows) {
      if (row.isActive && row.role === "company-admin") return row;
    }
  }
  const email = verifiedIdentityEmail(identity);
  if (email) {
    const rows = ctx.db.query("companyMembers").withIndex("by_email", (q) => q.eq("email", email));
    for await (const row of rows) {
      if (row.isActive && row.role === "company-admin" && row.companyId === companyId) return row;
    }
  }
  return null;
}

async function findActiveProjectMember(
  ctx: Pick<QueryCtx, "db">,
  project: Doc<"projects">,
  identity: AccessIdentity,
): Promise<Doc<"projectMembers"> | null> {
  for (const userId of identityUserIds(identity)) {
    const rows = ctx.db.query("projectMembers")
      .withIndex("by_project_user", (q) => q.eq("projectId", project._id).eq("userId", userId));
    for await (const row of rows) {
      if (row.isActive && row.companyId === project.companyId && row.role !== "vendor") return row;
    }
  }
  return null;
}

/** Loads the access facts for the caller on a project. Throws "Project not found". */
export async function loadProjectAccess(
  ctx: Pick<QueryCtx, "db">,
  projectId: Id<"projects">,
  identity: AccessIdentity,
): Promise<ProjectAccess> {
  const project = await ctx.db.get(projectId);
  if (!project) {
    throw new Error("Project not found");
  }
  const userIds = identityUserIds(identity);

  // Vendors are checked first and never fall through to admin or scorer powers,
  // even if an old admin or scorer row still exists for them.
  if (await findVendorMembershipForIdentity(ctx, project.companyId, identity)) {
    const vendor = await resolveProjectVendorContact(ctx, project, identity);
    return {
      project, userIds, isVendorIdentity: true, vendor,
      consultant: null, companyAdmin: null, projectMember: null,
      canManage: false, canView: Boolean(vendor),
    };
  }

  const consultant = await findActiveConsultant(ctx, identity);
  const companyAdmin = await findActiveCompanyAdmin(ctx, project.companyId, identity);
  const projectMember = await findActiveProjectMember(ctx, project, identity);
  const canManage = Boolean(consultant || companyAdmin || projectMember?.role === "company-admin");
  const canView = canManage || projectMember?.role === "company-scorer";

  return {
    project, userIds, isVendorIdentity: false, vendor: null,
    consultant, companyAdmin, projectMember, canManage, canView,
  };
}

/** Company-level management: Consultants and the company's own admins; never vendors. */
export async function loadCompanyManager(
  ctx: Pick<QueryCtx, "db">,
  companyId: Id<"companies">,
  identity: AccessIdentity,
) {
  if (await findVendorMembershipForIdentity(ctx, companyId, identity)) {
    return { isVendorIdentity: true, consultant: null, companyAdmin: null, canManage: false };
  }
  const consultant = await findActiveConsultant(ctx, identity);
  const companyAdmin = await findActiveCompanyAdmin(ctx, companyId, identity);
  return { isVendorIdentity: false, consultant, companyAdmin, canManage: Boolean(consultant || companyAdmin) };
}
