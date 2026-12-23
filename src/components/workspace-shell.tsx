"use client";

// The frame every workspace screen sits in: side menu, fixed top bar with tabs, breadcrumbs. Moved out of consultant-workspace-pages.tsx (step 9 tidy-up).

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
import { useConfirmDialog } from "./confirm-dialog";
import { SignedInPanel } from "./signed-in-panel";
import { WorkspaceBrandingPanel } from "./workspace-branding-panel";

export type WorkspaceShellWorkspace = {
  id: string;
  slug: string;
  name: string;
  isTestData: boolean;
  projects: Array<{ id: string; name: string; vendorCount: number; scorerCount: number; status: string }>;
  people: Array<{ id: string; name: string }>;
  vendors: Array<{ id: string; name: string }>;
  requirements: Array<{ id: string; title: string }>;
  scores: Array<{ scorer: string; vendor: string; score: number; status: string }>;
};

export type WorkspaceRole = "consultant" | "company-admin" | "company-scorer" | "vendor";
export type CompanyId = Id<"companies">;

export type WorkspaceBreadcrumb = { label: string; href?: string };


export function LongValue({ value, wrap = false, className = "" }: { value: string; wrap?: boolean; className?: string }) {
  const wrapClass = wrap ? "break-all" : "truncate";
  return (
    <span title={value} className={`block min-w-0 ${wrapClass} ${className}`}>
      {value}
    </span>
  );
}

export function StatCard({ label, value, helper }: { label: string; value: string; helper: string }) {
  const wrapValue = value.length > 40;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">{label}</p>
      <div className="mt-3 min-w-0">
        <LongValue value={value} wrap={wrapValue} className="text-base font-semibold text-slate-900 sm:text-lg" />
      </div>
      <p className="mt-1 text-[13px] text-slate-600 sm:text-sm">{helper}</p>
    </div>
  );
}

export function WorkspaceBreadcrumbs({ items }: { items: WorkspaceBreadcrumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-[13px] text-slate-600">
      {items.map((item, index) => (
        <div key={`${item.label}-${index}`} className="flex items-center gap-2">
          {index > 0 ? <span className="text-slate-600">›</span> : null}
          {item.href ? (
            <Link href={item.href} className="transition hover:text-slate-900">
              {item.label}
            </Link>
          ) : (
            <span className="text-slate-600">{item.label}</span>
          )}
        </div>
      ))}
    </nav>
  );
}

export function WorkspaceShell({
  workspace,
  activeTab,
  breadcrumbs,
  role = "consultant",
  userEmail,
  serverRole,
  serverLookupId,
  showConsultantLinks = true,
  access,
  children,
}: {
  workspace: WorkspaceShellWorkspace;
  activeTab: "overview" | "projects" | "people" | "departments" | "vendors" | "requirements" | "scoring";
  breadcrumbs?: WorkspaceBreadcrumb[];
  role?: WorkspaceRole;
  userEmail?: string | null;
  serverRole?: string | null;
  serverLookupId?: string | null;
  showConsultantLinks?: boolean;
  access?: any;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const tabsByRole: Record<WorkspaceRole, Array<{ key: string; label: string; href: string }>> = {
    consultant: [
      { key: "overview", label: "Overview", href: `/workspaces/${workspace.slug}` },
      { key: "projects", label: "Projects", href: `/workspaces/${workspace.slug}/projects` },
      { key: "people", label: "People", href: `/workspaces/${workspace.slug}/people` },
      { key: "departments", label: "Departments", href: `/workspaces/${workspace.slug}/departments` },
      { key: "vendors", label: "Vendors", href: `/workspaces/${workspace.slug}/vendors` },
      { key: "requirements", label: "Requirements", href: `/workspaces/${workspace.slug}/requirements` },
      { key: "scoring", label: "Scoring", href: `/workspaces/${workspace.slug}/scoring` },
    ],
    "company-admin": [
      { key: "overview", label: "Overview", href: `/workspaces/${workspace.slug}` },
      { key: "projects", label: "Projects", href: `/workspaces/${workspace.slug}/projects` },
      { key: "people", label: "People", href: `/workspaces/${workspace.slug}/people` },
      { key: "departments", label: "Departments", href: `/workspaces/${workspace.slug}/departments` },
      { key: "vendors", label: "Vendors", href: `/workspaces/${workspace.slug}/vendors` },
    ],
    "company-scorer": [{ key: "overview", label: "Overview", href: `/workspaces/${workspace.slug}` }],
    vendor: [
      { key: "overview", label: "My projects", href: `/workspaces/${workspace.slug}` },
    ],
  };

  const tabs = tabsByRole[role ?? "consultant"] ?? tabsByRole.consultant;
  const brand = (access?.branding as Array<{ companyId: string; brandName: string | null; logoUrl: string | null }> | undefined)
    ?.find((item) => item.companyId === workspace.id);
  const roleLabel =
    role === "consultant" ? "VS Consultant" : role === "company-admin" ? "Company admin" : role === "company-scorer" ? "Company scorer" : "Vendor";
  const isVendorShell = role === "vendor";
  const sanitizedBreadcrumbs = isVendorShell || role !== "consultant"
    ? (breadcrumbs ?? []).filter((item) => item.label !== "All workspaces")
    : breadcrumbs;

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
            <h2 className="text-xl font-semibold text-slate-900">{role === "consultant" ? "Workspace directory" : role === "vendor" ? "Vendor navigation" : "Workspace navigation"}</h2>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[13px] text-slate-600 lg:hidden"
            >
              Close
            </button>
          </div>
        </div>

        {/* Menu order for every role: actions/links first, then Signed in, then Company; add new boxes below. */}
        <div className="space-y-6">

        {role === "consultant" && showConsultantLinks ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-600">Workspace actions</p>
            <div className="mt-3 space-y-2 text-sm text-slate-600">
              <Link href="/workspaces" className="block rounded-xl border border-slate-300 bg-white px-3 py-2 hover:border-slate-400">
                All workspaces
              </Link>
              <Link href="/workspaces/activity" className="block rounded-xl border border-slate-300 bg-white px-3 py-2 hover:border-slate-400">
                Activity log
              </Link>
              <Link
                href={`/workspaces/${workspace.slug}/import`}
                className="block rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sky-800 hover:border-sky-500"
              >
                Bulk data import
              </Link>
              <button type="button" className="w-full rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800">
                Add company workspace
              </button>
            </div>
          </div>
        ) : null}

        {role === "vendor" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-600">Vendor links</p>
            <div className="mt-3 space-y-2 text-sm text-slate-600">
              <Link href="/workspaces" className="block rounded-xl border border-slate-300 bg-white px-3 py-2 hover:border-slate-400">
                My workspaces
              </Link>
            </div>
          </div>
        ) : null}
        <SignedInPanel access={access} companyId={workspace.id} fallbackEmail={userEmail} roleLabel={roleLabel} />
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-600">Company</p>
          <div className="mt-3 space-y-2">
            <Link href={`/workspaces/${workspace.slug}`} className="block rounded-xl border border-sky-600 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500">
              <span className="block truncate" title={workspace.name}>{workspace.name}</span>
            </Link>
          </div>
        </div>
        </div>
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
              {sanitizedBreadcrumbs && sanitizedBreadcrumbs.length > 0 ? <WorkspaceBreadcrumbs items={sanitizedBreadcrumbs} /> : null}
              <div className="flex items-center gap-3">
                {brand?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={brand.logoUrl} alt={`${brand.brandName ?? workspace.name} logo`} className="h-12 max-w-[160px] shrink-0 rounded bg-white object-contain p-1" />
                ) : null}
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-600">Workspace landing</p>
                  <h1 className="mt-2 truncate text-2xl font-semibold text-slate-900" title={brand?.brandName ?? workspace.name}>{brand?.brandName ?? workspace.name}</h1>
                </div>
                {workspace.isTestData ? <StatusPill label="TEST" className="border-rose-300 bg-rose-50 text-rose-800" /> : null}
              </div>
            </div>
            <div className="flex w-full justify-start xl:w-auto xl:justify-end xl:ml-auto">
              <div className="flex flex-wrap items-center gap-2"><ThemeToggle /><SignOutButton /></div>
            </div>
          </div>
          {/* The section tabs live inside the fixed top bar so they stay visible while scrolling. */}
          {tabs.length > 0 ? (
            <nav aria-label="Workspace sections" className="-mx-1 mt-4 overflow-x-auto px-1">
              <div className="flex gap-2 md:flex-wrap">
                {tabs.map((tab) => (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    aria-current={activeTab === tab.key ? "page" : undefined}
                    className={`shrink-0 whitespace-nowrap rounded-xl border px-3 py-2 text-sm capitalize ${activeTab === tab.key ? "border-sky-600 bg-sky-50 text-sky-800" : "border-slate-300 bg-white text-slate-600 hover:border-slate-400"}`}
                  >
                    {tab.label}
                    {tab.key === "overview" ? <TodoCountBadge companyId={workspace.id} /> : null}
                  </Link>
                ))}
              </div>
            </nav>
          ) : null}
        </header>

        <div className="space-y-6 p-6">
          {children}
        </div>
      </main>
    </div>
  );
}
