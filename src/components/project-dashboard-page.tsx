"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useAuth } from "@workos-inc/authkit-nextjs/components";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  CollapsibleSection,
  StatusPill,
  getVendorLifecycleLabel,
  priorityLabel,
  priorityPillClassName,
  requirementTypeLabel,
  requirementTypePillClassName,
} from "./workspace-ui";
import { WorkspaceShell } from "./workspace-shell";
import { mustWarning } from "../lib/mustWarning";
import { formatMoney, parseMoneyInput, type CostCurrency } from "../lib/money";
import { friendlyErrorMessage } from "../lib/errorMessage";

// Chart colours: validated for contrast and colour-blind separation; both stay above 3:1 on the light theme too.
const REQUIREMENTS_COLOUR = "#0284c7"; // sky-600
const NFR_COLOUR = "#059669"; // emerald-600

type Basis = "scorers" | "vendorSelf";

function formatTotal(value: number) {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatDate(timestamp: number | null | undefined) {
  return typeof timestamp === "number" ? new Date(timestamp).toLocaleDateString() : "Not set";
}

/** Dashboard sections fold down to their title (closed by default), like the project page. */
function Panel({ title, subtitle, defaultOpen = false, highlight = false, children }: { title: string; subtitle?: React.ReactNode; defaultOpen?: boolean; highlight?: boolean; children: React.ReactNode }) {
  return <CollapsibleSection title={title} subtitle={subtitle} defaultOpen={defaultOpen} highlight={highlight}>{children}</CollapsibleSection>;
}

/** "184 / 230 (80%)": the leading total against the range (the total if every requirement were Met). */
export function leaderScoreText(total: number, maximum: number) {
  const percent = maximum > 0 ? Math.round((total / maximum) * 100) : 0;
  return `${formatTotal(total)} / ${formatTotal(maximum)} (${percent}%)`;
}

type CommercialRow = {
  vendorId: string;
  vendorName: string;
  oneOffCost: number | null;
  annualCost: number | null;
  periodTotal: number | null;
  notes: string;
  updatedByDisplayName: string | null;
  updatedAt: number | null;
};

export type CommercialData = {
  currency: CostCurrency;
  periodYears: number;
  vendors: CommercialRow[];
  cheapestVendorIds: string[];
};

function CommercialCostEditor({ projectId, row, currency, onDone }: { projectId: string; row: CommercialRow; currency: CostCurrency; onDone: () => void }) {
  const setVendorCosts = useMutation(api.commercial.setVendorCosts);
  const clearVendorCosts = useMutation(api.commercial.clearVendorCosts);
  const [oneOff, setOneOff] = useState(row.oneOffCost === null ? "" : String(row.oneOffCost));
  const [annual, setAnnual] = useState(row.annualCost === null ? "" : String(row.annualCost));
  const [notes, setNotes] = useState(row.notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const symbol = currency === "EUR" ? "€" : "£";

  const save = async () => {
    const oneOffValue = parseMoneyInput(oneOff);
    const annualValue = parseMoneyInput(annual);
    if (oneOffValue === null || annualValue === null) {
      setError("Enter both costs as amounts, for example 12500 or 12,500.50. Use 0 if there is no cost.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setVendorCosts({ projectId: projectId as any, vendorId: row.vendorId as any, oneOffCost: oneOffValue, annualCost: annualValue, notes: notes.trim() || undefined });
      onDone();
    } catch (caught) {
      setError(friendlyErrorMessage(caught, "Unable to save these costs."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await clearVendorCosts({ projectId: projectId as any, vendorId: row.vendorId as any });
      onDone();
    } catch (caught) {
      setError(friendlyErrorMessage(caught, "Unable to remove these costs."));
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600";
  return (
    <div className="mt-2 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-2">
      <label className="text-sm text-slate-700">
        <span className="mb-1 block">One-off cost ({symbol})</span>
        <input inputMode="decimal" value={oneOff} onChange={(event) => setOneOff(event.target.value)} className={input} placeholder="For example 25000" />
      </label>
      <label className="text-sm text-slate-700">
        <span className="mb-1 block">Annual cost ({symbol})</span>
        <input inputMode="decimal" value={annual} onChange={(event) => setAnnual(event.target.value)} className={input} placeholder="For example 12000" />
      </label>
      <label className="text-sm text-slate-700 md:col-span-2">
        <span className="mb-1 block">Notes (optional): contract terms, what's included, assumptions</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} className={input} />
      </label>
      {error ? <p role="alert" className="text-sm text-rose-700 md:col-span-2">{error}</p> : null}
      <div className="flex flex-wrap gap-2 md:col-span-2">
        <button type="button" onClick={() => void save()} disabled={busy} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Save costs</button>
        <button type="button" onClick={onDone} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">Cancel</button>
        {row.periodTotal !== null ? (
          <button type="button" onClick={() => void remove()} disabled={busy} className="rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60">Remove costs</button>
        ) : null}
      </div>
    </div>
  );
}

/** Each vendor's costs over the project's comparison period, beside (never added into) the fit score. */
export function CommercialPanel({ projectId, commercial, fitCombinedByVendor }: { projectId: string; commercial: CommercialData; fitCombinedByVendor: Map<string, number> }) {
  const updateSettings = useMutation(api.commercial.updateCommercialSettings);
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [currency, setCurrency] = useState<CostCurrency>(commercial.currency);
  const [years, setYears] = useState(String(commercial.periodYears));
  const [settingsNotice, setSettingsNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  useEffect(() => { setCurrency(commercial.currency); }, [commercial.currency]);
  useEffect(() => { setYears(String(commercial.periodYears)); }, [commercial.periodYears]);

  const saveSettings = async () => {
    const yearsValue = Number(years);
    if (!Number.isInteger(yearsValue) || yearsValue < 1 || yearsValue > 10) {
      setSettingsNotice({ kind: "error", message: "The comparison period must be a whole number of years from 1 to 10." });
      return;
    }
    try {
      await updateSettings({ projectId: projectId as any, costCurrency: currency, costPeriodYears: yearsValue });
      setSettingsNotice({ kind: "success", message: "Commercial settings saved." });
    } catch (caught) {
      setSettingsNotice({ kind: "error", message: friendlyErrorMessage(caught, "Unable to save the commercial settings.") });
    }
  };

  const periodLabel = `${commercial.periodYears}-year total`;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <label className="text-sm text-slate-700">
          <span className="mb-1 block">Currency</span>
          <select value={currency} onChange={(event) => setCurrency(event.target.value as CostCurrency)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900">
            <option value="GBP">£ Pounds</option>
            <option value="EUR">€ Euros</option>
          </select>
        </label>
        <label className="text-sm text-slate-700">
          <span className="mb-1 block">Comparison period (years)</span>
          <input type="number" min={1} max={10} step={1} value={years} onChange={(event) => setYears(event.target.value)} className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900" />
        </label>
        <button type="button" onClick={() => void saveSettings()} className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500">Save settings</button>
        {settingsNotice ? <p role={settingsNotice.kind === "error" ? "alert" : "status"} className={`text-sm ${settingsNotice.kind === "error" ? "text-rose-700" : "text-emerald-800"}`}>{settingsNotice.message}</p> : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[13px] text-slate-600">
            <tr>
              <th className="py-2 pr-3">Vendor</th>
              <th className="py-2 pr-3 text-right">One-off</th>
              <th className="py-2 pr-3 text-right">Annual</th>
              <th className="py-2 pr-3 text-right">{periodLabel}</th>
              <th className="py-2 pr-3 text-right">Fit score</th>
              <th className="py-2 pr-3">Notes</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {commercial.vendors.map((row) => {
              const isCheapest = commercial.cheapestVendorIds.includes(row.vendorId);
              return (
                <tr key={row.vendorId} className={`border-t border-slate-200 align-top ${isCheapest ? "bg-emerald-50" : ""}`}>
                  <td className="py-3 pr-3 font-medium text-slate-900">
                    {row.vendorName}
                    {isCheapest ? <span className="ml-2 text-[13px] text-emerald-800">Lowest {periodLabel}{commercial.cheapestVendorIds.length > 1 ? " (tie)" : ""}</span> : null}
                    {editingVendorId === row.vendorId ? (
                      <CommercialCostEditor projectId={projectId} row={row} currency={commercial.currency} onDone={() => setEditingVendorId(null)} />
                    ) : null}
                  </td>
                  <td className="py-3 pr-3 text-right text-slate-700">{formatMoney(row.oneOffCost, commercial.currency)}</td>
                  <td className="py-3 pr-3 text-right text-slate-700">{formatMoney(row.annualCost, commercial.currency)}</td>
                  <td className="py-3 pr-3 text-right font-semibold text-slate-900">{formatMoney(row.periodTotal, commercial.currency)}</td>
                  <td className="py-3 pr-3 text-right text-slate-700">{formatTotal(fitCombinedByVendor.get(row.vendorId) ?? 0)}</td>
                  <td className="py-3 pr-3 text-[13px] text-slate-600">{row.notes || "-"}</td>
                  <td className="py-3 text-right">
                    {editingVendorId === row.vendorId ? null : (
                      <button type="button" onClick={() => setEditingVendorId(row.vendorId)} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400">
                        {row.periodTotal === null ? "Enter costs" : "Edit"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-slate-600">
        {periodLabel} = one-off + annual × {commercial.periodYears}. Costs are shown beside the fit score and are never added into it.
      </p>
    </div>
  );
}

export function ProjectDashboardPage({ companyId, projectId }: { companyId: string; projectId: string }) {
  const { user, loading: workosLoading } = useAuth();
  const { isLoading: convexLoading, isAuthenticated } = useConvexAuth();
  const isProtectedLoading = workosLoading || convexLoading || !user || !isAuthenticated;
  const access = useQuery(api.access.getCurrentUserAccess, isProtectedLoading ? "skip" : {}) as any;
  const vendorContact = useQuery(api.access.getWorkspaceVendorContact, isProtectedLoading ? "skip" : { companyId: companyId as Id<"companies"> });
  const companies = useQuery(api.access.listAccessibleCompanies, isProtectedLoading ? "skip" : {}) as Array<{ _id: string; name: string }> | undefined;
  const company = companies?.find((item) => item._id === companyId);
  const canView = vendorContact === null && Boolean(company) && Boolean(access && (access.isConsultant || access.role === "company-admin"));
  const dashboard = useQuery(api.dashboard.getProjectDashboard, canView ? { projectId: projectId as Id<"projects"> } : "skip");
  const [basis, setBasis] = useState<Basis>("scorers");

  if (isProtectedLoading || access === undefined || vendorContact === undefined || companies === undefined) {
    return <div className="min-h-screen bg-slate-100 p-6 text-slate-700">Checking access…</div>;
  }

  if (!canView || !company) {
    return (
      <div className="min-h-screen bg-slate-100 p-6 text-slate-700">
        <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <h1 className="text-xl font-semibold text-slate-900">No access to this dashboard</h1>
          <p className="mt-2 text-sm text-slate-600">Only consultants and company admins can view project dashboards.</p>
          <Link href="/workspaces" className="mt-4 inline-block text-sm text-sky-700 hover:text-sky-900">Go to my workspaces</Link>
        </div>
      </div>
    );
  }

  const projectHref = `/workspaces/${companyId}/projects/${projectId}`;
  const breadcrumbs = [
    ...(access.isConsultant ? [{ label: "All workspaces", href: "/workspaces" }] : []),
    { label: company.name, href: `/workspaces/${companyId}` },
    { label: "Projects", href: `/workspaces/${companyId}/projects` },
    { label: dashboard?.projectName ?? "Project", href: projectHref },
    { label: "Dashboard" },
  ];

  const shell = (children: React.ReactNode) => (
    <WorkspaceShell
      access={access}
      workspace={{ id: companyId, slug: companyId, name: company.name, isTestData: false, projects: [], people: [], vendors: [], requirements: [], scores: [] }}
      activeTab="projects"
      breadcrumbs={breadcrumbs}
      role={access.isConsultant ? "consultant" : "company-admin"}
      userEmail={access.email ?? user?.email ?? "Unknown"}
      serverRole={access.isConsultant ? "vs-consultant" : access.role ?? "none"}
      serverLookupId={access.subject ?? access.tokenIdentifier ?? "unknown"}
      showConsultantLinks={Boolean(access.isConsultant)}
    >
      {children}
    </WorkspaceShell>
  );

  if (dashboard === undefined) {
    return shell(<p className="text-sm text-slate-600">Loading dashboard…</p>);
  }

  const now = Date.now();
  const vendors = dashboard.vendors;
  const leader = dashboard.leader[basis];
  const leaderNames = leader.vendorIds.map((id) => vendors.find((row) => row.vendorId === id)?.vendorName ?? "Unknown vendor");
  const leaderVendor = vendors.find((row) => leader.vendorIds.includes(row.vendorId));
  const leaderTotal = leaderVendor ? (basis === "scorers" ? leaderVendor.totals.scorers.combined : leaderVendor.totals.vendorSelf.combined) : 0;
  const totalsFor = (row: (typeof vendors)[number]) => (basis === "scorers" ? row.totals.scorers : row.totals.vendorSelf);
  const range = dashboard.maximum;
  // Bars are drawn against the range, so a full-width bar means every requirement Met.
  const maxCombined = Math.max(1, range.combined, ...vendors.map((row) => totalsFor(row).combined));
  // Only shortlisted vendors are scored, and a scorer with a declared conflict isn't expected to score that vendor.
  const scoredVendors = dashboard.selectionStage === "rfp" ? [] : vendors.filter((vendor) => vendor.shortlisted !== false);
  const incompletePairs = scoredVendors.flatMap((vendor) => vendor.scorerProgress
    .filter((scorer) => !scorer.completed && !scorer.conflicted)
    .map((scorer) => ({ vendorName: vendor.vendorName, ...scorer })));
  const vendorsNotSubmitted = vendors.filter((vendor) => vendor.submission.status !== "submitted");
  const departments = new Map<string, Array<{ name: string; vendorName: string; answered: number; total: number; completed: boolean; conflicted: boolean }>>();
  for (const vendor of scoredVendors) {
    for (const scorer of vendor.scorerProgress) {
      const key = scorer.departmentName ?? "No department";
      const list = departments.get(key) ?? [];
      list.push({ name: scorer.name, vendorName: vendor.vendorName, answered: scorer.answered, total: scorer.total, completed: scorer.completed, conflicted: Boolean(scorer.conflicted) });
      departments.set(key, list);
    }
  }
  const dataNotice = dashboard.migrationRequired || dashboard.scorerHistoryMigrationRequired
    ? "Some older scoring history still needs migrating, so totals and the leading vendor are hidden until an admin runs the migration."
    : dashboard.hasDataConflicts
      ? "Some vendors have conflicting records. Those answers are left out of the totals and no leading vendor is shown until they're resolved."
      : null;

  return shell(
    <>
      <Panel
        title={dashboard.projectName}
        subtitle={`Project dashboard · ${dashboard.selectionStage === "rfp" ? "RFP stage (scoring not open yet)" : "Demos stage"} · ${vendors.length} vendor${vendors.length === 1 ? "" : "s"} · ${dashboard.assignedScorerCount} scorer${dashboard.assignedScorerCount === 1 ? "" : "s"} · scorer deadline ${formatDate(dashboard.scorerDeadlineAt)}`}
        defaultOpen
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-slate-600">Show totals from:</p>
          <div role="group" aria-label="Score basis" className="flex rounded-xl border border-slate-300 bg-white p-1 text-sm">
            {([["scorers", "Scorers' scores"], ["vendorSelf", "Vendor self-scores"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={basis === value}
                onClick={() => setBasis(value)}
                className={`rounded-lg px-3 py-1.5 ${basis === value ? "bg-sky-700 text-white" : "text-slate-600 hover:text-slate-900"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {basis === "vendorSelf" ? (
          <p className="mt-3 text-[13px] text-amber-800">Vendor self-scores are what each vendor claimed. They're for comparison only; the official totals use your scorers' scores.</p>
        ) : null}
        {dataNotice ? <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{dataNotice}</p> : null}
      </Panel>

      <Panel
        title="Leading vendor"
        highlight
        defaultOpen
        subtitle={leaderNames.length === 0
          ? "No leading vendor yet"
          : `${leaderNames.join(" and ")} · ${leaderScoreText(leaderTotal, dashboard.maximum.combined)}${leader.isProvisional ? " · provisional" : ""}`}
      >
        {leaderNames.length === 0 ? (
          <p className="text-lg text-slate-600">No leading vendor yet. {vendors.length === 0 ? "No vendors are assigned." : "Nothing has been scored yet."}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-2xl font-semibold text-slate-900">{leaderNames.join(" and ")}</p>
              {leader.isTie ? <StatusPill label="Tie" className="border-amber-300 bg-amber-50 text-amber-800" /> : null}
              {leader.isProvisional
                ? <StatusPill label="Provisional" className="border-amber-300 bg-amber-50 text-amber-800" />
                : <StatusPill label="All scoring complete" className="border-emerald-300 bg-emerald-50 text-emerald-800" />}
            </div>
            <p className="mt-2 text-lg text-slate-900">
              <span className="font-semibold">{leaderScoreText(leaderTotal, dashboard.maximum.combined)}</span>
              <span className="ml-2 text-sm text-slate-600">combined score out of the range (every requirement Met)</span>
            </p>
            {leader.isProvisional ? <p className="mt-2 text-sm text-slate-600">Provisional until every scorer has completed every vendor.</p> : null}
          </>
        )}
      </Panel>

      <Panel title="Vendor totals" subtitle={dashboard.scoringScale === "three-point"
        ? "Weighted total = priority (Must 9, Should 3, Could 1) × the average of the scorers' values (Met 1, Partly met 0.5, Not met 0), or the agreed verdict on a split. Out of scope and withdrawn requirements are excluded."
        : "Weighted total = priority (Must 9, Should 3, Could 1) × verdict (Met = 1, Not met = 0), or the agreed verdict on a split. Out of scope and withdrawn requirements are excluded."}>
        {vendors.length === 0 ? <p className="text-sm text-slate-600">No vendors are assigned to this project yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-[13px] uppercase tracking-[0.12em] text-slate-600">
                <tr>
                  <th className="py-2 pr-3">Vendor</th>
                  <th className="py-2 pr-3 text-right">Requirements</th>
                  <th className="py-2 pr-3 text-right">NFRs</th>
                  <th className="py-2 pr-3 text-right">Combined</th>
                  <th className="py-2 pr-3 text-right">Must</th>
                  <th className="py-2 pr-3 text-right">Should</th>
                  <th className="py-2 pr-3 text-right">Could</th>
                  <th className="py-2 pr-3">Scoring coverage</th>
                  <th className="py-2">Vendor status</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((vendor) => {
                  const totals = totalsFor(vendor);
                  const isLeader = leader.vendorIds.includes(vendor.vendorId);
                  const coverage = vendor.totals.coverage;
                  const closed = typeof vendor.submission.deadlineAt === "number" && vendor.submission.deadlineAt <= now;
                  return (
                    <tr key={vendor.vendorId} className={`border-t border-slate-200 ${isLeader ? "bg-sky-50" : ""}`}>
                      <td className="py-3 pr-3 font-medium text-slate-900">
                        {vendor.vendorName}{isLeader ? <span className="ml-2 text-[13px] text-sky-700">Leader</span> : null}
                        {vendor.shortlisted === false ? <span className="ml-2 rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[13px] font-normal text-slate-600">Not shortlisted</span> : null}
                        {basis === "scorers" && mustWarning(vendor.totals.mustCheck) ? (
                          <span className="mt-1 block text-[13px] font-semibold text-rose-800">⚠ {mustWarning(vendor.totals.mustCheck)}</span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3 text-right text-slate-700">{formatTotal(totals.requirements)}</td>
                      <td className="py-3 pr-3 text-right text-slate-700">{formatTotal(totals.nfr)}</td>
                      <td className="py-3 pr-3 text-right font-semibold text-slate-900">{formatTotal(totals.combined)}</td>
                      <td className="py-3 pr-3 text-right text-slate-600">{formatTotal(totals.must)}</td>
                      <td className="py-3 pr-3 text-right text-slate-600">{formatTotal(totals.should)}</td>
                      <td className="py-3 pr-3 text-right text-slate-600">{formatTotal(totals.could)}</td>
                      <td className="py-3 pr-3 text-[13px] text-slate-600">
                        {basis === "scorers"
                          ? `${coverage.fullyScored} of ${coverage.scorableRequirements} by all scorers · ${coverage.partlyScored} partly · ${coverage.unscored} unscored`
                          : `${coverage.vendorAnswered} of ${coverage.scorableRequirements} answered`}
                        {basis === "scorers" && (coverage.splitUnresolved ?? 0) > 0 ? (
                          <span className="mt-1 block font-medium text-amber-800">{coverage.splitUnresolved} split: {coverage.splitUnresolved === 1 ? "needs" : "need"} an agreed verdict</span>
                        ) : null}
                        {basis === "scorers" && (coverage.agreed ?? 0) > 0 ? (
                          <span className="mt-1 block text-emerald-800">{coverage.agreed} decided by agreed verdict</span>
                        ) : null}
                      </td>
                      <td className="py-3 text-[13px] text-slate-600">
                        <StatusPill label={getVendorLifecycleLabel({ status: vendor.submission.status, deadlineLocked: closed })} />
                        <span className="ml-2">{vendor.submission.submittedAt ? `Submitted ${formatDate(vendor.submission.submittedAt)}` : `Due ${formatDate(vendor.submission.deadlineAt)}`}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {vendors.length > 0 && dashboard.commercial ? (
        <Panel
          title="Commercial comparison"
          subtitle={`Costs over ${dashboard.commercial.periodYears} years, beside the fit score${dashboard.commercial.vendors.some((row: CommercialRow) => row.periodTotal === null) ? ": some vendors' costs not entered yet" : ""}`}
        >
          <CommercialPanel
            projectId={projectId}
            commercial={dashboard.commercial as CommercialData}
            fitCombinedByVendor={new Map(vendors.map((vendor) => [vendor.vendorId as string, vendor.totals.scorers.combined]))}
          />
        </Panel>
      ) : null}

      {vendors.length > 0 ? (
        <Panel title="Vendor comparison" subtitle={basis === "scorers" ? "Combined weighted totals from scorers' scores" : "Combined weighted totals from vendor self-scores"}>
          <div className="mb-3 flex gap-4 text-[13px] text-slate-600">
            <span className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: REQUIREMENTS_COLOUR }} />Requirements</span>
            <span className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: NFR_COLOUR }} />NFRs</span>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 border-b border-slate-200 pb-3 text-sm">
              <span className="truncate font-medium text-slate-700" title="Range: the totals if every requirement were Met">Range (all Met)</span>
              <div className="flex h-4 gap-[2px]" title={`Range: Requirements ${formatTotal(range.requirements)}, NFRs ${formatTotal(range.nfr)}, total ${formatTotal(range.combined)}`}>
                {range.requirements > 0 ? <div className="h-full rounded-l-[4px]" style={{ width: `${(range.requirements / maxCombined) * 100}%`, background: REQUIREMENTS_COLOUR }} /> : null}
                {range.nfr > 0 ? <div className="h-full rounded-r-[4px]" style={{ width: `${(range.nfr / maxCombined) * 100}%`, background: NFR_COLOUR }} /> : null}
              </div>
              <span className="w-14 text-right font-semibold text-slate-900">{formatTotal(range.combined)}</span>
              <span className="col-span-3 -mt-2 text-[13px] text-slate-600">
                Requirements {formatTotal(range.requirements)} · NFRs {formatTotal(range.nfr)} · Total {formatTotal(range.combined)}
              </span>
            </div>
            {vendors.map((vendor) => {
              const totals = totalsFor(vendor);
              return (
                <div key={vendor.vendorId} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate text-slate-700" title={vendor.vendorName}>{vendor.vendorName}</span>
                  <div className="flex h-4 gap-[2px]" title={`${vendor.vendorName}: Requirements ${formatTotal(totals.requirements)}, NFRs ${formatTotal(totals.nfr)}`}>
                    {totals.requirements > 0 ? <div className="h-full rounded-l-[4px]" style={{ width: `${(totals.requirements / maxCombined) * 100}%`, background: REQUIREMENTS_COLOUR }} /> : null}
                    {totals.nfr > 0 ? <div className="h-full rounded-r-[4px]" style={{ width: `${(totals.nfr / maxCombined) * 100}%`, background: NFR_COLOUR }} /> : null}
                  </div>
                  <span className="w-14 text-right font-medium text-slate-900">{formatTotal(totals.combined)}</span>
                </div>
              );
            })}
          </div>
        </Panel>
      ) : null}

      <Panel title="What needs action" subtitle={incompletePairs.length + vendorsNotSubmitted.length === 0 ? "Nothing outstanding" : `${incompletePairs.length + vendorsNotSubmitted.length} item${incompletePairs.length + vendorsNotSubmitted.length === 1 ? "" : "s"} outstanding`}>
        {incompletePairs.length === 0 && vendorsNotSubmitted.length === 0 ? (
          <p className="text-sm text-emerald-800">Nothing outstanding. Every vendor has submitted and every scorer has completed every vendor.</p>
        ) : (
          <ul className="space-y-2 text-sm text-slate-600">
            {vendorsNotSubmitted.map((vendor) => (
              <li key={`v-${vendor.vendorId}`}>{vendor.vendorName} hasn't submitted their responses yet (due {formatDate(vendor.submission.deadlineAt)}).</li>
            ))}
            {incompletePairs.map((item) => (
              <li key={`s-${item.vendorName}-${item.userId}`}>{item.name}{item.departmentName ? ` (${item.departmentName})` : ""} hasn't completed {item.vendorName}: {item.answered} of {item.total} scored.</li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Unscored requirements" subtitle={`Requirements no scorer has scored yet, per vendor: ${vendors.reduce((sum, vendor) => sum + vendor.unscoredRequirements.length, 0)} in total`}>
        {vendors.every((vendor) => vendor.unscoredRequirements.length === 0) ? (
          <p className="text-sm text-slate-600">Every requirement has at least one scorer's score for every vendor.</p>
        ) : (
          <div className="space-y-2">
            {vendors.filter((vendor) => vendor.unscoredRequirements.length > 0).map((vendor) => (
              <details key={vendor.vendorId} className="rounded-xl border border-slate-200 bg-white p-3">
                <summary className="cursor-pointer text-sm text-slate-900">{vendor.vendorName}: {vendor.unscoredRequirements.length} unscored</summary>
                <ul className="mt-3 space-y-2">
                  {vendor.unscoredRequirements.map((requirement) => (
                    <li key={requirement.requirementId} className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                      <span className="font-mono text-[13px] text-slate-600">{requirement.requirementId}</span>
                      <StatusPill label={requirementTypeLabel(requirement.type)} className={requirementTypePillClassName(requirement.type)} />
                      <StatusPill label={priorityLabel(requirement.priority)} className={priorityPillClassName(requirement.priority)} />
                      <span>{requirement.text}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Scorer progress by department" subtitle="Grouped by each scorer's current department.">
        {departments.size === 0 ? <p className="text-sm text-slate-600">No scorers are assigned to this project yet.</p> : (
          <div className="space-y-4">
            {[...departments.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([department, rows]) => (
              <div key={department}>
                <h4 className="text-sm font-semibold text-slate-900">{department}</h4>
                <ul className="mt-2 space-y-1 text-sm text-slate-600">
                  {rows.map((row) => (
                    <li key={`${row.name}-${row.vendorName}`} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-2">
                      <span>{row.name} · {row.vendorName}</span>
                      <span className={row.conflicted ? "text-slate-500" : row.completed ? "text-emerald-800" : "text-slate-600"}>{row.conflicted ? "Conflict declared: not scoring" : row.completed ? "Completed" : `${row.answered} of ${row.total} scored`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link href={`${projectHref}/report`} className="rounded-xl bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">Sign-off report (Excel / PDF)</Link>
        <Link href={projectHref} className="text-sky-700 hover:text-sky-900">Back to project</Link>
      </div>
    </>,
  );
}
