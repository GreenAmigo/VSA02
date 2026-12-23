"use client";

import { EmptyState } from "./empty-state";
import { mustWarning } from "../lib/mustWarning";
import { describeScorerValue } from "../../convex/scoringScale";
import { EvidenceLinkEditor, EvidenceLinkList } from "./evidence-links";
import type { EvidenceLink } from "../../convex/evidenceLinks";
import { ProjectClarificationsPanel, PublishedClarifications, VendorClarificationThread, type VendorClarification } from "./clarifications";
import { friendlyErrorMessage } from "../lib/errorMessage";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuth } from "@workos-inc/authkit-nextjs/components";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { parseRequirementFileWithIssues, toRequirementImportRows, type RequirementImportRow } from "../lib/projectRequirements";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";
import { InvitationShareButtons, invitationSenderName } from "./invitation-share-buttons";
import { ConsultantWorkspaceTodoPill, TodoCountBadge, WorkspaceSetupPanel, WorkspaceTodoPanel } from "./workspace-todo";
import { moveForKey, nextUnscoredIndex, scoreForKey, scoreWord } from "../lib/scorerKeyboard";
import { reviewVendorAnswers } from "../lib/vendorSubmitReview";
import {
  CollapsibleSection,
  StatusPill,
  toDateInputValue,
  fromDateInputValue,
  requirementTypeLabel,
  requirementTypePillClassName,
  requirementCardClassName,
  workspacePersonRoleLabel,
  priorityLabel,
  priorityPillClassName,
  parsePriorityValue,
  looksLikeIdentityValue,
  safeDisplayName,
  formatScoreValue,
  getVendorLifecycleLabel,
  getVendorScoreCtaLabel,
} from "./workspace-ui";
import {
  ProjectEditPanel,
  ScoringSettingsPanel,
  SelectionStagePanel,
  ProjectConflictDeclarationsPanel,
  VendorAnswerNotice,
  ScorerViewNotice,
  ScoringHistoryNotice,
  VendorDeadlineNotice,
  VendorAmendmentNotice,
  VendorResponsesPanel,
  ScorerScoringPanel,
  AgreedVerdictPanel,
  type ProjectDetailProject,
} from "./project-panels";
import { PersonNameEditor, PersonEmailEditor } from "./person-editors";
import {
  LongValue,
  StatCard,
  WorkspaceBreadcrumbs,
  WorkspaceShell,
  type WorkspaceShellWorkspace,
  type WorkspaceRole,
  type CompanyId,
  type WorkspaceBreadcrumb,
} from "./workspace-shell";
import { useConfirmDialog } from "./confirm-dialog";
import { SignedInPanel } from "./signed-in-panel";
import { WorkspaceBrandingPanel } from "./workspace-branding-panel";

// Kept for existing imports from this file.
export { AgreedVerdictPanel } from "./project-panels";
export { WorkspaceShell } from "./workspace-shell";
export { CollapsibleSection, StatusPill, requirementTypeLabel, requirementTypePillClassName, workspacePersonRoleLabel, priorityLabel, priorityPillClassName, getVendorLifecycleLabel } from "./workspace-ui";

export function ConsultantWorkspaceDirectoryPage() {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [workspaceFilter, setWorkspaceFilter] = useState<"active" | "archived">("active");
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [workingWorkspaceId, setWorkingWorkspaceId] = useState<string | null>(null);
  const [workspaceNotice, setWorkspaceNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [openActionsWorkspaceId, setOpenActionsWorkspaceId] = useState<CompanyId | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<{ id: CompanyId; name: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: CompanyId; name: string } | null>(null);
  const [deleteConfirmationName, setDeleteConfirmationName] = useState("");

  const createCompany = useMutation(api.admin.createCompany);
  const archiveCompany = useMutation(api.admin.archiveCompany);
  const restoreCompany = useMutation(api.admin.restoreCompany);
  const deleteCompany = useMutation(api.admin.deleteCompany);

  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;

  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean; companyIds?: string[] }
    | undefined;

  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as
    | Array<{ _id: CompanyId; name: string; isTestData?: boolean; isActive?: boolean }>
    | undefined;

  const router = useRouter();
  const singleCompany = !access?.isConsultant && companies && companies.length === 1 ? companies[0] : null;

  useEffect(() => {
    if (singleCompany) {
      router.replace(`/workspaces/${singleCompany._id}`);
    }
  }, [router, singleCompany]);

  const consultantWorkspaces = useQuery(
    api.admin.listWorkspacesForConsultant,
    isProtectedLoading || !access?.isConsultant ? "skip" : {},
  ) as Array<{ _id: CompanyId; name: string; isTestData?: boolean; isActive?: boolean }> | undefined;

  if (isProtectedLoading || access === undefined || companies === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  if (singleCompany) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Opening your workspace…</div>;
  }

  const canViewAnything = Boolean(access.isConsultant || access.role || companies.length);
  if (!canViewAnything) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-6 text-slate-700">
        <div className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Access required</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">No workspace access</h1>
          <p className="mt-3 text-slate-600">Signed in as {access.email ?? user?.email ?? "unknown user"}</p>
          <p className="mt-2 text-sm text-slate-600">Server role: {access.role ?? "none"}</p>
          <p className="mt-4 text-sm text-slate-600">No membership was found for this account, so there are no workspaces to show.</p>
        </div>
      </div>
    );
  }

  const totalCompanies = access.isConsultant ? (consultantWorkspaces?.length ?? 0) : companies.length;
  const displayRole = access.isConsultant ? "VS Consultant" : access.role ?? "User";
  const allConsultantWorkspaces = consultantWorkspaces ?? [];
  const activeConsultantWorkspaces = allConsultantWorkspaces.filter((workspace) => workspace.isActive !== false);
  const archivedConsultantWorkspaces = allConsultantWorkspaces.filter((workspace) => workspace.isActive === false);
  const visibleWorkspaces = access.isConsultant
    ? (workspaceFilter === "archived" ? archivedConsultantWorkspaces : activeConsultantWorkspaces)
    : companies;

  const handleCreateWorkspace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newWorkspaceName.trim()) {
      return;
    }

    setWorkspaceNotice(null);
    setWorkingWorkspaceId("create");
    try {
      await createCompany({ name: newWorkspaceName.trim() });
      setNewWorkspaceName("");
      setShowCreateForm(false);
      setWorkspaceFilter("active");
      setWorkspaceNotice({ kind: "success", message: "Workspace created successfully." });
    } catch (error) {
      const message = friendlyErrorMessage(error, "Failed to create workspace");
      setWorkspaceNotice({ kind: "error", message });
    } finally {
      setWorkingWorkspaceId(null);
    }
  };

  const handleArchiveWorkspace = async (companyId: CompanyId) => {
    setWorkspaceNotice(null);
    setWorkingWorkspaceId(companyId);
    try {
      await archiveCompany({ companyId });
      setArchiveTarget(null);
      setOpenActionsWorkspaceId(null);
      setWorkspaceNotice({ kind: "success", message: "Workspace archived." });
    } catch (error) {
      const message = friendlyErrorMessage(error, "Failed to archive workspace");
      setWorkspaceNotice({ kind: "error", message });
    } finally {
      setWorkingWorkspaceId(null);
    }
  };

  const handleRestoreWorkspace = async (companyId: CompanyId) => {
    setWorkspaceNotice(null);
    setWorkingWorkspaceId(companyId);
    try {
      await restoreCompany({ companyId });
      setOpenActionsWorkspaceId(null);
      setWorkspaceNotice({ kind: "success", message: "Workspace restored." });
    } catch (error) {
      const message = friendlyErrorMessage(error, "Failed to restore workspace");
      setWorkspaceNotice({ kind: "error", message });
    } finally {
      setWorkingWorkspaceId(null);
    }
  };

  const handleDeleteWorkspace = async (companyId: CompanyId, typedName: string) => {
    if (!typedName.trim()) {
      return;
    }

    setWorkspaceNotice(null);
    setWorkingWorkspaceId(companyId);
    try {
      await deleteCompany({
        companyId,
        confirmationName: typedName.trim(),
      });
      setDeleteTarget(null);
      setDeleteConfirmationName("");
      setOpenActionsWorkspaceId(null);
      setWorkspaceNotice({ kind: "success", message: "Workspace deleted permanently." });
    } catch (error) {
      const message = friendlyErrorMessage(error, "Failed to delete workspace");
      setWorkspaceNotice({ kind: "error", message });
    } finally {
      setWorkingWorkspaceId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {menuOpen ? (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-50 lg:hidden"
        />
      ) : null}

      <aside className={`fixed inset-y-0 left-0 z-50 w-80 shrink-0 overflow-y-auto border-r border-slate-200 bg-white/95 p-5 transition-transform duration-200 lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Authorized</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-slate-900">Workspace directory</h2>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[13px] text-slate-600 lg:hidden"
            >
              Close
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-600">Workspace actions</p>
          <div className="mt-3 space-y-2 text-sm text-slate-600">
            <Link href="/workspaces" className="block rounded-xl border border-sky-600 bg-sky-50 px-3 py-2 text-sky-800 hover:border-sky-500">
              All workspaces
            </Link>
            {access.isConsultant ? (
              <Link href="/workspaces/activity" className="block rounded-xl border border-slate-300 bg-white px-3 py-2 hover:border-slate-400">
                Activity log
              </Link>
            ) : null}
            {access.isConsultant ? (
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((value) => !value);
                  setWorkspaceNotice(null);
                }}
                className="w-full rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800"
              >
                {showCreateForm ? "Hide create form" : "New workspace"}
              </button>
            ) : null}
          </div>
        </div>

        <SignedInPanel access={access} fallbackEmail={user?.email} roleLabel={displayRole} className="mt-6" />
      </aside>

      <main className="min-h-screen lg:ml-80">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-6 py-5 backdrop-blur">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400"
              >
                Menu
              </button>
            </div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">{displayRole}</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">{access.isConsultant ? "Consultant home" : "Workspace directory"}</h1>
          </div>
          <div className="flex w-full justify-start xl:w-auto xl:justify-end xl:ml-auto">
            <div className="flex flex-wrap items-center gap-2"><ThemeToggle /><SignOutButton /></div>
          </div>
        </div>
      </header>

      <div className="space-y-6 p-6">
        {workspaceNotice ? (
          <section className={`rounded-2xl border p-4 text-sm ${workspaceNotice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {workspaceNotice.message}
          </section>
        ) : null}

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total companies" value={String(totalCompanies)} helper="Visible workspaces from Convex" />
          <StatCard label="Role" value={displayRole} helper="Current access from server" />
          <StatCard label="Signed in" value={access.email ?? user?.email ?? "Unknown"} helper="WorkOS session" />
          <StatCard label="Company IDs" value={String(access.companyIds?.length ?? companies.length)} helper="Server-authorized memberships" />
        </section>

        {access.isConsultant && showCreateForm ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Create workspace</h2>
            <p className="mt-2 text-sm text-slate-600">Create a company workspace using the real server mutation.</p>
            <form onSubmit={handleCreateWorkspace} className="mt-4 flex flex-col gap-3 md:flex-row">
              <input
                value={newWorkspaceName}
                onChange={(event) => setNewWorkspaceName(event.target.value)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                placeholder="Company name"
              />
              <button
                type="submit"
                disabled={workingWorkspaceId === "create" || !newWorkspaceName.trim()}
                className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
              >
                Create
              </button>
            </form>
          </section>
        ) : null}

        {access.isConsultant ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setWorkspaceFilter("active")}
                className={`rounded-xl border px-3 py-2 text-sm ${workspaceFilter === "active" ? "border-sky-600 bg-sky-50 text-sky-800" : "border-slate-300 bg-white text-slate-600"}`}
              >
                Active ({activeConsultantWorkspaces.length})
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceFilter("archived")}
                className={`rounded-xl border px-3 py-2 text-sm ${workspaceFilter === "archived" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-300 bg-white text-slate-600"}`}
              >
                Archived ({archivedConsultantWorkspaces.length})
              </button>
            </div>
          </section>
        ) : null}

        <section className="grid gap-5 xl:grid-cols-2">
          {visibleWorkspaces.map((company) => (
            <div key={company._id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <Link href={`/workspaces/${company._id}`} className="block">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-sky-700">Company workspace</p>
                    <h2 className="mt-2 text-xl font-semibold text-slate-900">{company.name}</h2>
                  </div>
                  <div className="flex gap-2">
                    {access.isConsultant && company.isActive !== false ? <ConsultantWorkspaceTodoPill companyId={company._id} /> : null}
                    {company.isActive === false ? <StatusPill label="ARCHIVED" className="border-amber-300 bg-amber-50 text-amber-800" /> : null}
                    {company.isTestData ? <StatusPill label="TEST" className="border-rose-300 bg-rose-50 text-rose-800" /> : null}
                  </div>
                </div>
              </Link>

              {access.isConsultant ? (
                <div className="relative mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOpenActionsWorkspaceId((current: CompanyId | null) => (current === company._id ? null : company._id))}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400"
                  >
                    Actions
                  </button>

                  {openActionsWorkspaceId === company._id ? (
                    <div className="absolute right-0 top-11 z-20 w-52 rounded-xl border border-slate-300 bg-white p-2 shadow-xl shadow-slate-900/10">
                      {company.isActive === false ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRestoreWorkspace(company._id)}
                            disabled={workingWorkspaceId === company._id}
                            className="w-full rounded-lg px-3 py-2 text-left text-sm text-sky-800 hover:bg-slate-100 disabled:opacity-60"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget({ id: company._id, name: company.name });
                              setDeleteConfirmationName("");
                            }}
                            disabled={workingWorkspaceId === company._id}
                            className="w-full rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-slate-100 disabled:opacity-60"
                          >
                            Delete permanently
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setArchiveTarget({ id: company._id, name: company.name })}
                          disabled={workingWorkspaceId === company._id}
                          className="w-full rounded-lg px-3 py-2 text-left text-sm text-amber-800 hover:bg-slate-100 disabled:opacity-60"
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-600">Read-only workspace view for company users.</p>
              )}
            </div>
          ))}

          {visibleWorkspaces.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">
              {access.isConsultant && workspaceFilter === "archived"
                ? "No archived workspaces."
                : "No workspaces to show."}
            </div>
          ) : null}
        </section>

        {archiveTarget ? (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-900">
            <h2 className="text-lg font-semibold">Archive workspace</h2>
            <p className="mt-2 text-sm">Archive {archiveTarget.name}? This hides it from company users until restored.</p>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => handleArchiveWorkspace(archiveTarget.id)}
                disabled={workingWorkspaceId === archiveTarget.id}
                className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                Confirm archive
              </button>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="rounded-xl border border-amber-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}

        {deleteTarget ? (
          <section className="rounded-2xl border border-rose-300 bg-rose-50 p-5 text-rose-800">
            <h2 className="text-lg font-semibold">Delete workspace permanently</h2>
            <p className="mt-2 text-sm">Type the exact workspace name to enable delete: {deleteTarget.name}</p>
            <input
              value={deleteConfirmationName}
              onChange={(event) => setDeleteConfirmationName(event.target.value)}
              className="mt-4 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-rose-500"
              placeholder="Type workspace name exactly"
            />
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => handleDeleteWorkspace(deleteTarget.id, deleteConfirmationName)}
                disabled={workingWorkspaceId === deleteTarget.id || deleteConfirmationName.trim() !== deleteTarget.name.trim()}
                className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                Delete permanently
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteConfirmationName("");
                }}
                className="rounded-xl border border-rose-300 px-4 py-2 text-sm"
              >
                Cancel
              </button>
            </div>
          </section>
        ) : null}
      </div>
      </main>
    </div>
  );
}

export function ConsultantActivityLogPage() {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean }
    | undefined;
  const logs = useQuery(api.admin.listActivityLogs, isProtectedLoading || !access?.isConsultant ? "skip" : {}) as
    | Array<{
        _id: string;
        action: string;
        details: string;
        summary?: string;
        detailLines?: string[];
        changedFields?: Array<{ label: string; before: string; after: string }>;
        workspaceLabel?: string | null;
        actorLabel?: string | null;
        projectName?: string | null;
        workspaceName?: string | null;
        companyId?: string | null;
        actorUserId?: string | null;
        actorEmail?: string | null;
        createdAt: number;
      }>
    | undefined;

  if (isProtectedLoading || access === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  if (!access.isConsultant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-6 text-slate-700">
        <div className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Access required</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">No access to activity log</h1>
          <p className="mt-3 text-slate-600">Signed in as {access.email ?? user?.email ?? "unknown user"}</p>
          <p className="mt-2 text-sm text-slate-600">Role: {access.role ?? "none"}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-6 py-5 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Consultant view</p>
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">Activity log</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/workspaces" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-slate-400">
              Back to consultant home
            </Link>
            <div className="flex flex-wrap items-center gap-2"><ThemeToggle /><SignOutButton /></div>
          </div>
        </div>
      </header>

      <div className="space-y-6 p-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Recent actions</h2>
            <StatusPill label="Server filtered" className="border-sky-300 bg-sky-50 text-sky-800" />
          </div>

          {logs && logs.length > 0 ? (
            <div className="space-y-3">
              {logs.map((log) => (
                <div key={log._id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  {(() => {
                    const actorName = safeDisplayName(log.actorLabel);
                    const rawDetails = log.detailLines && log.detailLines.length > 0 ? log.detailLines : [log.details];
                    const dedupedDetails = Array.from(new Set(rawDetails.map((line) => line.trim()).filter((line) => line.length > 0)));
                    const summaryLine = (log.summary ?? log.details).trim();
                    const extraDetails = dedupedDetails.filter((line) => line !== summaryLine);

                    return (
                      <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StatusPill label={log.action.replace("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase())} className="border-sky-300 bg-sky-50 text-sky-800" />
                      <span className="text-sm font-medium text-slate-900">{log.workspaceLabel ?? log.workspaceName ?? "Deleted workspace"}</span>
                      {log.projectName ? <span className="text-[13px] text-slate-600">Project: {log.projectName}</span> : null}
                      {actorName ? <span className="text-[13px] text-slate-600">By {actorName}</span> : null}
                    </div>
                    <span className="text-[13px] text-slate-600">{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(log.createdAt))}</span>
                  </div>

                  <p className="mt-2 text-sm text-slate-700">{log.summary ?? log.details}</p>

                  {log.changedFields && log.changedFields.length > 0 ? (
                    <details className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <summary className="cursor-pointer text-[13px] uppercase tracking-[0.14em] text-slate-600">Changed fields ({log.changedFields.length})</summary>
                      <div className="mt-2 space-y-2 text-[13px] text-slate-600">
                        {log.changedFields.map((field) => (
                          <div key={`${log._id}-${field.label}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                            <p className="font-medium text-slate-700">{field.label}</p>
                            {/priority/i.test(field.label) ? (
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-slate-600">
                                <span>Before:</span>
                                {parsePriorityValue(field.before) === null ? (
                                  <span>{field.before}</span>
                                ) : (
                                  <StatusPill
                                    label={priorityLabel(parsePriorityValue(field.before) as 9 | 3 | 1 | 0)}
                                    className={priorityPillClassName(parsePriorityValue(field.before) as 9 | 3 | 1 | 0)}
                                  />
                                )}
                                <span>After:</span>
                                {parsePriorityValue(field.after) === null ? (
                                  <span>{field.after}</span>
                                ) : (
                                  <StatusPill
                                    label={priorityLabel(parsePriorityValue(field.after) as 9 | 3 | 1 | 0)}
                                    className={priorityPillClassName(parsePriorityValue(field.after) as 9 | 3 | 1 | 0)}
                                  />
                                )}
                              </div>
                            ) : (
                              <>
                                <p className="text-slate-600">Before: {field.before}</p>
                                <p className="text-slate-600">After: {field.after}</p>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : extraDetails.length > 0 ? (
                    <details className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <summary className="cursor-pointer text-[13px] uppercase tracking-[0.14em] text-slate-600">Details</summary>
                      <div className="mt-2 space-y-1 text-[13px] text-slate-600">
                        {extraDetails.map((line, index) => (
                          <p key={`${log._id}-detail-${index}`}>{line}</p>
                        ))}
                      </div>
                    </details>
                  ) : null}
                      </>
                    );
                  })()}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              No activity yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ConsultantWorkspaceOverviewPage({ companyId }: { companyId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;

  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const projects = useQuery(api.access.listDashboardProjects, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as any }) as
    | Array<{ _id: string; name: string; description?: string | null; vendorDeadline?: number | null; scorerDeadline?: number | null; status: "draft" | "active"; createdAt?: number }>
    | undefined;
  const vendorContact = useQuery(api.access.getWorkspaceVendorContact, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as any });

  if (isProtectedLoading || access === undefined || companies === undefined || projects === undefined || vendorContact === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const matchesCompany = companies.some((company) => company._id === companyId) || access.isConsultant;
  if (!matchesCompany) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 px-6 text-slate-700">
        <div className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Access denied</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">Company access denied</h1>
          <p className="mt-3 text-slate-600">Signed in as {access.email ?? user?.email ?? "unknown user"}</p>
          <p className="mt-2 text-sm text-slate-600">Requested company: {companyId}</p>
        </div>
      </div>
    );
  }

  const workspace: WorkspaceShellWorkspace = {
    id: companyId,
    slug: companyId,
    name: companies.find((company) => company._id === companyId)?.name ?? companies[0]?.name ?? "Workspace",
    isTestData: false,
    projects: projects.map((project) => ({
      id: project._id,
      name: project.name,
      vendorCount: 0,
      scorerCount: 0,
      status: project.status,
    })),
    people: [],
    vendors: [],
    requirements: [],
    scores: [],
  };
  const isVendorView = vendorContact !== null;
  const canManageWorkspace = !isVendorView && Boolean(access.isConsultant || access.role === "company-admin");
  const visibleProjects = projects.slice().sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const upcomingDeadlines = visibleProjects
    .map((project) => ({
      ...project,
      nextDeadline: project.vendorDeadline && project.scorerDeadline
        ? Math.min(project.vendorDeadline, project.scorerDeadline)
        : project.vendorDeadline ?? project.scorerDeadline ?? null,
    }))
    .sort((a, b) => (a.nextDeadline ?? Number.MAX_SAFE_INTEGER) - (b.nextDeadline ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 3);

  return (
    <WorkspaceShell
      access={access}
      workspace={workspace}
      activeTab="overview"
      breadcrumbs={isVendorView
        ? [{ label: workspace.name }]
        : [
            { label: "All workspaces", href: "/workspaces" },
            { label: workspace.name },
          ]}
      role={isVendorView ? "vendor" : access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : access.role === "company-scorer" ? "company-scorer" : "company-admin"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      serverRole={isVendorView ? "vendor" : access.isConsultant ? "vs-consultant" : access.role ?? "none"}
      serverLookupId={access.subject ?? access.tokenIdentifier ?? "unknown"}
      showConsultantLinks={!isVendorView && Boolean(access.isConsultant)}
    >
      {!isVendorView ? <WorkspaceSetupPanel companyId={workspace.id} /> : null}
      <WorkspaceTodoPanel companyId={workspace.id} />
      {isVendorView ? (
        <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Vendor home</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-900">{vendorContact?.vendorName ?? "Vendor organisation not linked"}</h2>
              {!vendorContact?.vendorName ? <p role="alert" className="mt-2 text-sm text-rose-700">Ask a workspace administrator to link your vendor contact to an organisation.</p> : null}
              <p className="mt-2 text-sm text-slate-600">Working with {workspace.name}</p>
            </div>

            <div className="space-y-3">
              {visibleProjects.length === 0 ? (
                <EmptyState title="No projects yet">
                  <p>When {workspace.name} asks you to answer a project's requirements, it will appear here.</p>
                </EmptyState>
              ) : (
                visibleProjects.map((project) => (
                  <div key={project._id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div>
                        <p className="text-base font-medium text-slate-900">{project.name}</p>
                        <p className="mt-1 text-sm text-slate-600">{project.description || "No description added yet."}</p>
                      </div>
                      {project.vendorDeadline ? (
                        <StatusPill label={`Vendor due ${new Date(project.vendorDeadline).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" />
                      ) : null}
                    </div>
                    <div className="mt-3 flex gap-3">
                      <Link href={`/workspaces/${workspace.slug}/projects/${project._id}`} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                        Open project
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">What needs action</h2>
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              {upcomingDeadlines.length === 0 ? (
                <EmptyState title="Nothing due yet">
                  <p>Deadlines appear here once they're set on a project.</p>
                </EmptyState>
              ) : (
                upcomingDeadlines.map((project) => (
                  <div key={project._id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-medium text-slate-900">{project.name}</p>
                      <StatusPill label={project.status === "active" ? "Open" : "Draft"} />
                    </div>
                    {project.nextDeadline ? (
                      <p className="mt-2 text-[13px] text-slate-600">Next deadline: {new Date(project.nextDeadline).toLocaleDateString()}</p>
                    ) : null}
                    <Link href={`/workspaces/${workspace.slug}/projects/${project._id}/answer-requirements`} className="mt-3 inline-block text-sm text-sky-700 hover:text-sky-900">
                      Score requirements
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Company" value={workspace.name} helper="Visible via Convex access" />
            <StatCard label="Role" value={access.isConsultant ? "VS Consultant" : access.role ?? "User"} helper="Server role" />
            <StatCard label="Email" value={access.email ?? user?.email ?? "Unknown"} helper="Signed-in user" />
            <StatCard label="Company ID" value={workspace.id} helper="Authorized workspace" />
          </section>

          <section className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-900">My projects</h2>
                {canManageWorkspace ? (
                  <Link href={`/workspaces/${workspace.slug}/projects`} className="text-sm text-sky-700 hover:text-sky-900">
                    View all projects
                  </Link>
                ) : null}
              </div>

              <div className="space-y-3">
                {visibleProjects.length === 0 ? (
                  <EmptyState title="No projects yet">
                    <p>
                      {canManageWorkspace
                        ? "Create one on the Projects page. The Getting started list above shows each step."
                        : "When an admin adds you to a project as a scorer, it will appear here."}
                    </p>
                  </EmptyState>
                ) : (
                  visibleProjects.map((project) => {
                    const nextDeadline = project.vendorDeadline && project.scorerDeadline
                      ? Math.min(project.vendorDeadline, project.scorerDeadline)
                      : project.vendorDeadline ?? project.scorerDeadline ?? null;

                    return (
                      <Link
                        key={project._id}
                        href={`/workspaces/${workspace.slug}/projects/${project._id}`}
                        className="block rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-400 hover:bg-slate-100"
                      >
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                          <div>
                            <p className="text-base font-medium text-slate-900">{project.name}</p>
                            <p className="mt-1 text-sm text-slate-600">{project.description || "No description added yet."}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[13px]">
                            <StatusPill label={project.status === "active" ? "Active" : "Draft"} />
                            {nextDeadline ? (
                              <StatusPill label={`Due ${new Date(nextDeadline).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" />
                            ) : null}
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-slate-900">What needs action</h2>
              <div className="mt-4 space-y-3 text-sm text-slate-600">
                {upcomingDeadlines.length === 0 ? (
                  <EmptyState title="Nothing due yet">
                    <p>Deadlines appear here once they're set on a project.</p>
                  </EmptyState>
                ) : (
                  upcomingDeadlines.map((project) => (
                    <div key={project._id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium text-slate-900">{project.name}</p>
                        <StatusPill label={project.status === "active" ? "Open" : "Draft"} />
                      </div>
                      {project.nextDeadline ? (
                        <p className="mt-2 text-[13px] text-slate-600">Next deadline: {new Date(project.nextDeadline).toLocaleDateString()}</p>
                      ) : null}
                      <Link href={`/workspaces/${workspace.slug}/projects/${project._id}`} className="mt-3 inline-block text-sm text-sky-700 hover:text-sky-900">
                        Open project
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </>
      )}
      {!isVendorView && access.isConsultant ? (
        <WorkspaceBrandingPanel
          companyId={companyId}
          companyName={workspace.name}
          branding={(access.branding ?? []).find((brand: { companyId: string }) => brand.companyId === companyId)}
        />
      ) : null}
    </WorkspaceShell>
  );
}

/** Every new workspace starts with this department; Getting started asks for a real one. */
export function isStarterDepartment(name: string) {
  return name.trim().toLowerCase() === "general";
}

export function ConsultantWorkspaceDepartmentsPage({ companyId }: { companyId: string }) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const departments = useQuery(api.admin.listWorkspaceDepartments, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ departmentId: string; name: string; isActive?: boolean; memberCount?: number; members: Array<{ userId: string; displayName: string; email?: string | null; role?: string }> }>
    | undefined;

  const createDepartment = useMutation(api.admin.createWorkspaceDepartment);
  const renameDepartment = useMutation(api.admin.renameWorkspaceDepartment);
  const deactivateDepartment = useMutation(api.admin.deactivateWorkspaceDepartment);
  const [departmentName, setDepartmentName] = useState("");
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (isProtectedLoading || access === undefined || companies === undefined || departments === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  const canManagePeople = access.isConsultant || access.role === "company-admin";
  if (!company || !canManagePeople) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  const workspace = {
    id: companyId,
    slug: companyId,
    name: company.name,
    isTestData: false,
    projects: [],
    people: [],
    vendors: [],
    requirements: [],
    scores: [],
  };
  const activeDepartments = departments.filter((department) => department.isActive !== false);

  const handleCreateDepartment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = departmentName.trim();
    if (!trimmedName) {
      setNotice({ kind: "error", message: "Enter a department name before creating it." });
      return;
    }

    setBusy(true);
    try {
      await createDepartment({ companyId: companyId as any, name: trimmedName });
      setDepartmentName("");
      setNotice({ kind: "success", message: `Created the ${trimmedName} department.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to create the department.") });
    } finally {
      setBusy(false);
    }
  };

  const handleRenameDepartment = async (department: { departmentId: string; name: string }) => {
    const nextName = (renameDrafts[department.departmentId] ?? department.name).trim();
    if (!nextName) {
      setNotice({ kind: "error", message: "Department name is required." });
      return;
    }
    if (nextName === department.name) {
      setNotice({ kind: "error", message: "Enter a different name before saving." });
      return;
    }

    setBusy(true);
    try {
      await renameDepartment({ companyId: companyId as any, departmentId: department.departmentId as any, name: nextName });
      setNotice({ kind: "success", message: `Renamed ${department.name} to ${nextName}.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to rename this department.") });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateDepartment = async (department: { departmentId: string; name: string; memberCount?: number; members?: Array<{ displayName: string }> }) => {
    // The server refuses while admins or scorers are still in the department, so explain that first.
    const peopleCount = department.memberCount ?? department.members?.length ?? 0;
    if (peopleCount > 0) {
      const names = (department.members ?? []).map((member) => member.displayName).filter(Boolean);
      const goToPeople = await confirm({
        title: `Move people out of ${department.name} first`,
        body: [
          `${peopleCount === 1 ? "1 person is" : `${peopleCount} people are`} still in this department${names.length > 0 ? `: ${names.join(", ")}` : ""}.`,
          "Move them to another department on the People page, then deactivate it.",
        ],
        confirmLabel: "Go to People",
        cancelLabel: "Close",
      });
      if (goToPeople) {
        window.location.assign(`/workspaces/${companyId}/people`);
      }
      return;
    }

    const confirmed = await confirm({
      title: `Deactivate ${department.name}?`,
      body: ["It will no longer be offered when you invite or move people."],
      confirmLabel: "Deactivate department",
      tone: "danger",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await deactivateDepartment({ companyId: companyId as any, departmentId: department.departmentId as any });
      setNotice({ kind: "success", message: `Deactivated ${department.name}.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to deactivate this department.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell
      access={access}
      workspace={workspace}
      activeTab="departments"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company.name, href: `/workspaces/${companyId}` },
        { label: "Departments" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Departments</h2>
          <StatusPill label={`${activeDepartments.length} active`} className="border-sky-300 bg-sky-50 text-sky-800" />
        </div>

        {notice ? (
          <div className={`mb-4 rounded-2xl border p-4 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {notice.message}
          </div>
        ) : null}

        {canManagePeople ? (
          <form onSubmit={handleCreateDepartment} className="mb-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:flex-row">
            <input
              value={departmentName}
              onChange={(event) => setDepartmentName(event.target.value)}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
              placeholder="Department name"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
            >
              Create department
            </button>
          </form>
        ) : null}

        {canManagePeople && activeDepartments.length > 0 && activeDepartments.every((department) => isStarterDepartment(department.name)) ? (
          <div role="note" className="mb-5 rounded-xl border border-sky-300 bg-sky-50 p-4 text-sm text-sky-900">
            <p className="font-medium">Tip: make General your first real department</p>
            <p className="mt-1">Every workspace starts with a department called General. Rename it below (for example to IT), or create your own above. Scorers are grouped by department when you follow scoring progress.</p>
          </div>
        ) : null}

        {activeDepartments.length === 0 ? (
          <EmptyState title="No departments yet">
            <p>Add one above, for example IT, Finance or HR. Scorers are grouped by department when you follow scoring progress.</p>
          </EmptyState>
        ) : (
          <div className="space-y-4">
            {activeDepartments.map((department) => (
              <div key={department.departmentId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-slate-900">{department.name}</h3>
                  <StatusPill label={`${department.memberCount ?? department.members.length} people`} className="border-slate-300 bg-white text-slate-700" />
                </div>

                <div className="flex flex-col gap-3 md:flex-row md:items-center">
                  <input
                    value={renameDrafts[department.departmentId] ?? department.name}
                    onChange={(event) => setRenameDrafts((current) => ({ ...current, [department.departmentId]: event.target.value }))}
                    aria-label={`New name for ${department.name}`}
                    className={`flex-1 rounded-xl border bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600 ${isStarterDepartment(department.name) ? "border-sky-400" : "border-slate-300"}`}
                  />
                  <button
                    type="button"
                    onClick={() => void handleRenameDepartment(department)}
                    disabled={busy}
                    className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500 disabled:opacity-60"
                  >
                    Save name
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeactivateDepartment(department)}
                    disabled={busy}
                    className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60"
                  >
                    Deactivate
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    {confirmDialog}
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceProjectsPage({ companyId }: { companyId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean; companyIds?: string[] }
    | undefined;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const projects = useQuery(api.access.listProjectsForCompany, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as any }) as
    | Array<{ _id: string; name: string; description?: string | null; vendorDeadline?: number | null; scorerDeadline?: number | null; status: "draft" | "active"; createdAt?: number }>
    | undefined;
  const createProject = useMutation(api.admin.createProject);
  const [draft, setDraft] = useState({ name: "", description: "", vendorDeadline: "", scorerDeadline: "" });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (isProtectedLoading || access === undefined || companies === undefined || projects === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  const canManageProjects = Boolean(access.isConsultant || access.role === "company-admin");
  if (!company || !canManageProjects) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const projectName = draft.name.trim();
    if (!projectName) {
      setNotice("Project name is required.");
      return;
    }

    setBusy(true);
    setNotice(null);

    try {
      await createProject({
        companyId: companyId as any,
        name: projectName,
        description: draft.description.trim() || undefined,
        vendorDeadline: draft.vendorDeadline ? new Date(draft.vendorDeadline).getTime() : undefined,
        scorerDeadline: draft.scorerDeadline ? new Date(draft.scorerDeadline).getTime() : undefined,
      });
      setDraft({ name: "", description: "", vendorDeadline: "", scorerDeadline: "" });
    } catch (error) {
      setNotice(friendlyErrorMessage(error, "Unable to create the project."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: projects.map((project) => ({
          id: project._id,
          name: project.name,
          vendorCount: 0,
          scorerCount: 0,
          status: project.status,
        })),
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="projects"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company.name, href: `/workspaces/${companyId}` },
        { label: "Projects" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : access.role === "company-scorer" ? "company-scorer" : "vendor"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-5">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Workspace projects</p>
          <h2 className="mt-2 text-2xl font-semibold text-slate-900">Project portfolio</h2>
        </div>

        <form onSubmit={handleCreate} className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
          <label className="block text-sm text-slate-600 md:col-span-2">
            <span className="mb-2 block">Project name</span>
            <input
              value={draft.name}
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
              placeholder="HR platform selection"
            />
          </label>

          <label className="block text-sm text-slate-600 md:col-span-2">
            <span className="mb-2 block">Description</span>
            <textarea
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
              placeholder="Describe the sourcing goal and scope"
            />
          </label>

          <label className="block text-sm text-slate-600">
            <span className="mb-2 block">Vendor deadline</span>
            <input
              type="date"
              value={draft.vendorDeadline}
              onChange={(event) => setDraft((current) => ({ ...current, vendorDeadline: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          <label className="block text-sm text-slate-600">
            <span className="mb-2 block">Scorer deadline</span>
            <input
              type="date"
              value={draft.scorerDeadline}
              onChange={(event) => setDraft((current) => ({ ...current, scorerDeadline: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          {notice ? <p className="md:col-span-2 text-sm text-rose-700">{notice}</p> : null}

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Creating…" : "New project"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Existing projects</h2>
          <span className="text-sm text-slate-600">{projects.length} total</span>
        </div>

        {projects.length === 0 ? (
          <EmptyState title="No projects yet">
            <p>Create one above. A project holds one vendor selection: its requirements, vendors, scorers and deadlines.</p>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {projects.map((project) => (
              <Link
                key={project._id}
                href={`/workspaces/${companyId}/projects/${project._id}`}
                className="block rounded-xl border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-400 hover:bg-slate-100"
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-lg font-semibold text-slate-900">{project.name}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {project.description || "No description added yet."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <StatusPill label={project.status === "active" ? "Active" : "Draft"} />
                    {project.vendorDeadline ? <StatusPill label={`Vendor due ${new Date(project.vendorDeadline).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" /> : null}
                    {project.scorerDeadline ? <StatusPill label={`Scorer due ${new Date(project.scorerDeadline).toLocaleDateString()}`} className="border-violet-300 bg-violet-50 text-violet-800" /> : null}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceProjectDetailPage({ companyId, projectId }: { companyId: string; projectId: string }) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const vendorContact = useQuery(api.access.getWorkspaceVendorContact, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as any });
  const canManageWorkspace = vendorContact === null && Boolean(access && (access.isConsultant || access.role === "company-admin"));
  const canManageProjects = canManageWorkspace;
  const isVendorView = vendorContact != null;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const project = useQuery(api.access.getProject, isProtectedLoading || !projectId ? "skip" : { projectId: projectId as any }) as
    | ProjectDetailProject
    | undefined;
  const projectMembers = useQuery(api.admin.listProjectMembers, isProtectedLoading || !projectId || vendorContact === undefined || isVendorView ? "skip" : { projectId: projectId as any }) as
    | Array<{ _id: string; projectId: string; userId: string; role: string; displayName: string; isActive: boolean; createdAt?: number }>
    | undefined;
  const requirements = useQuery(api.access.listProjectRequirements, isProtectedLoading || !projectId ? "skip" : { projectId: projectId as any }) as
    | Array<{ _id: string; requirementId: string; text: string; type?: string; priority?: number; status: "active" | "withdrawn" }>
    | undefined;
  const vendorScoringPanel = useQuery(
    api.scores.listVendorAnswerRequirements,
    isProtectedLoading || !projectId || !isVendorView ? "skip" : { projectId: projectId as any },
  ) as
    | {
      vendorOrganizationName: string;
      projectName: string;
      projectDescription?: string | null;
      deadlineAt?: number | null;
      deadlineLocked: boolean;
      status: "not-started" | "in-progress" | "submitted";
      answeredCount: number;
      totalRequirements: number;
      migrationRequired?: boolean;
      deadlineMigrationRequired?: boolean;
      deadlineConflict?: boolean;
      conflictingRequirementIds?: string[];
    }
    | undefined;
  const workspacePeople = useQuery(api.admin.listWorkspacePeople, isProtectedLoading || !companyId || !canManageWorkspace ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ id: string; userId?: string | null; name: string; email: string; role: string; status: string; source: string; departmentId?: string | null; departmentName?: string | null }>
    | undefined;
  const departments = useQuery(api.admin.listWorkspaceDepartments, isProtectedLoading || !companyId || !canManageWorkspace ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ departmentId: string; name: string; isActive?: boolean; memberCount?: number; members: Array<{ userId: string; displayName: string; email?: string | null; role?: string }> }>
    | undefined;
  const workspaceVendors = useQuery(api.admin.listWorkspaceVendors, isProtectedLoading || !companyId || !canManageWorkspace ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ vendorId: string; name: string; contactEmail?: string | null; status: string; contactCount?: number }>
    | undefined;
  const addProjectScorer = useMutation(api.admin.addProjectScorer);
  const addProjectVendor = useMutation(api.admin.addProjectVendor);
  const removeProjectScorer = useMutation(api.admin.removeProjectScorer);
  const removeProjectVendor = useMutation(api.admin.removeProjectVendor);
  const previewRequirementImport = useMutation(api.requirements.previewRequirementImport);
  const applyRequirementImport = useMutation(api.requirements.applyRequirementImport);
  const [scorerDraft, setScorerDraft] = useState({ selectedUserId: "" });
  const [selectedProgressDepartmentId, setSelectedProgressDepartmentId] = useState("");
  const [vendorDraft, setVendorDraft] = useState({ selectedVendorId: "" });
  const [importFileName, setImportFileName] = useState("");
  const [importRows, setImportRows] = useState<RequirementImportRow[]>([]);
  const [importIssues, setImportIssues] = useState<Array<{ requirementId?: string; reason: string }>>([]);
  const [importSummary, setImportSummary] = useState<{ added: number; updated: number; withdrawn: number; total: number } | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const scoringProgress = useQuery(
    api.scores.getProjectScoringProgress,
    isProtectedLoading || !projectId || !canManageProjects
      ? "skip"
      : { projectId: projectId as any, departmentId: (selectedProgressDepartmentId || undefined) as Id<"workspaceDepartments"> | undefined },
  ) as
    | {
      projectId: string;
      scorerHistoryMigrationRequired?: boolean;
      hasScorerHistoryConflicts?: boolean;
      vendors: Array<{ vendorUserId: string; vendorName: string; vendorContactName: string | null }>;
      groups: Array<{
        departmentId: string | null;
        departmentName: string;
        groupType: "default" | "current" | "historical";
        completedPairs: number;
        totalPairs: number;
        scorers: Array<{ displayName: string; departmentName: string; completedPairs: number; totalPairs: number; historicalDepartmentNames: string[]; selectedDepartmentScoreCount: number }>;
      }>;
    }
    | undefined;
  const requirementComparison = useQuery(
    api.scores.getProjectRequirementComparison,
    isProtectedLoading || !projectId || !canManageProjects
      ? "skip"
      : { projectId: projectId as any },
  ) as
    | {
      projectId: string;
      scoringScale?: "met-not-met" | "three-point";
      migrationRequired?: boolean;
      hasVendorAnswerConflicts?: boolean;
      amendmentMigrationRequired?: boolean;
      scorerHistoryMigrationRequired?: boolean;
      hasScorerHistoryConflicts?: boolean;
      vendors: Array<{ vendorId: string; vendorName: string; vendorUserId: string | null; vendorContactName: string | null }>;
      rows: Array<{
        requirementId: string;
        text: string;
        type: "user-story" | "nfr";
        priority: 9 | 3 | 1 | 0;
        status: "active" | "withdrawn";
        cells: Array<{
          vendorId: string;
          vendorUserId: string | null;
          scorerAverage: number | null;
          scorerOutcome?: number | null;
          isSplit?: boolean;
          agreedVerdict?: { verdict: 0 | 0.5 | 1; reason: string; decidedByDisplayName: string; decidedAt: number } | null;
          scorerScoredCount: number;
          totalScorers: number;
          scorerDetails: Array<{ scorerName: string; scorerDepartmentName: string; score: 0 | 0.5 | 1; comment: string; enteredAt: number }>;
          vendorScore: 0 | 0.5 | 1 | null;
          vendorComment: string;
          vendorEnteredAt: number | null;
          vendorIsAmended: boolean;
          vendorAmendedByDisplayName: string | null;
          vendorAmendedAt: number | null;
          vendorAmendmentReason: string | null;
          amendmentHistory: Array<{
            originalScore: 0 | 0.5 | 1;
            newScore: 0 | 0.5 | 1;
            originalComment: string;
            newComment: string;
            amendedByDisplayName: string;
            amendedAt: number;
            reason: string;
          }>;
        }>;
      }>;
      totalsByVendor: Array<{
        vendorId: string;
        vendorUserId: string | null;
        mustCheck?: { failed: string[]; partly: string[] };
        scorer: { requirements: number; nfr: number; combined: number };
        vendor: { requirements: number; nfr: number; combined: number };
      }>;
      scorerBestVendorUserIds: string[];
      vendorBestVendorUserIds: string[];
    }
    | undefined;
  const [comparisonMode, setComparisonMode] = useState<"scorer" | "vendor">("scorer");
  const [comparisonTypeFilter, setComparisonTypeFilter] = useState<"all" | "user-story" | "nfr">("all");
  const [comparisonPriorityFilter, setComparisonPriorityFilter] = useState<"all" | 9 | 3 | 1 | 0>("all");
  const [comparisonShowWithdrawn, setComparisonShowWithdrawn] = useState(false);
  const [selectedComparisonCell, setSelectedComparisonCell] = useState<{ requirementId: string; vendorId: string } | null>(null);

  if (isProtectedLoading || access === undefined || vendorContact === undefined || companies === undefined || project === undefined || requirements === undefined || (!isVendorView && projectMembers === undefined) || (isVendorView && vendorScoringPanel === undefined)) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  const projectMembersList = projectMembers ?? [];
  // A Company Admin can optionally be assigned as a scorer too; they then get the scoring panel as well.
  const ownUserIds = [access.subject, access.tokenIdentifier].filter(Boolean);
  const isAssignedScorer = projectMembersList.some((member) => member.role === "company-scorer" && member.isActive !== false && ownUserIds.includes(member.userId));
  const isScorerView = access.role === "company-scorer" || isAssignedScorer;
  const workspacePeopleList = canManageWorkspace ? (workspacePeople ?? []) : [];
  const departmentsList = canManageWorkspace ? (departments ?? []).filter((department) => department.isActive !== false) : [];
  const workspaceVendorsList = canManageWorkspace ? (workspaceVendors ?? []) : [];
  const assignableScorers = workspacePeopleList.filter((person) =>
    person.status === "active"
    && person.source === "member"
    && (person.role === "company-scorer" || person.role === "company-admin")
    && Boolean(person.departmentId),
  );
  const assignableVendors = workspaceVendorsList.filter((vendor) => vendor.status === "active");
  const selectedScorer = assignableScorers.find((person) => person.id === scorerDraft.selectedUserId) ?? null;
  const selectedVendor = assignableVendors.find((vendor) => vendor.vendorId === vendorDraft.selectedVendorId) ?? null;
  const mixedHistoryScorerCount = scoringProgress
    ? scoringProgress.groups.reduce(
        (total, group) => total + group.scorers.filter((scorer) => scorer.historicalDepartmentNames.length > 0).length,
        0,
      )
    : 0;

  if (!company || !project) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  const handleRemoveFromProject = async (member: { userId: string; role: string; displayName: string }) => {
    const isVendorMember = member.role === "vendor";
    const confirmed = await confirm({
      title: `Remove ${member.displayName} from this project?`,
      body: isVendorMember
        ? [
          "Their contacts will no longer see this project, and the vendor leaves the dashboard, comparison and report.",
          "Their answers, costs and questions are kept. If you add the vendor back later, everything comes back.",
        ]
        : [
          "They will no longer see this project or score it, and their scores stop counting in the totals.",
          "Their scores are kept. If you add them back later, their scores count again.",
        ],
      confirmLabel: "Remove from project",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      setBusy(true);
      setNotice(null);
      if (isVendorMember) {
        await removeProjectVendor({ companyId: companyId as any, projectId: projectId as any, vendorId: member.userId as any });
      } else {
        await removeProjectScorer({ companyId: companyId as any, projectId: projectId as any, userId: member.userId });
      }
      setNotice({ kind: "success", message: `${member.displayName} removed from the project.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to remove them from the project.") });
    } finally {
      setBusy(false);
    }
  };

  const handleAddScorer = async () => {
    if (!selectedScorer) {
      setNotice({ kind: "error", message: "Select a workspace person before assigning them as a scorer." });
      return;
    }

    // Only an existing scorer row counts: an admin already on the project can still be added as a scorer.
    const isAlreadyAssigned = projectMembersList.some((member) => member.userId === selectedScorer.userId && member.role === "company-scorer");
    if (isAlreadyAssigned) {
      setNotice({ kind: "error", message: `${selectedScorer.name} is already assigned to this project.` });
      return;
    }

    try {
      setBusy(true);
      setNotice(null);
      await addProjectScorer({
        companyId: companyId as any,
        projectId: projectId as any,
        userId: selectedScorer.userId ?? undefined,
        displayName: selectedScorer.name.trim(),
        email: selectedScorer.email.trim(),
      });
      setScorerDraft({ selectedUserId: "" });
      setNotice({ kind: "success", message: "Scorer assigned to the project." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to assign scorer.") });
    } finally {
      setBusy(false);
    }
  };

  const handleAddVendor = async () => {
    if (!selectedVendor) {
      setNotice({ kind: "error", message: "Select a workspace vendor before assigning it to the project." });
      return;
    }

    const isAlreadyAssigned = projectMembersList.some((member) => member.userId === selectedVendor.vendorId || member.displayName === selectedVendor.name);
    if (isAlreadyAssigned) {
      setNotice({ kind: "error", message: `${selectedVendor.name} is already assigned to this project.` });
      return;
    }

    try {
      setBusy(true);
      setNotice(null);
      await addProjectVendor({
        companyId: companyId as any,
        projectId: projectId as any,
        vendorId: selectedVendor.vendorId as any,
      });
      setVendorDraft({ selectedVendorId: "" });
      setNotice({ kind: "success", message: "Vendor added to the project." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to assign vendor.") });
    } finally {
      setBusy(false);
    }
  };

  const handleImportFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setBusy(true);
    setNotice(null);
    setImportSummary(null);
    try {
      const parsed = await parseRequirementFileWithIssues(file);
      const parsedRows = toRequirementImportRows(parsed.rows);
      setImportFileName(file.name);
      setImportRows(parsedRows);
      setImportIssues(parsed.issues);

      if (parsedRows.length === 0) {
        setNotice({ kind: "error", message: "No valid requirement rows were found in the selected file." });
        return;
      }

      const preview = await previewRequirementImport({
        projectId: projectId as any,
        rows: parsedRows,
      });
      setImportSummary(preview.summary ?? null);
      if (parsed.issues.length > 0) {
        setNotice({ kind: "error", message: `${parsed.issues.length} rows were skipped. Review the issues before applying import.` });
      } else {
        setNotice({ kind: "success", message: "File parsed successfully. Review the summary and apply import when ready." });
      }
    } catch (error) {
      setImportRows([]);
      setImportIssues([]);
      setImportSummary(null);
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to parse this file.") });
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  };

  const handleApplyRequirementImport = async () => {
    if (importRows.length === 0) {
      setNotice({ kind: "error", message: "Upload a requirements file before applying import." });
      return;
    }

    const confirmed = await confirm({
      title: "Apply this import?",
      body: [
        "Requirements already in the project are updated to match the file, by Requirement ID.",
        "Requirements missing from the file are marked withdrawn. Nothing is deleted.",
      ],
      confirmLabel: "Apply import",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const result = await applyRequirementImport({
        projectId: projectId as any,
        rows: importRows,
        confirm: true,
      });
      setNotice({
        kind: "success",
        message: `Requirements imported: ${result.summary.added} added, ${result.summary.updated} updated, ${result.summary.withdrawn} withdrawn, ${result.rejected.length} rejected.`,
      });
      setImportSummary(result.summary ?? null);
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to apply requirement import.") });
    } finally {
      setBusy(false);
    }
  };

  const activeRequirements = requirements.filter((row) => row.status === "active");
  const userStoryRequirements = activeRequirements.filter((row) => row.type === "user-story");
  const nfrRequirements = activeRequirements.filter((row) => row.type === "nfr");
  const comparisonRows = (requirementComparison?.rows ?? []).filter((row) => {
    if (!comparisonShowWithdrawn && row.status === "withdrawn") {
      return false;
    }
    if (comparisonTypeFilter !== "all" && row.type !== comparisonTypeFilter) {
      return false;
    }
    if (comparisonPriorityFilter !== "all" && row.priority !== comparisonPriorityFilter) {
      return false;
    }
    return true;
  });
  const comparisonUserStoryRows = comparisonRows.filter((row) => row.type === "user-story");
  const comparisonNfrRows = comparisonRows.filter((row) => row.type === "nfr");
  // Totals come from the server's shared calculation (convex/scoreTotals.ts), never recalculated here.
  const comparisonTotalsByVendor = (requirementComparison?.totalsByVendor ?? []).map((row) => {
    const totals = comparisonMode === "scorer" ? row.scorer : row.vendor;
    return {
      vendorId: row.vendorId,
      requirementsTotal: totals.requirements,
      nfrTotal: totals.nfr,
      combinedTotal: totals.combined,
      mustWarning: comparisonMode === "scorer" ? mustWarning(row.mustCheck) : "",
    };
  });
  const bestComparisonCombined = comparisonTotalsByVendor.reduce((max, row) => Math.max(max, row.combinedTotal), Number.NEGATIVE_INFINITY);
  const comparisonHasIncompleteHistory = comparisonMode === "scorer"
    ? requirementComparison?.scorerHistoryMigrationRequired || requirementComparison?.hasScorerHistoryConflicts
    : requirementComparison?.migrationRequired || requirementComparison?.hasVendorAnswerConflicts;
  const selectedComparisonRow = selectedComparisonCell
    ? (requirementComparison?.rows ?? []).find((row) => row.requirementId === selectedComparisonCell.requirementId) ?? null
    : null;
  const selectedComparisonVendor = selectedComparisonCell
    ? (requirementComparison?.vendors ?? []).find((vendor) => vendor.vendorId === selectedComparisonCell.vendorId) ?? null
    : null;
  const selectedComparisonCellData = selectedComparisonRow && selectedComparisonCell
    ? selectedComparisonRow.cells.find((cell) => cell.vendorId === selectedComparisonCell.vendorId) ?? null
    : null;


  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: [],
        people: workspacePeopleList.map((person) => ({ id: person.id, name: person.name })),
        vendors: workspaceVendorsList.map((vendor) => ({ id: vendor.vendorId, name: vendor.name })),
        requirements: [],
        scores: [],
      }}
      activeTab="projects"
      breadcrumbs={isVendorView
        ? [
            { label: "My projects", href: `/workspaces/${companyId}` },
            { label: project.name },
          ]
        : [
            { label: "All workspaces", href: "/workspaces" },
            { label: company.name, href: `/workspaces/${companyId}` },
            { label: "Projects", href: `/workspaces/${companyId}/projects` },
            { label: project.name },
          ]}
      role={isVendorView ? "vendor" : access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : access.role === "company-scorer" ? "company-scorer" : "vendor"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      serverRole={isVendorView ? "vendor" : access.isConsultant ? "vs-consultant" : access.role ?? "none"}
      serverLookupId={access.subject ?? access.tokenIdentifier ?? "unknown"}
      showConsultantLinks={!isVendorView && Boolean(access.isConsultant)}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Project</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">{isVendorView ? (vendorScoringPanel?.projectName ?? project.name) : project.name}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill label={project.status === "active" ? "Active" : "Draft"} />
            {project.isArchived ? <StatusPill label="Archived" className="border-rose-300 bg-rose-50 text-rose-800" /> : null}
            {(isVendorView ? vendorScoringPanel?.deadlineAt : project.vendorDeadline)
              ? <StatusPill label={`Vendor due ${new Date((isVendorView ? vendorScoringPanel?.deadlineAt : project.vendorDeadline) as number).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" />
              : null}
            {!isVendorView && project.scorerDeadline ? <StatusPill label={`Scorer due ${new Date(project.scorerDeadline).toLocaleDateString()}`} className="border-violet-300 bg-violet-50 text-violet-800" /> : null}
          </div>
        </div>

        <p className="text-sm text-slate-600">{(isVendorView ? vendorScoringPanel?.projectDescription : project.description) || "No description for this project yet."}</p>
        {!isVendorView && canManageProjects ? (
          <Link href={`/workspaces/${companyId}/projects/${projectId}/dashboard`} className="mt-4 inline-block rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800">
            Open dashboard
          </Link>
        ) : null}
      </section>

      {!isVendorView && canManageProjects ? <ProjectEditPanel companyId={companyId} projectId={projectId} project={project} /> : null}

      {!isVendorView && canManageProjects ? (
        <SelectionStagePanel
          projectId={projectId}
          project={project}
          vendors={projectMembersList
            .filter((member) => member.role === "vendor")
            .map((member) => {
              const vendorRow = member as { shortlisted?: boolean; submitted?: boolean; dueAt?: number | null };
              return { vendorId: member.userId, vendorName: member.displayName, shortlisted: vendorRow.shortlisted !== false, submitted: Boolean(vendorRow.submitted), dueAt: vendorRow.dueAt ?? null };
            })}
        />
      ) : null}
      {!isVendorView && canManageProjects ? <ScoringSettingsPanel companyId={companyId} projectId={projectId} project={project} /> : null}

      {canManageProjects ? (
        <>
          <section className="grid gap-6 xl:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-lg font-semibold text-slate-900">Assign scorers</h3>
              <div className="mt-4 space-y-3">
                <select
                  value={scorerDraft.selectedUserId}
                  onChange={(event) => setScorerDraft((current) => ({ ...current, selectedUserId: event.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                >
                  <option value="">Select a workspace person</option>
                  {assignableScorers.map((person) => (
                    <option key={person.id} value={person.id}>{person.name}{person.role === "company-admin" ? " (Admin)" : ""} — {person.email} — {person.departmentName}</option>
                  ))}
                </select>
                <p className="text-[13px] text-slate-600">Project scoring assignments are individual only. Each person keeps their workspace department. Company Admins can be added as scorers too, if they'll be scoring.</p>
                <button type="button" onClick={() => void handleAddScorer()} disabled={busy || !selectedScorer} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">
                  Add scorer
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-lg font-semibold text-slate-900">Assign vendors</h3>
              <div className="mt-4 space-y-3">
                <select
                  value={vendorDraft.selectedVendorId}
                  onChange={(event) => setVendorDraft((current) => ({ ...current, selectedVendorId: event.target.value }))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                >
                  <option value="">Select a workspace vendor</option>
                  {assignableVendors.map((vendor) => (
                    <option key={vendor.vendorId} value={vendor.vendorId}>{vendor.name}</option>
                  ))}
                </select>
                <button type="button" onClick={() => void handleAddVendor()} disabled={busy || !selectedVendor} className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-sm text-sky-800 hover:border-sky-500 disabled:opacity-60">
                  Add vendor
                </button>
              </div>
            </div>
          </section>

          {notice ? (
            <div className={`rounded-xl border px-3 py-2 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
              {notice.message}
            </div>
          ) : null}
        </>
      ) : null}

      {!isVendorView ? (
      <CollapsibleSection
        title="Requirements"
        subtitle={`${activeRequirements.filter((row) => row.priority !== 0).length} scored · ${activeRequirements.filter((row) => row.priority === 0).length} out of scope · ${requirements.filter((row) => row.status === "withdrawn").length} withdrawn`}
      >
        <div className="mb-4 flex justify-end">
          <Link href={`/workspaces/${companyId}/requirements`} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
            Open workspace summary
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-[0.14em] text-slate-600">Scored requirements</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">{activeRequirements.filter((row) => row.priority !== 0).length}</p>
            <p className="mt-1 text-[13px] text-slate-600">
              {activeRequirements.filter((row) => row.priority === 0).length} out of scope · {requirements.filter((row) => row.status === "withdrawn").length} withdrawn (hidden below) · {requirements.length} total
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-[0.14em] text-slate-600">Requirements</p>
            <p className="mt-2 text-base font-medium text-slate-700">{userStoryRequirements.length} items</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-[0.14em] text-slate-600">NFRs</p>
            <p className="mt-2 text-base font-medium text-slate-700">{nfrRequirements.length} items</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div className="rounded-xl border border-sky-300 bg-sky-50 p-3">
            <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-sky-800">Requirements</p>
            <div className="mt-2 space-y-2">
              {userStoryRequirements.length === 0 ? (
                <p className="text-sm text-slate-600">No requirement rows.</p>
              ) : userStoryRequirements.map((row) => (
                <div key={row._id} className={`rounded-lg border p-2 ${requirementCardClassName("user-story")}`}>
                  <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                  <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <StatusPill label={requirementTypeLabel("user-story")} className={requirementTypePillClassName("user-story")} />
                    {typeof row.priority === "number" ? <StatusPill label={priorityLabel(row.priority as 9 | 3 | 1 | 0)} className={priorityPillClassName(row.priority as 9 | 3 | 1 | 0)} /> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
            <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-emerald-800">NFRs</p>
            <div className="mt-2 space-y-2">
              {nfrRequirements.length === 0 ? (
                <p className="text-sm text-slate-600">No NFR rows.</p>
              ) : nfrRequirements.map((row) => (
                <div key={row._id} className={`rounded-lg border p-2 ${requirementCardClassName("nfr")}`}>
                  <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                  <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <StatusPill label={requirementTypeLabel("nfr")} className={requirementTypePillClassName("nfr")} />
                    {typeof row.priority === "number" ? <StatusPill label={priorityLabel(row.priority as 9 | 3 | 1 | 0)} className={priorityPillClassName(row.priority as 9 | 3 | 1 | 0)} /> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {canManageProjects ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-900">Import requirements for this project</p>
              {importFileName ? <StatusPill label={importFileName} className="border-slate-300 bg-white text-slate-700" /> : null}
            </div>
            <p className="text-[13px] text-slate-600">Upload CSV or XLSX. Preview runs first, then apply when the summary looks correct.</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                Choose file
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(event) => void handleImportFileSelected(event)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleApplyRequirementImport()}
                disabled={busy || importRows.length === 0}
                className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
              >
                Apply import
              </button>
            </div>

            {importSummary ? (
              <div className="mt-3 grid gap-3 md:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[13px] text-slate-600">
                  <p className="text-slate-600">Rows parsed</p>
                  <p className="mt-1 text-base font-semibold text-slate-900">{importSummary.total}</p>
                </div>
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[13px] text-emerald-800">
                  <p className="text-emerald-700">Added</p>
                  <p className="mt-1 text-base font-semibold">{importSummary.added}</p>
                </div>
                <div className="rounded-lg border border-sky-300 bg-sky-50 p-2 text-[13px] text-sky-800">
                  <p className="text-sky-800">Updated</p>
                  <p className="mt-1 text-base font-semibold">{importSummary.updated}</p>
                </div>
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[13px] text-amber-800">
                  <p className="text-amber-800">Will be withdrawn</p>
                  <p className="mt-1 text-base font-semibold">{importSummary.withdrawn}</p>
                </div>
              </div>
            ) : null}

            {importRows.length > 0 ? (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-slate-600">Import preview</p>
                <div className="mt-2 space-y-2">
                  {importRows.slice(0, 8).map((row) => (
                    <div key={row.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                      <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.id}</p>
                      <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <StatusPill label={requirementTypeLabel(row.type)} className={requirementTypePillClassName(row.type)} />
                        <StatusPill label={priorityLabel(row.priority)} className={priorityPillClassName(row.priority)} />
                      </div>
                    </div>
                  ))}
                  {importRows.length > 8 ? <p className="text-[13px] text-slate-600">+ {importRows.length - 8} more rows in preview</p> : null}
                </div>
              </div>
            ) : null}

            {importIssues.length > 0 ? (
              <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-[13px] text-rose-800">
                <p className="font-medium">Rows skipped during parsing</p>
                <div className="mt-1 space-y-1">
                  {importIssues.slice(0, 5).map((issue, index) => (
                    <p key={`${issue.requirementId ?? "unknown"}-${index}`}>{issue.reason}</p>
                  ))}
                  {importIssues.length > 5 ? <p>+ {importIssues.length - 5} more issue(s)</p> : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-600">Only consultants and company admins can import requirements.</p>
        )}
      </CollapsibleSection>
      ) : null}

      {!isVendorView && canManageProjects ? (
      <CollapsibleSection title="Vendor comparison" subtitle="Every requirement against every assigned vendor, with scorers' and vendors' scores">
        {canManageProjects ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Vendor comparison</p>
                <p className="text-[13px] text-slate-600">Rows are requirements. Columns are assigned vendors (up to 10). Click a score to see who scored it and their comments.</p>
              </div>
              <div role="group" aria-label="Show scores from" className="inline-flex items-center rounded-xl border border-slate-300 bg-white p-1 text-[13px]">
                <span className="px-2 text-slate-600">Show:</span>
                <button
                  type="button"
                  aria-pressed={comparisonMode === "scorer"}
                  onClick={() => setComparisonMode("scorer")}
                  className={`rounded-lg px-3 py-1.5 ${comparisonMode === "scorer" ? "bg-sky-700 text-white" : "text-slate-600"}`}
                >
                  Scorers' scores
                </button>
                <button
                  type="button"
                  aria-pressed={comparisonMode === "vendor"}
                  onClick={() => setComparisonMode("vendor")}
                  className={`rounded-lg px-3 py-1.5 ${comparisonMode === "vendor" ? "bg-sky-700 text-white" : "text-slate-600"}`}
                >
                  Vendor self-scores
                </button>
              </div>
            </div>

            <div className="mb-3 grid gap-3 md:grid-cols-4">
              <label className="text-[13px] text-slate-600">
                <span className="mb-1 block uppercase tracking-[0.14em] text-slate-600">Type</span>
                <select
                  value={comparisonTypeFilter}
                  onChange={(event) => setComparisonTypeFilter(event.target.value as "all" | "user-story" | "nfr")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                >
                  <option value="all">Requirements + NFRs</option>
                  <option value="user-story">Requirements</option>
                  <option value="nfr">NFRs</option>
                </select>
              </label>

              <label className="text-[13px] text-slate-600">
                <span className="mb-1 block uppercase tracking-[0.14em] text-slate-600">Priority</span>
                <select
                  value={comparisonPriorityFilter === "all" ? "all" : String(comparisonPriorityFilter)}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next === "all") {
                      setComparisonPriorityFilter("all");
                      return;
                    }
                    setComparisonPriorityFilter(Number(next) as 9 | 3 | 1 | 0);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                >
                  <option value="all">All priorities</option>
                  <option value="9">Must</option>
                  <option value="3">Should</option>
                  <option value="1">Could</option>
                  <option value="0">Out of scope</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 text-[13px] text-slate-600 md:col-span-2 md:mt-6">
                <input
                  type="checkbox"
                  checked={comparisonShowWithdrawn}
                  onChange={(event) => setComparisonShowWithdrawn(event.target.checked)}
                />
                Show withdrawn requirements
              </label>
            </div>

            <VendorAnswerNotice migrationRequired={requirementComparison?.migrationRequired} hasConflicts={requirementComparison?.hasVendorAnswerConflicts} />
            <VendorAmendmentNotice migrationRequired={requirementComparison?.amendmentMigrationRequired} />
            <ScoringHistoryNotice migrationRequired={requirementComparison?.scorerHistoryMigrationRequired} hasConflicts={requirementComparison?.hasScorerHistoryConflicts} />
            {requirementComparison === undefined ? (
              <p className="text-sm text-slate-600">Loading comparison grid...</p>
            ) : requirementComparison.vendors.length === 0 ? (
              <p className="text-sm text-slate-600">Assign vendor organisations to this project to view comparison data.</p>
            ) : comparisonRows.length === 0 ? (
              <p className="text-sm text-slate-600">No rows match the selected filters.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-[1100px] border-collapse text-[13px] text-slate-700">
                  <thead>
                    <tr className="bg-white/95">
                      <th className="sticky left-0 top-0 z-30 min-w-[300px] border-b border-r border-slate-200 bg-white px-3 py-2 text-left">Requirement</th>
                      {requirementComparison.vendors.map((vendor) => (
                        <th key={vendor.vendorId} className="sticky top-0 z-20 min-w-[170px] border-b border-slate-200 bg-white px-3 py-2 text-left">
                          <p className="font-medium text-slate-900">{vendor.vendorName}</p>
                          <p className="text-xs text-slate-600">{vendor.vendorContactName ? safeDisplayName(vendor.vendorContactName) : "No contact"}</p>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {comparisonUserStoryRows.length > 0 ? (
                      <tr>
                        <td colSpan={requirementComparison.vendors.length + 1} className="bg-sky-50 px-3 py-2 text-xs font-medium uppercase tracking-[0.14em] text-sky-800">
                          Requirements / User Stories
                        </td>
                      </tr>
                    ) : null}

                    {comparisonUserStoryRows.map((row) => (
                      <tr key={row.requirementId} className={row.status === "withdrawn" || row.priority === 0 ? "opacity-70" : ""}>
                        <td className="sticky left-0 z-10 border-r border-t border-slate-200 bg-white px-3 py-2 align-top">
                          <p className="text-xs uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                          <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <StatusPill label={requirementTypeLabel(row.type)} className={requirementTypePillClassName(row.type)} />
                            <StatusPill label={priorityLabel(row.priority)} className={priorityPillClassName(row.priority)} />
                            {row.status === "withdrawn" ? <StatusPill label="Withdrawn" className="border-slate-300 bg-white text-slate-600" /> : null}
                          </div>
                        </td>
                        {row.cells.map((cell) => {
                          const isUnscored = comparisonMode === "scorer" ? cell.scorerAverage === null : cell.vendorScore === null;
                          // Met / Not met only; who scored, comments and counts are in the detail panel (click the cell).
                          const valueText = comparisonMode === "scorer"
                            ? (cell.scorerAverage === null
                              ? "Unscored"
                              : describeScorerValue(cell.scorerOutcome ?? (cell.scorerAverage >= 0.5 ? 1 : 0)))
                            : (cell.vendorScore === null
                              ? "Unscored"
                              : scoreWord(cell.vendorScore));
                          return (
                            <td key={`${row.requirementId}-${cell.vendorId}`} className={`border-t border-slate-200 px-3 py-2 align-top ${isUnscored ? "bg-amber-50" : "bg-slate-50"}`}>
                              <button
                                type="button"
                                onClick={() => setSelectedComparisonCell({ requirementId: row.requirementId, vendorId: cell.vendorId })}
                                className="w-full cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-left transition hover:border-sky-500 hover:bg-sky-50"
                              >
                                <p className={`font-medium ${isUnscored ? "text-amber-800" : "text-slate-900"}`}>{valueText}</p>
                                {comparisonMode === "scorer" && cell.agreedVerdict ? (
                                  <span className="mt-1 inline-block rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">Agreed verdict</span>
                                ) : comparisonMode === "scorer" && cell.isSplit ? (
                                  <span className="mt-1 inline-block rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Split: needs a verdict</span>
                                ) : null}
                                {comparisonMode === "vendor" && cell.vendorIsAmended ? <p className="mt-1 text-xs text-amber-800">amended</p> : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}

                    {comparisonNfrRows.length > 0 ? (
                      <tr>
                        <td colSpan={requirementComparison.vendors.length + 1} className="bg-emerald-50 px-3 py-2 text-xs font-medium uppercase tracking-[0.14em] text-emerald-800">
                          NFRs
                        </td>
                      </tr>
                    ) : null}

                    {comparisonNfrRows.map((row) => (
                      <tr key={row.requirementId} className={row.status === "withdrawn" || row.priority === 0 ? "opacity-70" : ""}>
                        <td className="sticky left-0 z-10 border-r border-t border-slate-200 bg-white px-3 py-2 align-top">
                          <p className="text-xs uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                          <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <StatusPill label={requirementTypeLabel(row.type)} className={requirementTypePillClassName(row.type)} />
                            <StatusPill label={priorityLabel(row.priority)} className={priorityPillClassName(row.priority)} />
                            {row.status === "withdrawn" ? <StatusPill label="Withdrawn" className="border-slate-300 bg-white text-slate-600" /> : null}
                          </div>
                        </td>
                        {row.cells.map((cell) => {
                          const isUnscored = comparisonMode === "scorer" ? cell.scorerAverage === null : cell.vendorScore === null;
                          // Met / Not met only; who scored, comments and counts are in the detail panel (click the cell).
                          const valueText = comparisonMode === "scorer"
                            ? (cell.scorerAverage === null
                              ? "Unscored"
                              : describeScorerValue(cell.scorerOutcome ?? (cell.scorerAverage >= 0.5 ? 1 : 0)))
                            : (cell.vendorScore === null
                              ? "Unscored"
                              : scoreWord(cell.vendorScore));
                          return (
                            <td key={`${row.requirementId}-${cell.vendorId}`} className={`border-t border-slate-200 px-3 py-2 align-top ${isUnscored ? "bg-amber-50" : "bg-slate-50"}`}>
                              <button
                                type="button"
                                onClick={() => setSelectedComparisonCell({ requirementId: row.requirementId, vendorId: cell.vendorId })}
                                className="w-full cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-left transition hover:border-sky-500 hover:bg-sky-50"
                              >
                                <p className={`font-medium ${isUnscored ? "text-amber-800" : "text-slate-900"}`}>{valueText}</p>
                                {comparisonMode === "scorer" && cell.agreedVerdict ? (
                                  <span className="mt-1 inline-block rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">Agreed verdict</span>
                                ) : comparisonMode === "scorer" && cell.isSplit ? (
                                  <span className="mt-1 inline-block rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Split: needs a verdict</span>
                                ) : null}
                                {comparisonMode === "vendor" && cell.vendorIsAmended ? <p className="mt-1 text-xs text-amber-800">amended</p> : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>

                  <tfoot>
                    <tr className="bg-white/95">
                      <td className="sticky left-0 z-20 border-r border-t border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900">Totals (weighted)</td>
                      {requirementComparison.vendors.map((vendor) => {
                        const totals = comparisonTotalsByVendor.find((row) => row.vendorId === vendor.vendorId);
                        const isBest = !comparisonHasIncompleteHistory && (totals?.combinedTotal ?? Number.NEGATIVE_INFINITY) === bestComparisonCombined;
                        return (
                          <td key={`totals-${vendor.vendorId}`} className={`border-t border-slate-300 px-3 py-2 ${isBest ? "bg-emerald-100" : "bg-slate-50"}`}>
                            <p className="text-slate-900">Requirements: {formatScoreValue(totals?.requirementsTotal ?? 0)}</p>
                            <p className="text-slate-600">NFRs: {formatScoreValue(totals?.nfrTotal ?? 0)}</p>
                            <p className={`font-semibold ${isBest ? "text-emerald-800" : "text-slate-900"}`}>Combined: {formatScoreValue(totals?.combinedTotal ?? 0)}</p>
                            {totals?.mustWarning ? <p className="mt-1 text-[13px] font-semibold text-rose-800">⚠ {totals.mustWarning}</p> : null}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {selectedComparisonCell && selectedComparisonCellData && selectedComparisonRow && selectedComparisonVendor ? (
          <div role="dialog" aria-modal="true" aria-label="Score details" className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button type="button" aria-label="Close score details" onClick={() => setSelectedComparisonCell(null)} className="absolute inset-0 cursor-default bg-slate-50" />
          <div className="relative max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Detail view</p>
                <p className="text-sm font-semibold text-slate-900">{selectedComparisonRow.requirementId} • {selectedComparisonVendor.vendorName}</p>
                <p className="text-[13px] text-slate-600">{selectedComparisonRow.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedComparisonCell(null)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400"
              >
                Close
              </button>
            </div>

            {selectedComparisonCellData.isSplit || selectedComparisonCellData.agreedVerdict ? (
              <AgreedVerdictPanel
                key={`${selectedComparisonRow.requirementId}-${selectedComparisonCellData.vendorId}`}
                projectId={projectId}
                vendorId={selectedComparisonCellData.vendorId}
                vendorName={selectedComparisonVendor.vendorName}
                requirementId={selectedComparisonRow.requirementId}
                isSplit={Boolean(selectedComparisonCellData.isSplit)}
                agreedVerdict={selectedComparisonCellData.agreedVerdict ?? null}
                partlyMetAllowed={requirementComparison?.scoringScale === "three-point"}
              />
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Scorer entries</p>
                {selectedComparisonCellData.scorerAverage !== null ? (
                  <p className="mt-2 text-sm text-slate-700">
                    {describeScorerValue(selectedComparisonCellData.scorerOutcome ?? (selectedComparisonCellData.scorerAverage >= 0.5 ? 1 : 0))}
                    {" · "}{selectedComparisonCellData.scorerScoredCount} of {selectedComparisonCellData.totalScorers} scorers scored
                    {requirementComparison?.scoringScale === "three-point"
                      ? <>{" · "}average {(Math.round(selectedComparisonCellData.scorerAverage * 100) / 100).toFixed(2)} (Not met 0, Partly met 0.5, Met 1)</>
                      : <>{" · "}{Math.round(selectedComparisonCellData.scorerAverage * 100)}% said Met</>}
                  </p>
                ) : null}
                {selectedComparisonCellData.scorerDetails.length === 0 ? (
                  <p className="mt-2 text-sm text-amber-800">Unscored</p>
                ) : (
                  <div className="mt-2 space-y-2 text-[13px] text-slate-600">
                    {selectedComparisonCellData.scorerDetails.map((entry, index) => (
                      <div key={`${entry.scorerName}-${entry.enteredAt}-${index}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <p className="text-slate-900">{safeDisplayName(entry.scorerName)} score: {scoreWord(entry.score)}</p>
                        <p className="text-slate-600">Department: {entry.scorerDepartmentName}</p>
                        <p className="text-slate-600">Date: {new Date(entry.enteredAt).toLocaleDateString()}</p>
                        <p className="mt-1">Comment: {entry.comment || "(no comment)"}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Vendor answer</p>
                {selectedComparisonCellData.vendorScore === null ? (
                  <p className="mt-2 text-sm text-amber-800">Unscored</p>
                ) : (
                  <div className="mt-2 space-y-1 text-[13px] text-slate-600">
                    <p className="text-slate-900">Score: {selectedComparisonCellData.vendorScore === null ? "-" : scoreWord(selectedComparisonCellData.vendorScore)}{selectedComparisonCellData.vendorIsAmended ? " (amended)" : ""}</p>
                    <p>Comment: {selectedComparisonCellData.vendorComment || "(no comment)"}</p>
                    <EvidenceLinkList links={(selectedComparisonCellData as { vendorEvidenceLinks?: EvidenceLink[] }).vendorEvidenceLinks} className="mt-1" />
                    {selectedComparisonCellData.vendorEnteredAt ? <p>Date: {new Date(selectedComparisonCellData.vendorEnteredAt).toLocaleDateString()}</p> : null}
                    {selectedComparisonCellData.vendorAmendedAt ? (
                      <p>
                        Amended by {safeDisplayName(selectedComparisonCellData.vendorAmendedByDisplayName)} on {new Date(selectedComparisonCellData.vendorAmendedAt).toLocaleDateString()}
                      </p>
                    ) : null}
                    {selectedComparisonCellData.vendorAmendmentReason ? <p>Reason: {selectedComparisonCellData.vendorAmendmentReason}</p> : null}
                  </div>
                )}

                {selectedComparisonCellData.amendmentHistory.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Amendment history</p>
                    {selectedComparisonCellData.amendmentHistory.map((entry, index) => (
                      <div key={`${entry.amendedAt}-${index}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[13px] text-slate-600">
                        <p>Score: {scoreWord(entry.originalScore)} → {scoreWord(entry.newScore)}</p>
                        <p>Comment: {entry.originalComment || "(none)"} → {entry.newComment || "(none)"}</p>
                        <p>By {safeDisplayName(entry.amendedByDisplayName)} on {new Date(entry.amendedAt).toLocaleDateString()}</p>
                        <p>Reason: {entry.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          </div>
        ) : null}
      </CollapsibleSection>
      ) : null}

      {!isVendorView && canManageProjects ? <VendorResponsesPanel projectId={projectId} /> : null}

      {!isVendorView && canManageProjects ? (
        <CollapsibleSection title="Scoring progress by department">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill
                label={`${mixedHistoryScorerCount} mixed history`}
                className="border-amber-300 bg-amber-50 text-amber-800"
              />
              <select
                value={selectedProgressDepartmentId}
                onChange={(event) => setSelectedProgressDepartmentId(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600"
              >
                <option value="">All departments</option>
                {departmentsList.map((department) => (
                  <option key={department.departmentId} value={department.departmentId}>{department.name}</option>
                ))}
              </select>
            </div>
          </div>

          <ScoringHistoryNotice migrationRequired={scoringProgress?.scorerHistoryMigrationRequired} hasConflicts={scoringProgress?.hasScorerHistoryConflicts} />
          {scoringProgress === undefined ? (
            <p className="text-sm text-slate-600">Loading scorer progress...</p>
          ) : scoringProgress.groups.length === 0 ? (
            <p className="text-sm text-slate-600">No assigned scorers yet for this filter.</p>
          ) : (
            <div className="space-y-4">
              {scoringProgress.groups.map((group) => (
                <div key={group.departmentId ?? group.departmentName} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-semibold text-slate-900">{group.departmentName}</p>
                    <StatusPill label={`${group.completedPairs} / ${group.totalPairs} completed`} className="border-sky-300 bg-sky-50 text-sky-800" />
                  </div>
                  <div className="space-y-2">
                    {group.scorers.map((scorer) => (
                      <div key={`${group.departmentName}-${scorer.displayName}`} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <div>
                          <span className="text-sm text-slate-900">{scorer.displayName}, {group.groupType === "historical" ? scorer.departmentName ?? "Current department" : group.departmentName}</span>
                          {group.groupType === "historical" ? (
                            <p className="text-[13px] text-slate-600">{`${scorer.selectedDepartmentScoreCount} scores recorded under this department`}</p>
                          ) : scorer.historicalDepartmentNames.length > 0 ? (
                            <p className="text-[13px] text-slate-600">{`some scores entered while in ${scorer.historicalDepartmentNames.join(", ")}`}</p>
                          ) : null}
                        </div>
                        <span className="text-[13px] text-slate-600">{scorer.completedPairs} / {scorer.totalPairs} vendors completed</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CollapsibleSection>
      ) : null}

      {!isVendorView && isScorerView ? <ScorerScoringPanel projectId={projectId} scorerDeadlineAt={project.scorerDeadline ?? null} /> : null}

      {isVendorView ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          {(() => {
            const status = vendorScoringPanel?.status ?? "not-started";
            const deadlineLocked = Boolean(vendorScoringPanel?.deadlineLocked);
            const lifecycleLabel = getVendorLifecycleLabel({ status, deadlineLocked });
            const scoreCtaLabel = getVendorScoreCtaLabel({ status, deadlineLocked });

            return (
              <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-slate-600">Vendor organisation</p>
              <p className="mt-2 text-lg font-semibold text-slate-900">{vendorScoringPanel?.vendorOrganizationName ?? access.displayName ?? "Vendor"}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-slate-600">Progress</p>
              <p className="mt-2 text-lg font-semibold text-slate-900">{vendorScoringPanel?.answeredCount ?? 0} of {vendorScoringPanel?.totalRequirements ?? 0} answered</p>
              <p className="mt-1 text-[13px] uppercase tracking-[0.14em] text-slate-600">Status: {lifecycleLabel}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs uppercase tracking-[0.14em] text-slate-600">Deadline</p>
              <p className="mt-2 text-lg font-semibold text-slate-900">
                {vendorScoringPanel?.deadlineAt ? new Date(vendorScoringPanel.deadlineAt).toLocaleDateString() : "Not set"}
              </p>
              <p className="mt-1 text-[13px] text-slate-600">Vendor deadline only</p>
            </div>
          </div>

          <VendorAnswerNotice migrationRequired={vendorScoringPanel?.migrationRequired} hasConflicts={Boolean(vendorScoringPanel?.conflictingRequirementIds?.length)} />
          <VendorDeadlineNotice migrationRequired={vendorScoringPanel?.deadlineMigrationRequired} hasConflict={vendorScoringPanel?.deadlineConflict} />
          <div className="mt-5">
            <Link
              href={`/workspaces/${companyId}/projects/${projectId}/answer-requirements`}
              className="inline-flex rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
            >
              {scoreCtaLabel}
            </Link>
          </div>
              </>
            );
          })()}
        </section>
      ) : null}

      {/* Admins only. */}
      {!isVendorView && canManageProjects ? (
      <CollapsibleSection title="Assigned members" subtitle={`${projectMembersList.length} assigned`}>
        <div className="mt-4 space-y-3">
          {projectMembersList.length === 0 ? (
            <EmptyState title="No one is assigned yet">
              <p>Use Assign scorers and Assign vendors above to add the people who will take part.</p>
            </EmptyState>
          ) : (
            projectMembersList.map((member) => (
              <div key={member._id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <p className="font-medium text-slate-900">{member.displayName}</p>
                  <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{member.role}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill label={member.role === "company-admin" ? "Admin" : member.role === "company-scorer" ? "Scorer" : "Vendor"} className="border-slate-300 bg-white text-slate-700" />
                  {canManageProjects && (member.role === "company-scorer" || member.role === "vendor") ? (
                    <button
                      type="button"
                      onClick={() => void handleRemoveFromProject(member)}
                      disabled={busy}
                      className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-[13px] text-rose-800 hover:border-rose-500 disabled:opacity-60"
                    >
                      Remove from project
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      </CollapsibleSection>
      ) : null}
      {!isVendorView ? <ProjectClarificationsPanel projectId={projectId} /> : null}
      {!isVendorView && canManageProjects ? <ProjectConflictDeclarationsPanel projectId={projectId} /> : null}
    {confirmDialog}
    </WorkspaceShell>
  );
}

export function VendorProjectAnswerRequirementsPage({ companyId, projectId }: { companyId: string; projectId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;

  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const panel = useQuery(api.scores.listVendorAnswerRequirements, isProtectedLoading || !projectId ? "skip" : { projectId: projectId as any }) as
    | {
      companyName: string;
      scoringScale?: "met-not-met" | "three-point";
      projectName: string;
      projectDescription?: string | null;
      vendorOrganizationName: string;
      deadlineAt?: number | null;
      deadlineLocked: boolean;
      submittedAt?: number | null;
      status: "not-started" | "in-progress" | "submitted";
      answeredCount: number;
      totalRequirements: number;
      migrationRequired?: boolean;
      deadlineMigrationRequired?: boolean;
      deadlineConflict?: boolean;
      conflictingRequirementIds?: string[];
      rows: Array<{
        requirementId: string;
        text: string;
        score: 0 | 0.5 | 1 | null;
        comment: string;
        evidenceLinks?: EvidenceLink[];
        clarifications?: VendorClarification[];
        amendedByDisplayName?: string | null;
        amendedAt?: number | null;
      }>;
    }
    | undefined;

  const saveVendorAnswer = useMutation(api.scores.saveVendorAnswer);
  const submitVendorAnswers = useMutation(api.scores.submitVendorAnswers);

  const [drafts, setDrafts] = useState<Record<string, { score: 0 | 0.5 | 1 | null; comment: string; evidenceLinks: EvidenceLink[] }>>({});
  const [collapsedRequirementIds, setCollapsedRequirementIds] = useState<Record<string, boolean>>({});
  const [saveState, setSaveState] = useState<Record<string, "idle" | "saving" | "saved" | "error">>({});
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const vendorRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!panel) {
      return;
    }

    const nextDrafts: Record<string, { score: 0 | 0.5 | 1 | null; comment: string; evidenceLinks: EvidenceLink[] }> = {};
    for (const row of panel.rows) {
      nextDrafts[row.requirementId] = {
        score: row.score,
        comment: row.comment ?? "",
        evidenceLinks: row.evidenceLinks ?? [],
      };
    }
    setDrafts(nextDrafts);
  }, [panel]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(saveTimers.current)) {
        clearTimeout(timer);
      }
    };
  }, []);

  if (isProtectedLoading || access === undefined || companies === undefined || panel === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  if (!access.isVendor) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">No access.</div>;
  }

  const company = companies.find((item) => item._id === companyId);
  if (!company) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">No access.</div>;
  }

  const saveRow = (requirementId: string, nextDraft: { score: 0 | 0.5 | 1 | null; comment: string; evidenceLinks: EvidenceLink[] }) => {
    setDrafts((current) => ({ ...current, [requirementId]: nextDraft }));
    setNotice(null);

    if (panel.deadlineLocked || panel.deadlineMigrationRequired || panel.deadlineConflict || panel.migrationRequired || panel.conflictingRequirementIds?.includes(requirementId) || nextDraft.score === null) {
      return;
    }

    // Partly met is only saved once it has a comment explaining what is missing.
    if (nextDraft.score === 0.5 && !nextDraft.comment.trim()) {
      if (saveTimers.current[requirementId]) clearTimeout(saveTimers.current[requirementId]);
      setSaveState((current) => ({ ...current, [requirementId]: "idle" }));
      return;
    }

    setSaveState((current) => ({ ...current, [requirementId]: "saving" }));
    if (saveTimers.current[requirementId]) {
      clearTimeout(saveTimers.current[requirementId]);
    }

    saveTimers.current[requirementId] = setTimeout(() => {
      void saveVendorAnswer({
        projectId: projectId as any,
        requirementId,
        score: nextDraft.score as 0 | 0.5 | 1,
        comment: nextDraft.comment.trim() || undefined,
        evidenceLinks: nextDraft.evidenceLinks,
      })
        .then(() => {
          setSaveState((current) => ({ ...current, [requirementId]: "saved" }));
        })
        .catch((error: unknown) => {
          setSaveState((current) => ({ ...current, [requirementId]: "error" }));
          setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to save this answer.") });
        });
    }, 450);
  };

  const handleSubmit = async () => {
    if (panel.deadlineLocked || panel.deadlineMigrationRequired || panel.deadlineConflict || panel.migrationRequired || panel.conflictingRequirementIds?.length) {
      return;
    }

    setSubmitting(true);
    try {
      await submitVendorAnswers({ projectId: projectId as any, confirm: true });
      setReviewOpen(false);
      setNotice(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to submit answers.") });
    } finally {
      setSubmitting(false);
    }
  };

  // Jump to a requirement card (opening it if folded).
  const jumpToRequirement = (requirementId: string) => {
    setCollapsedRequirementIds((current) => ({ ...current, [requirementId]: false }));
    const element = vendorRowRefs.current[requirementId];
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    element?.focus();
  };

  const review = reviewVendorAnswers(panel.rows.map((row) => {
    const draft = drafts[row.requirementId];
    return { requirementId: row.requirementId, score: draft ? draft.score : row.score, comment: draft ? draft.comment : row.comment ?? "" };
  }));
  const submitLocked = panel.deadlineLocked || Boolean(panel.deadlineMigrationRequired || panel.deadlineConflict || panel.migrationRequired || panel.conflictingRequirementIds?.length);

  const lifecycleLabel = getVendorLifecycleLabel({ status: panel.status, deadlineLocked: panel.deadlineLocked });

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="projects"
      breadcrumbs={[
        { label: "My projects", href: `/workspaces/${companyId}` },
        { label: panel.projectName, href: `/workspaces/${companyId}/projects/${projectId}` },
        { label: "Score requirements" },
      ]}
      role="vendor"
      userEmail={access.email ?? user?.email ?? "Unknown"}
      serverRole={access.role ?? "vendor"}
      serverLookupId={access.subject ?? access.tokenIdentifier ?? "unknown"}
      showConsultantLinks={false}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Vendor scoring</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-900">{panel.projectName}</h2>
            <p className="mt-2 text-sm text-slate-600">{panel.projectDescription || "No description for this project yet."}</p>
          </div>
          <div className="space-y-2 text-right text-sm text-slate-600">
            <p>{panel.answeredCount} of {panel.totalRequirements} answered</p>
            <p className="uppercase tracking-[0.14em] text-slate-600">Status: {lifecycleLabel}</p>
            <p>Vendor due: {panel.deadlineAt ? new Date(panel.deadlineAt).toLocaleDateString() : "Not set"}</p>
          </div>
        </div>

        {panel.deadlineLocked ? (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            This scoring window is now read-only because the vendor deadline has passed.
          </div>
        ) : null}

        {panel.status === "submitted" ? (
          <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800" role="status">
            <p className="text-base font-semibold text-emerald-900">Your answers have been submitted</p>
            <p className="mt-1">Submitted{panel.submittedAt ? ` on ${new Date(panel.submittedAt).toLocaleString()}` : ""}.</p>
            <p className="mt-2 font-medium">What happens next</p>
            <p className="mt-1">{company.name}'s team will now review and score your answers. You'll be contacted if they need anything further.</p>
            {!panel.deadlineLocked ? (
              <p className="mt-1">You can still change your answers until {panel.deadlineAt ? new Date(panel.deadlineAt).toLocaleDateString() : "the deadline"}. Changes save automatically; there's no need to submit again.</p>
            ) : null}
          </div>
        ) : null}

        <VendorAnswerNotice migrationRequired={panel.migrationRequired} hasConflicts={Boolean(panel.conflictingRequirementIds?.length)} />
        <VendorDeadlineNotice migrationRequired={panel.deadlineMigrationRequired} hasConflict={panel.deadlineConflict} />
        {notice ? (
          <div className={`mt-4 rounded-xl border p-3 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {notice.message}
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Submit sits at the top of the requirements, as Mark complete does for scorers. */}
          {panel.status !== "submitted" ? (
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              disabled={submitLocked}
              className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              Review and submit
            </button>
          ) : <span />}
          <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCollapsedRequirementIds(() => Object.fromEntries(panel.rows.map((row) => [row.requirementId, true])))}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400"
          >
            Collapse all
          </button>
          <button
            type="button"
            onClick={() => setCollapsedRequirementIds({})}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400"
          >
            Expand all
          </button>
          </div>
        </div>
        {panel.rows.map((row) => {
          const isCollapsed = Boolean(collapsedRequirementIds[row.requirementId]);
          const draft = drafts[row.requirementId] ?? { score: row.score, comment: row.comment ?? "", evidenceLinks: row.evidenceLinks ?? [] };
          const unanswered = draft.score === null;
          const needsPartlyComment = draft.score === 0.5 && !draft.comment.trim();
          const state = saveState[row.requirementId] ?? "idle";
          const answerLocked = panel.deadlineLocked || Boolean(panel.deadlineMigrationRequired || panel.deadlineConflict || panel.migrationRequired || panel.conflictingRequirementIds?.includes(row.requirementId));
          const answerButtons = (
                  <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name={`score-${row.requirementId}`}
                        checked={draft.score === 0}
                        disabled={answerLocked}
                        onChange={() => saveRow(row.requirementId, { ...draft, score: 0 })}
                      />
                      Not met (0)
                    </label>
                    {panel.scoringScale === "three-point" ? (
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name={`score-${row.requirementId}`}
                          checked={draft.score === 0.5}
                          disabled={answerLocked}
                          onChange={() => {
                            if (!draft.comment.trim()) setCollapsedRequirementIds((current) => ({ ...current, [row.requirementId]: false }));
                            saveRow(row.requirementId, { ...draft, score: 0.5 });
                          }}
                        />
                        Partly met (0.5)
                      </label>
                    ) : null}
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name={`score-${row.requirementId}`}
                        checked={draft.score === 1}
                        disabled={answerLocked}
                        onChange={() => saveRow(row.requirementId, { ...draft, score: 1 })}
                      />
                      Met (1)
                    </label>
                  </div>
          );

          return (
            <div
              key={row.requirementId}
              ref={(element) => { vendorRowRefs.current[row.requirementId] = element; }}
              tabIndex={-1}
              className={`rounded-2xl border p-4 outline-none focus:ring-2 focus:ring-sky-500 ${unanswered || needsPartlyComment ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                  <p className="mt-2 text-sm text-slate-900">{row.text}</p>
                </div>
                <div className="text-right text-[13px] text-slate-600">
                  <p>{needsPartlyComment ? "Needs a comment" : state === "saving" ? "Saving..." : state === "saved" ? "Saved" : state === "error" ? "Save failed" : unanswered ? "Unanswered" : "Ready"}</p>
                  <button
                    type="button"
                    onClick={() => setCollapsedRequirementIds((current) => ({ ...current, [row.requirementId]: !isCollapsed }))}
                    className="mt-2 rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:border-slate-400"
                  >
                    {isCollapsed ? "Expand" : "Collapse"}
                  </button>
                </div>
              </div>

              {/* The answer buttons stay visible when the requirement is folded. */}
              {isCollapsed ? answerButtons : null}

              {isCollapsed ? null : (
                <>
                  {answerButtons}

                  <textarea
                    value={draft.comment}
                    onChange={(event) => saveRow(row.requirementId, { ...draft, comment: event.target.value })}
                    disabled={answerLocked}
                    rows={2}
                    placeholder={draft.score === 0.5 ? "Required: explain what is only partly met" : "Optional comment"}
                    aria-invalid={needsPartlyComment || undefined}
                    className={`mt-3 w-full rounded-xl border ${needsPartlyComment ? "border-amber-500" : "border-slate-300"} bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600 disabled:opacity-70`}
                  />

                  {answerLocked ? (
                    <EvidenceLinkList links={draft.evidenceLinks} className="mt-3" />
                  ) : (
                    <EvidenceLinkEditor
                      links={draft.evidenceLinks}
                      disabled={answerLocked}
                      onChange={(evidenceLinks) => saveRow(row.requirementId, { ...draft, evidenceLinks })}
                    />
                  )}

                  <VendorClarificationThread
                    projectId={projectId}
                    requirementId={row.requirementId}
                    items={row.clarifications ?? []}
                    canAsk={!panel.deadlineLocked && !answerLocked}
                  />

                  {panel.deadlineLocked && row.amendedByDisplayName ? (
                    <p className="mt-2 text-[13px] text-slate-600">Amended by {safeDisplayName(row.amendedByDisplayName)}</p>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </section>

      <section className="sticky bottom-4 z-20 rounded-2xl border border-sky-300 bg-white/95 p-4 shadow-lg backdrop-blur" aria-live="polite">
        {reviewOpen ? (
          <div role="dialog" aria-labelledby="vendor-review-heading" className="mb-4 max-h-[50vh] overflow-y-auto rounded-xl border border-slate-300 bg-white p-4">
            <h3 id="vendor-review-heading" className="text-base font-semibold text-slate-900">Before you submit</h3>
            {review.allClear ? (
              <p className="mt-2 text-sm text-emerald-800">Everything is answered, and every "Met" answer has a comment.</p>
            ) : null}
            {review.unanswered.length > 0 ? (
              <div className="mt-3">
                <p className="text-sm text-amber-800">{review.unanswered.length === 1 ? "1 requirement is" : `${review.unanswered.length} requirements are`} still unanswered. Scorers will see these as unanswered.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {review.unanswered.map((requirementId) => (
                    <button key={requirementId} type="button" onClick={() => jumpToRequirement(requirementId)} className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[13px] text-amber-900 hover:border-amber-500">
                      {requirementId}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {review.partlyWithoutComment.length > 0 ? (
              <div className="mt-3">
                <p className="text-sm text-amber-800">{review.partlyWithoutComment.length === 1 ? "1 requirement is" : `${review.partlyWithoutComment.length} requirements are`} marked "Partly met" without a comment. Partly met answers are only saved once you explain what is missing.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {review.partlyWithoutComment.map((requirementId) => (
                    <button key={requirementId} type="button" onClick={() => jumpToRequirement(requirementId)} className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[13px] text-amber-900 hover:border-amber-500">
                      {requirementId}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {review.metWithoutComment.length > 0 ? (
              <div className="mt-3">
                <p className="text-sm text-slate-700">{review.metWithoutComment.length === 1 ? "1 requirement is" : `${review.metWithoutComment.length} requirements are`} answered "Met" without a comment. A short explanation helps scorers.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {review.metWithoutComment.map((requirementId) => (
                    <button key={requirementId} type="button" onClick={() => jumpToRequirement(requirementId)} className="rounded-lg border border-slate-400 bg-white px-2 py-1 text-[13px] text-slate-700 hover:border-slate-400">
                      {requirementId}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setReviewOpen(false)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitLocked || submitting}
                className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {submitting ? "Submitting…" : review.allClear ? "Submit answers" : "Submit anyway"}
              </button>
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[12rem] flex-1">
            <p className="text-sm font-medium text-slate-900">{review.answered} of {review.total} answered</p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={review.total} aria-valuenow={review.answered} aria-label="Answering progress">
              <div className="h-full rounded-full bg-sky-700" style={{ width: `${review.total === 0 ? 0 : Math.round((review.answered / review.total) * 100)}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {review.unanswered.length > 0 ? (
              <button type="button" onClick={() => jumpToRequirement(review.unanswered[0])} className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500">
                Next unanswered
              </button>
            ) : null}
          </div>
        </div>
      </section>
    </WorkspaceShell>
  );
}

export function ConsultantWorkspacePeoplePage({ companyId }: { companyId: string }) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean; companyIds?: string[] }
    | undefined;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const people = useQuery(api.admin.listWorkspacePeople, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ id: string; userId?: string | null; name: string; email: string; role: string; status: string; source: string; departmentId?: string | null; departmentName?: string | null }>
    | undefined;
  const departments = useQuery(api.admin.listWorkspaceDepartments, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ departmentId: string; name: string; isActive?: boolean }>
    | undefined;

  const invitePerson = useMutation(api.admin.inviteWorkspacePerson);
  const cancelInvite = useMutation(api.admin.cancelWorkspaceInvite);
  const deactivatePerson = useMutation(api.admin.deactivateWorkspacePerson);
  const reactivatePerson = useMutation(api.admin.reactivateWorkspacePerson);
  const updateWorkspacePersonDepartment = useMutation(api.admin.updateWorkspacePersonDepartment);
  const [inviteForm, setInviteForm] = useState({ name: "", email: "", role: "company-scorer" as "company-admin" | "company-scorer" | "vendor", departmentId: "" });
  const [departmentDrafts, setDepartmentDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (isProtectedLoading || access === undefined || companies === undefined || people === undefined || departments === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  const canManagePeople = access.isConsultant || access.role === "company-admin";
  if (!company || !canManagePeople) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  const members = people.filter((person) => person.source === "member" || person.source === "consultant");
  const invitations = people.filter((person) => person.source === "invite");
  const activeDepartments = departments.filter((department) => department.isActive !== false);

  const handleInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = inviteForm.email.trim();
    if (!inviteForm.name.trim() || !trimmedEmail) {
      setNotice({ kind: "error", message: "Enter a name and email before inviting a person." });
      return;
    }
    if ((inviteForm.role === "company-admin" || inviteForm.role === "company-scorer") && !inviteForm.departmentId) {
      setNotice({ kind: "error", message: "Select a department before inviting a company admin or scorer." });
      return;
    }

    setBusy(true);
    try {
      await invitePerson({
        companyId: companyId as any,
        name: inviteForm.name.trim(),
        email: trimmedEmail,
        role: inviteForm.role,
        departmentId: inviteForm.role === "vendor" ? undefined : (inviteForm.departmentId as any),
      });
      setInviteForm({ name: "", email: "", role: "company-scorer", departmentId: "" });
      setNotice({ kind: "success", message: "Invite created. Use \"Copy invitation\" or \"Open in email\" below to send it. They'll be linked automatically when they sign in with this email." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to invite this person.") });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDepartment = async (person: { id: string; userId?: string | null; name: string; departmentId?: string | null; role: string }) => {
    if (!person.userId || person.role === "vendor") {
      return;
    }

    const nextDepartmentId = departmentDrafts[person.id] ?? person.departmentId ?? "";
    if (!nextDepartmentId) {
      setNotice({ kind: "error", message: "Select a department before saving." });
      return;
    }
    if (nextDepartmentId === person.departmentId) {
      return;
    }

    setBusy(true);
    try {
      await updateWorkspacePersonDepartment({ companyId: companyId as any, userId: person.userId, departmentId: nextDepartmentId as any });
      setNotice({ kind: "success", message: `Updated ${person.name}'s department.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to update department.") });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelInvite = async (person: { email: string; name: string }) => {
    const confirmed = await confirm({
      title: `Cancel the invitation for ${person.name || person.email}?`,
      body: [`If they sign up with ${person.email}, they won't be linked to this workspace.`, "You can invite them again later."],
      confirmLabel: "Cancel invitation",
      cancelLabel: "Keep invitation",
      tone: "danger",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await cancelInvite({
        companyId: companyId as any,
        email: person.email,
      });
      setNotice({ kind: "success", message: `Cancelled the invitation for ${person.name} (${person.email}).` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to cancel this invite.") });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async (person: { email: string; name?: string; userId?: string | null }) => {
    const confirmed = await confirm({
      title: `Deactivate ${person.name || person.email}?`,
      body: [
        "They lose access to this workspace straight away.",
        "Their scores and answers stay in projects and reports.",
        "You can reactivate them later from the People page.",
      ],
      confirmLabel: "Deactivate",
      tone: "danger",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await deactivatePerson({
        companyId: companyId as any,
        email: person.email,
        userId: person.userId ?? undefined,
      });
      setNotice({ kind: "success", message: `Deactivated ${person.email}. Score history stays intact.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to deactivate this person.") });
    } finally {
      setBusy(false);
    }
  };

  const handleReactivate = async (person: { email: string; name?: string; userId?: string | null }) => {
    const confirmed = await confirm({
      title: `Reactivate ${person.name || person.email}?`,
      body: ["Their previous access to this workspace is restored."],
      confirmLabel: "Reactivate",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await reactivatePerson({
        companyId: companyId as any,
        email: person.email,
        userId: person.userId ?? undefined,
      });
      setNotice({ kind: "success", message: `Reactivated ${person.email}. Their previous access has been restored.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to reactivate this person.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="people"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company.name, href: `/workspaces/${companyId}` },
        { label: "People" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <div className="space-y-6">
        {notice ? (
          <div className={`rounded-2xl border p-4 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {notice.message}
          </div>
        ) : null}

        {canManagePeople ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Invite a person</h2>
            <form onSubmit={handleInvite} className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_180px_220px_auto]">
              <input
                value={inviteForm.name}
                onChange={(event) => setInviteForm((current) => ({ ...current, name: event.target.value }))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                placeholder="Full name"
              />
              <input
                value={inviteForm.email}
                onChange={(event) => setInviteForm((current) => ({ ...current, email: event.target.value }))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                placeholder="person@example.com"
              />
              <select
                value={inviteForm.role}
                onChange={(event) => setInviteForm((current) => ({
                  ...current,
                  role: event.target.value as "company-admin" | "company-scorer" | "vendor",
                  departmentId: event.target.value === "vendor" ? "" : current.departmentId,
                }))}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
              >
                <option value="company-admin">Company admin</option>
                <option value="company-scorer">Company scorer</option>
                <option value="vendor">Vendor</option>
              </select>
              <select
                value={inviteForm.departmentId}
                onChange={(event) => setInviteForm((current) => ({ ...current, departmentId: event.target.value }))}
                disabled={inviteForm.role === "vendor"}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600 disabled:opacity-60"
              >
                <option value="">Select department</option>
                {activeDepartments.map((department) => (
                  <option key={department.departmentId} value={department.departmentId}>{department.name}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
              >
                Invite
              </button>
            </form>
          </section>
        ) : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">People</h2>
            <StatusPill label={`${members.length} people`} className="border-sky-300 bg-sky-50 text-sky-800" />
          </div>

          {members.length === 0 ? (
            <EmptyState title="No people yet">
              <p>Invite admins and scorers with the form above. They appear here once they accept their invitation.</p>
            </EmptyState>
          ) : (
            <div className="space-y-3">
              {members.map((person) => (
                <div key={person.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-medium text-slate-900" title={person.name}>{person.name}</p>
                      <p className="truncate text-sm text-slate-600" title={person.email}>{person.email}</p>
                      {person.role !== "vendor" ? <p className="mt-1 text-[13px] text-slate-600">Department: {person.departmentName ?? "Not set"}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill
                        label={person.status === "deactivated" ? "Deactivated" : "Active"}
                        className={
                          person.status === "active"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-amber-300 bg-amber-50 text-amber-800"
                        }
                      />
                      <span className="rounded-full border border-slate-300 bg-white px-2 py-1 text-xs uppercase tracking-[0.14em] text-slate-600">
                        {workspacePersonRoleLabel(person.role)}
                      </span>
                    </div>
                  </div>

                  {person.source === "consultant" ? null : (
                    <div className="flex flex-wrap items-start gap-x-2">
                      <PersonNameEditor companyId={companyId} person={person} />
                      {person.status === "active" ? <PersonEmailEditor companyId={companyId} person={person} /> : null}
                    </div>
                  )}

                  {person.source !== "consultant" && person.status === "active" && person.userId && person.role !== "vendor" ? (
                    <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
                      <select
                        value={departmentDrafts[person.id] ?? person.departmentId ?? ""}
                        onChange={(event) => setDepartmentDrafts((current) => ({ ...current, [person.id]: event.target.value }))}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600"
                      >
                        <option value="">Select department</option>
                        {activeDepartments.map((department) => (
                          <option key={department.departmentId} value={department.departmentId}>{department.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleUpdateDepartment(person)}
                        disabled={busy}
                        className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500 disabled:opacity-60"
                      >
                        Save department
                      </button>
                    </div>
                  ) : null}

                  {person.source !== "consultant" && person.status === "active" && person.userId ? (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleDeactivate(person)}
                        disabled={busy}
                        className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60"
                      >
                        Deactivate
                      </button>
                    </div>
                  ) : null}

                  {person.status === "deactivated" && person.userId ? (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleReactivate(person)}
                        disabled={busy}
                        className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 hover:border-emerald-500 disabled:opacity-60"
                      >
                        Reactivate
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        {(() => {
          // Pending invitations stay in view; cancelled and expired ones fold away (kept for the record).
          const pending = invitations.filter((person) => person.status === "invited");
          const past = invitations.filter((person) => person.status !== "invited");
          const card = (person: (typeof invitations)[number]) => (
                <div key={person.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-medium text-slate-900" title={person.name}>{person.name}</p>
                      <p className="truncate text-sm text-slate-600" title={person.email}>{person.email}</p>
                      {person.role !== "vendor" ? <p className="mt-1 text-[13px] text-slate-600">Department: {person.departmentName ?? "Not set"}</p> : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill
                        label={person.status === "cancelled" ? "Cancelled" : person.status === "expired" ? "Expired" : "Invited"}
                        className={
                          person.status === "cancelled" || person.status === "expired"
                            ? "border-rose-300 bg-rose-50 text-rose-800"
                            : "border-sky-300 bg-sky-50 text-sky-800"
                        }
                      />
                      <span className="rounded-full border border-slate-300 bg-white px-2 py-1 text-xs uppercase tracking-[0.14em] text-slate-600">
                        {workspacePersonRoleLabel(person.role)}
                      </span>
                    </div>
                  </div>

                  {person.status === "invited" ? (
                    <div className="flex flex-wrap items-start gap-x-2">
                      <PersonNameEditor companyId={companyId} person={person} />
                      <PersonEmailEditor companyId={companyId} person={person} />
                    </div>
                  ) : null}

                  {person.status === "invited" ? (
                    <InvitationShareButtons
                      personName={person.name}
                      email={person.email}
                      role={person.role}
                      workspaceName={company.name}
                      senderName={invitationSenderName(access, companyId)}
                    />
                  ) : null}

                  {person.status === "invited" ? (
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleCancelInvite(person)}
                        disabled={busy}
                        className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60"
                      >
                        Cancel invitation
                      </button>
                    </div>
                  ) : null}
                </div>
);
          return (
            <>
              {pending.length > 0 ? (
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-900">Invitations</h2>
                    <StatusPill label={`${pending.length} pending`} className="border-sky-300 bg-sky-50 text-sky-800" />
                  </div>
                  <div className="space-y-3">{pending.map(card)}</div>
                </section>
              ) : null}
              {past.length > 0 ? (
                <CollapsibleSection title={`Past invitations (${past.length})`} subtitle="Cancelled and expired invitations, kept for the record.">
                  <div className="space-y-3">{past.map(card)}</div>
                </CollapsibleSection>
              ) : null}
            </>
          );
        })()}
      </div>
    {confirmDialog}
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceVendorContactsPage({ companyId, vendorId }: { companyId: string; vendorId: string }) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const vendors = useQuery(api.admin.listWorkspaceVendors, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ vendorId: string; name: string; contactEmail: string | null; status: string; contactCount: number }>
    | undefined;
  const contacts = useQuery(api.admin.listVendorContacts, isProtectedLoading || !companyId || !vendorId ? "skip" : { companyId: companyId as Id<"companies">, vendorId: vendorId as Id<"vendorOrganizations"> }) as
    | Array<{ id: string; userId?: string | null; name: string; email: string; role: string; status: string; source: string }>
    | undefined;

  const invitePerson = useMutation(api.admin.inviteVendorContact);
  const cancelInvite = useMutation(api.admin.cancelVendorContactInvite);
  const deactivateContact = useMutation(api.admin.deactivateVendorContact);
  const reactivateContact = useMutation(api.admin.reactivateVendorContact);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (isProtectedLoading || access === undefined || companies === undefined || contacts === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  const canManage = access.isConsultant || access.role === "company-admin";
  if (!company || !canManage) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  const handleInvite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = contactName.trim();
    const email = contactEmail.trim();
    if (!name || !email) {
      setNotice({ kind: "error", message: "Add both a name and email for the vendor contact." });
      return;
    }

    setBusy(true);
    try {
      await invitePerson({ companyId: companyId as any, vendorId: vendorId as any, name, email });
      setContactName("");
      setContactEmail("");
      setNotice({ kind: "success", message: `Invited ${name}. Use "Copy invitation" or "Open in email" under Pending invites to send it.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Invite failed.") });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelInvite = async (entry: { email: string }) => {
    setBusy(true);
    try {
      await cancelInvite({ companyId: companyId as any, vendorId: vendorId as any, email: entry.email });
      setNotice({ kind: "success", message: `Cancelled the invite for ${entry.email}.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to cancel the invite.") });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async (entry: { userId: string | null; name: string }) => {
    if (!entry.userId) {
      return;
    }

    const confirmed = await confirm({
      title: `Deactivate ${entry.name}?`,
      body: [
        "They lose access to this vendor's projects straight away.",
        "Answers already given stay in projects and reports.",
        "You can reactivate them later.",
      ],
      confirmLabel: "Deactivate",
      tone: "danger",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await deactivateContact({ companyId: companyId as any, vendorId: vendorId as any, userId: entry.userId });
      setNotice({ kind: "success", message: `${entry.name} has been deactivated.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to deactivate this person.") });
    } finally {
      setBusy(false);
    }
  };

  const handleReactivate = async (entry: { userId: string | null; name: string }) => {
    if (!entry.userId) {
      return;
    }

    const confirmed = await confirm({
      title: `Reactivate ${entry.name}?`,
      body: ["Their previous access to this vendor's projects is restored."],
      confirmLabel: "Reactivate",
    });
    if (!confirmed) {
      return;
    }

    setBusy(true);
    try {
      await reactivateContact({ companyId: companyId as any, vendorId: vendorId as any, userId: entry.userId });
      setNotice({ kind: "success", message: `${entry.name} has been reactivated.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to reactivate this person.") });
    } finally {
      setBusy(false);
    }
  };

  const activeContacts = contacts.filter((entry) => entry.status === "active");
  const invitedContacts = contacts.filter((entry) => entry.status !== "active" && entry.source === "invite");
  const deactivatedContacts = contacts.filter((entry) => entry.status === "deactivated" && entry.source === "member");
  const vendorName = vendors?.find((vendor) => vendor.vendorId === vendorId)?.name ?? "Vendor contact";

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="vendors"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company.name, href: `/workspaces/${companyId}` },
        { label: "Vendors", href: `/workspaces/${companyId}/vendors` },
        { label: vendorName },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <div className="space-y-6">
        {activeContacts.length > 1 ? (
          <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            This vendor has more than one active contact. Deactivate the extra contacts so only one remains active.
          </div>
        ) : null}
        {notice ? (
          <div className={`rounded-2xl border p-4 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {notice.message}
          </div>
        ) : null}

        <form onSubmit={handleInvite} className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <input value={contactName} onChange={(event) => setContactName(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900" placeholder="Contact name" />
            <input value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900" placeholder="Contact email" type="email" />
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={busy} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Invite contact</button>
          </div>
        </form>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Active contacts</h2>
            <div className="mt-4 space-y-3">
              {activeContacts.length === 0 ? <p className="text-sm text-slate-600">No active contacts yet. Invite one above: they appear here once they accept.</p> : null}
              {activeContacts.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900" title={entry.name}>{entry.name}</p>
                      <p className="truncate text-sm text-slate-600" title={entry.email}>{entry.email}</p>
                    </div>
                    <button type="button" onClick={() => void handleDeactivate(entry as any)} className="rounded-xl border border-rose-300 bg-rose-50 px-2 py-1 text-[13px] text-rose-800">Deactivate</button>
                  </div>
                  <div className="flex flex-wrap items-start gap-x-2">
                    <PersonNameEditor companyId={companyId} person={entry} />
                    {entry.status === "active" ? <PersonEmailEditor companyId={companyId} person={entry} /> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {deactivatedContacts.length > 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-slate-900">Deactivated contacts</h2>
              <div className="mt-4 space-y-3">
                {deactivatedContacts.map((entry) => (
                  <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900" title={entry.name}>{entry.name}</p>
                        <p className="truncate text-sm text-slate-600" title={entry.email}>{entry.email}</p>
                      </div>
                      <button type="button" onClick={() => void handleReactivate(entry as any)} className="rounded-xl border border-emerald-300 bg-emerald-50 px-2 py-1 text-[13px] text-emerald-800">Reactivate</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-semibold text-slate-900">Pending invites</h2>
            <div className="mt-4 space-y-3">
              {invitedContacts.length === 0 ? <p className="text-sm text-slate-600">No pending invites.</p> : null}
              {invitedContacts.map((entry) => (
                <div key={entry.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900" title={entry.name}>{entry.name}</p>
                      <p className="truncate text-sm text-slate-600" title={entry.email}>{entry.email}</p>
                    </div>
                    <button type="button" onClick={() => void handleCancelInvite(entry as any)} className="rounded-xl border border-rose-300 bg-rose-50 px-2 py-1 text-[13px] text-rose-800">Cancel</button>
                  </div>
                  {entry.status === "invited" ? (
                    <div className="flex flex-wrap items-start gap-x-2">
                      <PersonNameEditor companyId={companyId} person={entry} />
                      <PersonEmailEditor companyId={companyId} person={entry} />
                    </div>
                  ) : null}
                  {entry.status === "invited" ? (
                    <InvitationShareButtons
                      personName={entry.name}
                      email={entry.email}
                      role="vendor"
                      vendorName={vendorName}
                      workspaceName={company.name}
                      senderName={invitationSenderName(access, companyId)}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    {confirmDialog}
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceVendorsPage({ companyId }: { companyId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const vendorContact = useQuery(api.access.getWorkspaceVendorContact, isProtectedLoading || !companyId ? "skip" : { companyId: companyId as any });
  const showVendorHome = vendorContact != null;
  const canManage = vendorContact !== undefined && !showVendorHome && Boolean(access?.isConsultant || access?.role === "company-admin");
  const vendors = useQuery(api.admin.listWorkspaceVendors, isProtectedLoading || !companyId || !canManage ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | Array<{ vendorId: string; name: string; contactEmail: string | null; status: string; contactCount: number }>
    | undefined;
  const vendorProjects = useQuery(
    api.access.listProjectsForCompany,
    isProtectedLoading || !companyId || !showVendorHome ? "skip" : { companyId: companyId as any },
  ) as Array<{ _id: string; name: string; description?: string | null; vendorDeadline?: number | null; status: "draft" | "active" }> | undefined;

  const createVendor = useMutation(api.admin.addWorkspaceVendor);
  const updateVendor = useMutation(api.admin.updateWorkspaceVendor);
  const deactivateVendor = useMutation(api.admin.deactivateWorkspaceVendor);
  const reactivateVendor = useMutation(api.admin.reactivateWorkspaceVendor);
  const [vendorName, setVendorName] = useState("");
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (isProtectedLoading || access === undefined || companies === undefined || vendorContact === undefined || (showVendorHome && vendorProjects === undefined)) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  if (!company && !access.isConsultant) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  if (showVendorHome) {
    const vendorNameText = vendorContact?.vendorName ?? "Vendor organisation not linked";
    const companyName = company?.name ?? "Unknown workspace";
    return (
      <WorkspaceShell
      access={access}
        workspace={{
          id: companyId,
          slug: companyId,
          name: companyName,
          isTestData: false,
          projects: [],
          people: [],
          vendors: [],
          requirements: [],
          scores: [],
        }}
        activeTab="vendors"
        breadcrumbs={[
          { label: "All workspaces", href: "/workspaces" },
          { label: companyName, href: `/workspaces/${companyId}` },
          { label: "Vendors" },
        ]}
        role="vendor"
        userEmail={access.email ?? user?.email ?? "Unknown"}
        showConsultantLinks={false}
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-sky-700">Vendor home</p>
          <h1 className="mt-3 text-2xl font-semibold text-slate-900 sm:text-3xl" title={vendorNameText}>{vendorNameText}</h1>
          <p className="mt-2 text-base text-slate-600">Working with {companyName}</p>

          <div className="mt-6 space-y-3">
            {vendorProjects && vendorProjects.length > 0 ? (
              vendorProjects.map((project) => (
                <div key={project._id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="font-medium text-slate-900">{project.name}</p>
                      <p className="text-sm text-slate-600">{project.description || "No description added yet."}</p>
                    </div>
                    {project.vendorDeadline ? (
                      <StatusPill label={`Vendor due ${new Date(project.vendorDeadline).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" />
                    ) : null}
                  </div>
                  <div className="mt-3 flex gap-3">
                    <Link href={`/workspaces/${companyId}/projects/${project._id}`} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                      Open project
                    </Link>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                No projects assigned yet.
              </div>
            )}
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  const handleCreateVendor = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = vendorName.trim();
    if (!name) {
      setNotice({ kind: "error", message: "Enter a vendor organisation name before saving." });
      return;
    }

    setBusy(true);
    try {
      await createVendor({ companyId: companyId as any, name });
      setVendorName("");
      setNotice({ kind: "success", message: `Created ${name}.` });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Failed to create the vendor organisation.") });
    } finally {
      setBusy(false);
    }
  };

  const toggleVendor = async (vendor: { vendorId: string; status: string; name: string }, nextStatus: "active" | "deactivated") => {
    setBusy(true);
    try {
      if (nextStatus === "deactivated") {
        await deactivateVendor({ companyId: companyId as any, vendorId: vendor.vendorId as any });
        setNotice({ kind: "success", message: `${vendor.name} is deactivated.` });
      } else {
        await reactivateVendor({ companyId: companyId as any, vendorId: vendor.vendorId as any });
        setNotice({ kind: "success", message: `${vendor.name} is active again.` });
      }
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to update the vendor organization.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company.name,
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="vendors"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company.name, href: `/workspaces/${companyId}` },
        { label: "Vendors" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <div className="space-y-6">
        {notice ? (
          <div className={`rounded-2xl border p-4 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
            {notice.message}
          </div>
        ) : null}

        {canManage ? (
          <form onSubmit={handleCreateVendor} className="rounded-2xl border border-slate-200 bg-white p-5">
            <input value={vendorName} onChange={(event) => setVendorName(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900" placeholder="Vendor organisation name" />
            <p className="mt-2 text-sm text-slate-600">Invite contacts from Manage contacts after adding the organisation.</p>
            <div className="mt-4 flex justify-end">
              <button type="submit" disabled={busy} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Add vendor organisation</button>
            </div>
          </form>
        ) : null}

        <div className="space-y-4">
          {vendors && vendors.length === 0 ? (
            <EmptyState title="No vendor organisations yet">
              <p>Add the companies that were successful in the RFP Selection stage above, then invite their contacts to allow them to score your requirements.</p>
            </EmptyState>
          ) : null}

          {vendors && vendors.map((vendor) => (
            <div key={vendor.vendorId} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <h2 className="truncate text-lg font-semibold text-slate-900" title={vendor.name}>{vendor.name}</h2>
                    <StatusPill label={vendor.status === "deactivated" ? "Deactivated" : "Active"} className={vendor.status === "deactivated" ? "border-rose-300 bg-rose-50 text-rose-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"} />
                  </div>
                  {vendor.contactEmail ? <p className="mt-2 truncate text-sm text-slate-600" title={vendor.contactEmail}>Reference email: {vendor.contactEmail}</p> : null}
                </div>

                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/workspaces/${companyId}/vendors/${vendor.vendorId}/contacts`} className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500">Manage contacts</Link>
                    <button type="button" onClick={() => void toggleVendor(vendor as any, vendor.status === "active" ? "deactivated" : "active")} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                      {vendor.status === "active" ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceRequirementsPage({ companyId }: { companyId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean; companyIds?: string[] }
    | undefined;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const summaries = useQuery(api.access.listWorkspaceRequirementsSummary, isProtectedLoading ? "skip" : { companyId: companyId as any }) as
    | Array<{ projectId: string; projectName: string; activeCount: number; withdrawnCount: number; outOfScopeCount: number }>
    | undefined;

  if (isProtectedLoading || access === undefined || companies === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  if (!company && !access.isConsultant) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company?.name ?? "Workspace",
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="requirements"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company?.name ?? "Workspace", href: `/workspaces/${companyId}` },
        { label: "Requirements" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Requirements by project</h2>
          <StatusPill label={`${summaries?.length ?? 0} projects`} className="border-slate-300 bg-white text-slate-700" />
        </div>

        {summaries === undefined ? (
          <p className="text-sm text-slate-600">Loading requirement summaries...</p>
        ) : summaries.length === 0 ? (
          <EmptyState title="No projects yet">
            <p>Projects appear here once they're created and you're part of them.</p>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {summaries.map((summary) => (
              <div key={summary.projectId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-slate-900">{summary.projectName}</h3>
                  <Link
                    href={`/workspaces/${companyId}/projects/${summary.projectId}`}
                    className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm text-sky-800 hover:border-sky-500"
                  >
                    Open project
                  </Link>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
                  <StatusPill label={`${summary.activeCount} active`} className="border-emerald-300 bg-emerald-50 text-emerald-800" />
                  <StatusPill label={`${summary.withdrawnCount} withdrawn`} className="border-amber-300 bg-amber-50 text-amber-800" />
                  <StatusPill label={`${summary.outOfScopeCount} out of scope`} className="border-slate-300 bg-white text-slate-700" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </WorkspaceShell>
  );
}

export function ConsultantWorkspaceScoringPage({ companyId }: { companyId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !convexAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as
    | { email?: string | null; role?: string | null; isConsultant?: boolean; companyIds?: string[] }
    | undefined;
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const summaries = useQuery(api.access.listWorkspaceScoringSummary, isProtectedLoading ? "skip" : { companyId: companyId as any }) as
    | Array<{
      projectId: string;
      projectName: string;
      submittedVendors: number;
      totalVendors: number;
      completedScorerVendorPairs: number;
      totalScorerVendorPairs: number;
      deadlineMigrationRequired?: boolean;
      scorerHistoryMigrationRequired?: boolean;
      hasHistoryConflicts?: boolean;
    }>
    | undefined;

  if (isProtectedLoading || access === undefined || companies === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  const company = companies.find((item) => item._id === companyId) ?? companies[0];
  if (!company && !access.isConsultant) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Access denied.</div>;
  }

  return (
    <WorkspaceShell
      access={access}
      workspace={{
        id: companyId,
        slug: companyId,
        name: company?.name ?? "Workspace",
        isTestData: false,
        projects: [],
        people: [],
        vendors: [],
        requirements: [],
        scores: [],
      }}
      activeTab="scoring"
      breadcrumbs={[
        { label: "All workspaces", href: "/workspaces" },
        { label: company?.name ?? "Workspace", href: `/workspaces/${companyId}` },
        { label: "Scoring" },
      ]}
      role={access.isConsultant ? "consultant" : access.role === "company-admin" ? "company-admin" : "company-scorer"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Scoring progress by project</h2>
          <StatusPill label={`${summaries?.length ?? 0} projects`} className="border-slate-300 bg-white text-slate-700" />
        </div>

        {summaries === undefined ? (
          <p className="text-sm text-slate-600">Loading scoring summaries...</p>
        ) : summaries.length === 0 ? (
          <EmptyState title="No projects yet">
            <p>Projects appear here once they're created and you're part of them.</p>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {summaries.map((summary) => (
              <div key={summary.projectId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-slate-900">{summary.projectName}</h3>
                  <Link
                    href={`/workspaces/${companyId}/projects/${summary.projectId}`}
                    className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm text-sky-800 hover:border-sky-500"
                  >
                    Open project
                  </Link>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
                  <StatusPill label={`${summary.submittedVendors} / ${summary.totalVendors} vendors submitted`} className="border-emerald-300 bg-emerald-50 text-emerald-800" />
                  <StatusPill label={`${summary.completedScorerVendorPairs} / ${summary.totalScorerVendorPairs} scorer completions`} className="border-sky-300 bg-sky-50 text-sky-800" />
                </div>
                <VendorDeadlineNotice migrationRequired={summary.deadlineMigrationRequired} />
                <ScoringHistoryNotice migrationRequired={summary.scorerHistoryMigrationRequired} />
                {summary.hasHistoryConflicts ? (
                  <p role="alert" className="mt-3 text-sm text-amber-800">Some deadline or scoring records conflict and are excluded. Ask a workspace admin to resolve them.</p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </WorkspaceShell>
  );
}
