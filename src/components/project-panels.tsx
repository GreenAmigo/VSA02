"use client";

// Panels used on the project page: editing, scoring settings, vendor responses, scorer scoring, agreed verdicts. Moved out of consultant-workspace-pages.tsx (step 9 tidy-up).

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
import { useConfirmDialog } from "./confirm-dialog";
import { SignedInPanel } from "./signed-in-panel";
import { WorkspaceBrandingPanel } from "./workspace-branding-panel";

export type ProjectDetailProject = {
  _id: string;
  companyId: string;
  name: string;
  description?: string | null;
  vendorDeadline?: number | null;
  scorerDeadline?: number | null;
  scorerCanSeePeerScores?: boolean;
  scoringScale?: "met-not-met" | "three-point";
  selectionStage?: "rfp" | "demos";
  status: "draft" | "active";
  isArchived?: boolean;
  createdAt?: number;
};

export function ProjectEditPanel({ companyId, projectId, project }: { companyId: string; projectId: string; project: ProjectDetailProject }) {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const updateProject = useMutation(api.admin.updateProject);
  const archiveProject = useMutation(api.admin.archiveProject);
  const restoreProject = useMutation(api.admin.restoreProject);
  const [projectNotice, setProjectNotice] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState({
    name: "",
    description: "",
    vendorDeadline: "",
    scorerDeadline: "",
    scorerCanSeePeerScores: false,
  });

  useEffect(() => {
    setProjectDraft({
      name: project.name,
      description: project.description ?? "",
      vendorDeadline: toDateInputValue(project.vendorDeadline),
      scorerDeadline: toDateInputValue(project.scorerDeadline),
      scorerCanSeePeerScores: Boolean(project.scorerCanSeePeerScores),
    });
  }, [project.name, project.description, project.vendorDeadline, project.scorerDeadline, project.scorerCanSeePeerScores]);

  const handleSaveProject = async () => {
    const trimmedName = projectDraft.name.trim();
    const vendorDeadline = fromDateInputValue(projectDraft.vendorDeadline);
    const scorerDeadline = fromDateInputValue(projectDraft.scorerDeadline);

    if (!trimmedName) {
      setProjectNotice({ kind: "error", message: "Project name is required." });
      return;
    }

    if (vendorDeadline !== null && scorerDeadline !== null && scorerDeadline < vendorDeadline) {
      setProjectNotice({ kind: "error", message: "Scorer deadline can't be before the vendor deadline." });
      return;
    }

    setBusy(true);
    setProjectNotice(null);
    try {
      await updateProject({
        companyId: companyId as any,
        projectId: projectId as any,
        name: trimmedName,
        description: projectDraft.description.trim() || undefined,
        vendorDeadline,
        scorerDeadline,
        scorerCanSeePeerScores: projectDraft.scorerCanSeePeerScores,
      });
      setProjectNotice({ kind: "success", message: "Project details updated." });
      setIsEditingProject(false);
    } catch (error) {
      setProjectNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to update this project.") });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveProject = async () => {
    if (!(await confirm({
      title: "Archive this project?",
      body: ["It is hidden from the project list for everyone in this workspace.", "Nothing is deleted, and you can restore it later."],
      confirmLabel: "Archive project",
      tone: "danger",
    }))) {
      return;
    }

    setBusy(true);
    setProjectNotice(null);
    try {
      await archiveProject({ companyId: companyId as any, projectId: projectId as any });
      setProjectNotice({ kind: "success", message: "Project archived." });
    } catch (error) {
      setProjectNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to archive this project.") });
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreProject = async () => {
    setBusy(true);
    setProjectNotice(null);
    try {
      await restoreProject({ companyId: companyId as any, projectId: projectId as any });
      setProjectNotice({ kind: "success", message: "Project restored." });
    } catch (error) {
      setProjectNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to restore this project.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-4">
        <h3 className="text-lg font-semibold text-slate-900">Edit project</h3>
      </div>

      <p className="mb-4 text-sm text-slate-600">
        Rules applied: project name is required, and scorer deadline cannot be before the vendor deadline.
      </p>

      {projectNotice ? (
        <div className={`mb-4 rounded-xl border px-3 py-2 text-sm ${projectNotice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
          {projectNotice.message}
        </div>
      ) : null}

      {isEditingProject ? (
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm text-slate-600 md:col-span-2">
            <span className="mb-2 block">Project name</span>
            <input
              value={projectDraft.name}
              onChange={(event) => setProjectDraft((current) => ({ ...current, name: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          <label className="block text-sm text-slate-600 md:col-span-2">
            <span className="mb-2 block">Description</span>
            <textarea
              value={projectDraft.description}
              onChange={(event) => setProjectDraft((current) => ({ ...current, description: event.target.value }))}
              rows={3}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          <label className="block text-sm text-slate-600">
            <span className="mb-2 block">Vendor deadline</span>
            <input
              type="date"
              value={projectDraft.vendorDeadline}
              onChange={(event) => setProjectDraft((current) => ({ ...current, vendorDeadline: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          <label className="block text-sm text-slate-600">
            <span className="mb-2 block">Scorer deadline</span>
            <input
              type="date"
              value={projectDraft.scorerDeadline}
              onChange={(event) => setProjectDraft((current) => ({ ...current, scorerDeadline: event.target.value }))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>

          <label className="flex items-center gap-2 text-sm text-slate-600 md:col-span-2">
            <input
              type="checkbox"
              checked={projectDraft.scorerCanSeePeerScores}
              onChange={(event) => setProjectDraft((current) => ({ ...current, scorerCanSeePeerScores: event.target.checked }))}
            />
            Allow scorers to see each other&apos;s scores for this project
          </label>

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleSaveProject()}
                disabled={busy}
                className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
              >
                Save changes
              </button>
              <button
                type="button"
                onClick={() => {
                  setProjectDraft({
                    name: project.name,
                    description: project.description ?? "",
                    vendorDeadline: toDateInputValue(project.vendorDeadline),
                    scorerDeadline: toDateInputValue(project.scorerDeadline),
                    scorerCanSeePeerScores: Boolean(project.scorerCanSeePeerScores),
                  });
                  setProjectNotice(null);
                }}
                disabled={busy}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-60"
              >
                Reset
              </button>
            </div>

            {project.isArchived ? (
              <button
                type="button"
                onClick={() => void handleRestoreProject()}
                disabled={busy}
                className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 hover:border-emerald-500 disabled:opacity-60"
              >
                Restore project
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleArchiveProject()}
                disabled={busy}
                className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60"
              >
                Archive project
              </button>
            )}
          </div>
        </div>
      ) : null}
      {/* Bottom-left, in the same style as Open dashboard and Save scoring settings. */}
      <div className="mt-4 flex items-center gap-2">
        {isEditingProject ? (
          <button
            type="button"
            onClick={() => setIsEditingProject(false)}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:border-slate-400"
          >
            Close editor
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsEditingProject(true)}
            className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
          >
            Edit project
          </button>
        )}
      </div>
      {confirmDialog}
    </section>
  );
}

export function ScoringSettingsPanel({ companyId, projectId, project }: { companyId: string; projectId: string; project: ProjectDetailProject }) {
  const updateProject = useMutation(api.admin.updateProject);
  const [scorerCanSeePeerScores, setScorerCanSeePeerScores] = useState(Boolean(project.scorerCanSeePeerScores));
  const [partlyMetOn, setPartlyMetOn] = useState(project.scoringScale === "three-point");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    setScorerCanSeePeerScores(Boolean(project.scorerCanSeePeerScores));
  }, [project.scorerCanSeePeerScores]);

  useEffect(() => {
    setPartlyMetOn(project.scoringScale === "three-point");
  }, [project.scoringScale]);

  const saveSettings = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await updateProject({
        companyId: companyId as any,
        projectId: projectId as any,
        name: project.name,
        description: project.description ?? undefined,
        vendorDeadline: project.vendorDeadline ?? null,
        scorerDeadline: project.scorerDeadline ?? null,
        scorerCanSeePeerScores,
        scoringScale: partlyMetOn ? "three-point" : "met-not-met",
      });
      setNotice({ kind: "success", message: "Scoring settings saved." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to save scoring settings.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900">Scoring settings</h3>
        <StatusPill
          label={scorerCanSeePeerScores ? "Peer scores ON" : "Peer scores OFF"}
          className={scorerCanSeePeerScores ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-700"}
        />
      </div>

      <p className="mb-3 text-sm text-slate-600">
        Default is OFF. When ON, scorers can see other scorer scores and comments for this project only after they mark their own scoring complete for that vendor.
      </p>

      <label className="mb-4 flex items-center gap-2 text-sm text-slate-600">
        <input
          type="checkbox"
          checked={scorerCanSeePeerScores}
          onChange={(event) => setScorerCanSeePeerScores(event.target.checked)}
        />
        Allow scorers to see other scorer scores and comments
      </label>

      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
          <input
            type="checkbox"
            checked={partlyMetOn}
            onChange={(event) => setPartlyMetOn(event.target.checked)}
          />
          Allow "Partly met" (0.5)
        </label>
        <p className="mt-1 text-[13px] text-slate-600">
          Default is OFF (Met or Not met only). When ON, scorers and vendors can also choose Partly met, which always needs a comment.
          Scorers' values are then averaged, so a Must scored Met, Partly met and Not met earns 4.5 of its 9 points.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void saveSettings()}
          disabled={busy}
          className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
        >
          Save scoring settings
        </button>
      </div>

      {notice ? (
        <div className={`mt-3 rounded-xl border px-3 py-2 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
          {notice.message}
        </div>
      ) : null}
    </section>
  );
}

export function VendorAnswerNotice({ migrationRequired, hasConflicts }: { migrationRequired?: boolean; hasConflicts?: boolean }) {
  if (!migrationRequired && !hasConflicts) return null;
  return (
    <div role="alert" className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {migrationRequired ? <p>Some older vendor answers need migration. Ask a workspace admin for help. They are not included in the answers or totals shown.</p> : null}
      {hasConflicts ? <p>Some vendor answers conflict. They are excluded from totals until a workspace admin resolves them.</p> : null}
    </div>
  );
}

export function ScorerViewNotice({ migrationRequired, hasConflicts }: { migrationRequired?: boolean; hasConflicts?: boolean }) {
  if (!migrationRequired && !hasConflicts) return null;
  return (
    <div role="alert" className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {migrationRequired ? <p>Some older company scoring history needs migration. Scorer views may be hidden until a workspace admin resolves this.</p> : null}
      {hasConflicts ? <p>Some scorer views conflict and are hidden. Ask a workspace admin to resolve them.</p> : null}
    </div>
  );
}

export function ScoringHistoryNotice({ migrationRequired, hasConflicts }: { migrationRequired?: boolean; hasConflicts?: boolean }) {
  if (!migrationRequired && !hasConflicts) return null;
  return (
    <div role="alert" className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {migrationRequired ? <p>Some older company scores and completion records need migration. They are hidden until a workspace admin resolves this.</p> : null}
      {hasConflicts ? <p>Some company scoring records conflict and are excluded. Ask a workspace admin to resolve them.</p> : null}
    </div>
  );
}

export function VendorDeadlineNotice({ migrationRequired, hasConflict }: { migrationRequired?: boolean; hasConflict?: boolean }) {
  if (!migrationRequired && !hasConflict) return null;
  return (
    <div role="alert" className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {migrationRequired ? <p>Some older vendor deadlines need migration. Deadline and submission status may be incomplete; ask a workspace admin for help.</p> : null}
      {hasConflict ? <p>Some vendor deadlines conflict. Ask a workspace admin to resolve them before changes can be made.</p> : null}
    </div>
  );
}

export function VendorAmendmentNotice({ migrationRequired }: { migrationRequired?: boolean }) {
  if (!migrationRequired) return null;
  return (
    <div role="alert" className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      Older vendor answer change history needs migration and is hidden until a workspace admin resolves it.
    </div>
  );
}

export function VendorResponsesPanel({ projectId }: { projectId: string }) {
  const selectedReviewRef = useRef<HTMLDivElement | null>(null);
  const vendorResponses = useQuery(api.scores.listProjectVendorResponses, { projectId: projectId as any }) as
    | Array<{
      vendorId: string;
      vendorName: string;
      vendorUserId: string | null;
      vendorContactName: string | null;
      contactConflict?: boolean;
      status: "not-started" | "in-progress" | "submitted";
      answeredCount: number;
      totalRequirements: number;
      submittedAt: number | null;
      deadlineAt: number | null;
      migrationRequired?: boolean;
      hasConflicts?: boolean;
      deadlineMigrationRequired?: boolean;
      deadlineConflict?: boolean;
    }>
    | undefined;

  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [editingRequirementId, setEditingRequirementId] = useState("");
  const [amendDraft, setAmendDraft] = useState<{ score: 0 | 0.5 | 1; comment: string; reason: string }>({ score: 1, comment: "", reason: "" });
  const [reopenDate, setReopenDate] = useState("");
  const [collapsedRequirementIds, setCollapsedRequirementIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shouldScrollSelectedReview, setShouldScrollSelectedReview] = useState(false);

  useEffect(() => {
    if (!vendorResponses || vendorResponses.length === 0) {
      setSelectedVendorId("");
      return;
    }

    const hasSelectedVendor = vendorResponses.some((row) => row.vendorId === selectedVendorId);
    if (hasSelectedVendor) {
      return;
    }

    const params = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
    const linked = vendorResponses.find((row) => row.vendorId === params?.get("vendorId")
      || (row.vendorUserId && row.vendorUserId === params?.get("vendorUserId")));
    setSelectedVendorId(linked?.vendorId ?? vendorResponses[0].vendorId);
    if (linked) setShouldScrollSelectedReview(true);
  }, [vendorResponses, selectedVendorId]);

  // Only ask the server about a vendor that is still on the project (one may have just been removed).
  const selectedVendor = vendorResponses?.find((row) => row.vendorId === selectedVendorId);
  const selectedVendorUserId = selectedVendor?.vendorUserId ?? "";

  useEffect(() => {
    if (!shouldScrollSelectedReview || !selectedVendorId || !selectedReviewRef.current) {
      return;
    }

    selectedReviewRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    setShouldScrollSelectedReview(false);
  }, [selectedVendorId, shouldScrollSelectedReview]);

  const selectedReview = useQuery(
    api.scores.getVendorResponseReview,
    selectedVendor ? { projectId: projectId as any, vendorId: selectedVendorId as Id<"vendorOrganizations"> } : "skip",
  ) as
    | {
      projectId: string;
      vendorUserId: string | null;
      vendorName: string;
      vendorContactName: string | null;
      deadlineAt: number | null;
      deadlineLocked: boolean;
      migrationRequired?: boolean;
      hasConflicts?: boolean;
      amendmentMigrationRequired?: boolean;
      scorerHistoryMigrationRequired?: boolean;
      hasScorerHistoryConflicts?: boolean;
      scoringScale?: "met-not-met" | "three-point";
      rows: Array<{
        requirementId: string;
        text: string;
        type: "user-story" | "nfr";
        priority: 9 | 3 | 1 | 0;
        score: 0 | 0.5 | 1 | null;
        comment: string;
        amendedByDisplayName: string | null;
        amendedAt: number | null;
        scorerScores: Array<{
          scopeKey: string;
          scopeLabel: string;
          score: 0 | 0.5 | 1;
          comment: string;
          enteredByDisplayName: string;
          scorerDepartmentName: string;
          enteredAt: number;
        }>;
        history: Array<{
          originalScore: 0 | 0.5 | 1;
          newScore: 0 | 0.5 | 1;
          originalComment: string;
          newComment: string;
          amendedByDisplayName: string;
          amendedAt: number;
          reason: string;
        }>;
      }>;
    }
    | undefined;

  const scorerViews = useQuery(
    api.projectViews.listProjectViews,
    selectedVendor ? { projectId: projectId as any, vendorId: selectedVendorId as Id<"vendorOrganizations"> } : "skip",
  ) as
    | {
      projectId: string;
      vendorUserId: string | null;
      canViewAll: boolean;
      peerVisibilityEnabled: boolean;
      peerViewsUnlocked: boolean;
      historyMigrationRequired?: boolean;
      hasViewConflicts?: boolean;
      rows: Array<{
        _id: string;
        projectId: string;
        scorerUserId: string;
        scorerDisplayName: string;
        isOwnView: boolean;
        vendorUserId: string;
        viewText: string;
        scorerDepartmentId: string | null;
        scorerDepartmentName: string;
        createdAt: number;
        updatedAt: number;
      }>;
    }
    | undefined;

  const amendVendorScore = useMutation(api.scores.amendVendorScore);
  const reopenVendorAnswers = useMutation(api.scores.reopenVendorAnswers);

  const beginAmend = (row: { requirementId: string; score: 0 | 0.5 | 1 | null; comment: string }) => {
    if (row.score === null) {
      setNotice({ kind: "error", message: "Only answered rows can be amended." });
      return;
    }

    setNotice(null);
    setEditingRequirementId(row.requirementId);
    setAmendDraft({
      score: row.score,
      comment: row.comment ?? "",
      reason: "",
    });
  };

  const saveAmendment = async (requirementId: string) => {
    if (!selectedVendorUserId || !selectedReview) {
      return;
    }

    const trimmedReason = amendDraft.reason.trim();
    if (!trimmedReason) {
      setNotice({ kind: "error", message: "A reason is required before saving an amendment." });
      return;
    }

    try {
      setBusy(true);
      setNotice(null);
      await amendVendorScore({
        projectId: projectId as any,
        vendorUserId: selectedVendorUserId,
        requirementId,
        score: amendDraft.score,
        comment: amendDraft.comment.trim() || undefined,
        reason: trimmedReason,
      });
      setNotice({ kind: "success", message: "Vendor answer amended and saved." });
      setEditingRequirementId("");
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to amend this answer.") });
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    if (!selectedVendorUserId) {
      setNotice({ kind: "error", message: "Select a vendor contact before reopening answers." });
      return;
    }

    const dueAt = fromDateInputValue(reopenDate);
    if (dueAt === null) {
      setNotice({ kind: "error", message: "Choose a reopening date." });
      return;
    }

    try {
      setBusy(true);
      setNotice(null);
      await reopenVendorAnswers({
        projectId: projectId as any,
        vendorUserId: selectedVendorUserId,
        dueAt,
      });
      setNotice({ kind: "success", message: "Vendor response window reopened for this contact." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to reopen vendor responses.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <CollapsibleSection title="Vendor responses" subtitle="Each vendor's status, answers and amendments">
      <VendorAnswerNotice
        migrationRequired={vendorResponses?.some((vendor) => vendor.migrationRequired)}
        hasConflicts={vendorResponses?.some((vendor) => vendor.hasConflicts)}
      />
      <VendorDeadlineNotice
        migrationRequired={vendorResponses?.some((vendor) => vendor.deadlineMigrationRequired)}
        hasConflict={vendorResponses?.some((vendor) => vendor.deadlineConflict)}
      />

      {vendorResponses === undefined ? (
        <p className="text-sm text-slate-600">Loading vendor responses...</p>
      ) : vendorResponses.length === 0 ? (
        <p className="text-sm text-slate-600">No vendors are assigned to this project yet.</p>
      ) : (
        <div className="space-y-3">
          {vendorResponses.map((vendor) => (
            <div key={vendor.vendorId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              {(() => {
                const deadlineLocked = Boolean(vendor.deadlineAt && vendor.deadlineAt <= Date.now());
                const lifecycleLabel = getVendorLifecycleLabel({ status: vendor.status, deadlineLocked });
                return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-slate-900">{vendor.vendorName}</p>
                  <p className="text-[13px] text-slate-600">Contact: {vendor.contactConflict ? "Multiple active contacts; resolve this in Manage contacts" : vendor.vendorContactName ? safeDisplayName(vendor.vendorContactName) : "No active contact linked"}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <StatusPill label={lifecycleLabel} className={lifecycleLabel === "CLOSED" ? "border-rose-300 bg-rose-50 text-rose-800" : lifecycleLabel === "SUBMITTED" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-sky-300 bg-sky-50 text-sky-800"} />
                  <StatusPill label={`${vendor.answeredCount} / ${vendor.totalRequirements} answered`} className="border-sky-300 bg-sky-50 text-sky-800" />
                  {vendor.submittedAt ? <StatusPill label={`Submitted ${new Date(vendor.submittedAt).toLocaleDateString()}`} className="border-emerald-300 bg-emerald-50 text-emerald-800" /> : null}
                  {vendor.deadlineAt ? <StatusPill label={`Due ${new Date(vendor.deadlineAt).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" /> : null}
                </div>
              </div>
                );
              })()}

              <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVendorId(vendor.vendorId);
                      setShouldScrollSelectedReview(true);
                      setEditingRequirementId("");
                      setNotice(null);
                      setReopenDate("");
                      if (typeof window !== "undefined") {
                        const nextUrl = new URL(window.location.href);
                        nextUrl.searchParams.delete("vendorUserId");
                        nextUrl.searchParams.set("vendorId", vendor.vendorId);
                        window.history.replaceState({}, "", nextUrl.toString());
                      }
                    }}
                    className={`rounded-xl border px-3 py-2 text-sm ${selectedVendorId === vendor.vendorId ? "border-sky-300 bg-sky-50 text-sky-800" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
                  >
                    {selectedVendorId === vendor.vendorId ? "Viewing scores" : "View scores"}
                  </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {notice ? (
        <div className={`mt-4 rounded-xl border px-3 py-2 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
          {notice.message}
        </div>
      ) : null}

      {selectedVendor ? (
        <div ref={selectedReviewRef} className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
          {!selectedReview ? (
            <p className="text-sm text-slate-600">Loading selected vendor answers...</p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-base font-semibold text-slate-900">{selectedReview.vendorName}</h4>
                  <p className="text-[13px] text-slate-600">Contact: {selectedReview.vendorContactName ? safeDisplayName(selectedReview.vendorContactName) : "No single active contact"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill label={selectedReview.deadlineLocked ? "Deadline locked" : "Read-only until deadline"} className={selectedReview.deadlineLocked ? "border-rose-300 bg-rose-50 text-rose-800" : "border-slate-300 bg-white text-slate-700"} />
                  {selectedReview.deadlineAt ? <StatusPill label={`Current due ${new Date(selectedReview.deadlineAt).toLocaleDateString()}`} className="border-amber-300 bg-amber-50 text-amber-800" /> : null}
                </div>
              </div>

              <ScoringHistoryNotice migrationRequired={selectedReview.scorerHistoryMigrationRequired} hasConflicts={selectedReview.hasScorerHistoryConflicts} />
              <VendorAmendmentNotice migrationRequired={selectedReview.amendmentMigrationRequired} />
              {!selectedVendorUserId ? <p className="mb-3 text-sm text-amber-800">One active contact is needed to amend or reopen answers.</p> : null}
              <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="text-sm text-slate-600">
                  <span className="mb-1 block text-[13px] uppercase tracking-[0.14em] text-slate-600">Reopen for this vendor</span>
                  <input
                    type="date"
                    value={reopenDate}
                    onChange={(event) => setReopenDate(event.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleReopen()}
                  disabled={busy || !selectedVendorUserId || Boolean(selectedVendor?.deadlineMigrationRequired || selectedVendor?.deadlineConflict)}
                  className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500 disabled:opacity-60"
                >
                  Reopen for this vendor
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCollapsedRequirementIds(() => Object.fromEntries(selectedReview.rows.map((row) => [row.requirementId, true])))}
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
                {selectedReview.rows.map((row) => {
                  const isCollapsed = Boolean(collapsedRequirementIds[row.requirementId]);
                  const isEditing = editingRequirementId === row.requirementId;

                  return (
                    <div key={row.requirementId} className={`rounded-xl border p-3 ${requirementCardClassName(row.type)}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                          <p className="mt-1 text-sm text-slate-900">{row.text}</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <StatusPill label={requirementTypeLabel(row.type)} className={requirementTypePillClassName(row.type)} />
                            <StatusPill label={priorityLabel(row.priority)} className={priorityPillClassName(row.priority)} />
                          </div>
                        </div>
                        <div className="text-right text-[13px] text-slate-600">
                          <p>Vendor score: {row.score === null ? "-" : scoreWord(row.score)}</p>
                          <p className="mt-1 max-w-xs truncate" title={row.comment || ""}>Comment: {row.comment || "(none)"}</p>
                          <EvidenceLinkList links={(row as { evidenceLinks?: EvidenceLink[] }).evidenceLinks} className="mt-1" />
                          {row.amendedByDisplayName && row.amendedAt ? (
                            <p className="mt-1 text-slate-600">Amended by {safeDisplayName(row.amendedByDisplayName)} on {new Date(row.amendedAt).toLocaleString()}</p>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setCollapsedRequirementIds((current) => ({ ...current, [row.requirementId]: !isCollapsed }))}
                            className="mt-2 rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:border-slate-400"
                          >
                            {isCollapsed ? "Expand" : "Collapse"}
                          </button>
                        </div>
                      </div>

                      {isCollapsed ? null : (
                        <>

                      {selectedReview.deadlineLocked && selectedVendorUserId ? (
                        <div className="mt-3">
                          {row.score === null ? (
                            <p className="text-[13px] text-slate-600">No vendor answer to amend yet.</p>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => beginAmend(row)}
                                disabled={Boolean(selectedVendor?.deadlineMigrationRequired || selectedVendor?.deadlineConflict || selectedReview.migrationRequired || selectedReview.hasConflicts)}
                                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[13px] text-amber-800 hover:border-amber-500"
                              >
                                Amend
                              </button>

                              {isEditing ? (
                                <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-2">
                                  <label className="text-sm text-slate-600">
                                    <span className="mb-1 block">New score</span>
                                    <select
                                      value={amendDraft.score}
                                      onChange={(event) => setAmendDraft((current) => ({ ...current, score: Number(event.target.value) as 0 | 0.5 | 1 }))}
                                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                                    >
                                      <option value={0}>Not met (0)</option>
                                      {selectedReview.scoringScale === "three-point" || amendDraft.score === 0.5 ? <option value={0.5}>Partly met (0.5)</option> : null}
                                      <option value={1}>Met (1)</option>
                                    </select>
                                  </label>

                                  <label className="text-sm text-slate-600 md:col-span-2">
                                    <span className="mb-1 block">New comment</span>
                                    <textarea
                                      value={amendDraft.comment}
                                      onChange={(event) => setAmendDraft((current) => ({ ...current, comment: event.target.value }))}
                                      rows={2}
                                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                                    />
                                  </label>

                                  <label className="text-sm text-slate-600 md:col-span-2">
                                    <span className="mb-1 block">Reason for amendment</span>
                                    <textarea
                                      value={amendDraft.reason}
                                      onChange={(event) => setAmendDraft((current) => ({ ...current, reason: event.target.value }))}
                                      rows={2}
                                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                                    />
                                  </label>

                                  <div className="md:col-span-2 flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void saveAmendment(row.requirementId)}
                                      disabled={busy}
                                      className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                                    >
                                      Save amendment
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingRequirementId("")}
                                      disabled={busy}
                                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-60"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                      ) : (
                        <p className="mt-3 text-[13px] text-slate-600">Amendments unlock only after the vendor deadline.</p>
                      )}

                      {row.scorerScores.length > 0 ? (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Scorer scores</p>
                          <div className="mt-2 space-y-2 text-[13px] text-slate-600">
                            {row.scorerScores.map((entry) => (
                              <div key={`${row.requirementId}-${entry.scopeKey}-${entry.enteredAt}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                                <p className="text-slate-900">{safeDisplayName(entry.enteredByDisplayName)} score: {scoreWord(entry.score)}</p>
                                <p className="text-slate-600">Date: {new Date(entry.enteredAt).toLocaleDateString()}</p>
                                <p className="mt-1 text-slate-600">Comment: {entry.comment || "(no comment)"}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {row.history.length > 0 ? (
                        <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <summary className="cursor-pointer text-[13px] uppercase tracking-[0.14em] text-slate-600">Amendment history ({row.history.length})</summary>
                          <div className="mt-3 space-y-2 text-[13px] text-slate-600">
                            {row.history.map((entry, index) => (
                              <div key={`${row.requirementId}-${index}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                                <p>Score: {scoreWord(entry.originalScore)}{" -> "}{scoreWord(entry.newScore)}</p>
                                <p>Comment: {entry.originalComment || "(none)"}{" -> "}{entry.newComment || "(none)"}</p>
                                <p>By: {safeDisplayName(entry.amendedByDisplayName)} on {new Date(entry.amendedAt).toLocaleString()}</p>
                                <p>Reason: {entry.reason}</p>
                              </div>
                            ))}
                          </div>
                        </details>
                      ) : null}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Scorer overall views</p>
                <ScorerViewNotice migrationRequired={scorerViews?.historyMigrationRequired} hasConflicts={scorerViews?.hasViewConflicts} />
                {scorerViews === undefined ? (
                  <p className="mt-2 text-[13px] text-slate-600">Loading scorer views...</p>
                ) : scorerViews.rows.length === 0 && !scorerViews.historyMigrationRequired && !scorerViews.hasViewConflicts ? (
                  <p className="mt-2 text-[13px] text-slate-600">No scorer views saved for this vendor yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {scorerViews.rows.map((row) => (
                      <div key={row._id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[13px] text-slate-700">
                        <p className="font-medium text-slate-900">{row.scorerDisplayName}</p>
                        <p className="text-slate-600">Department at entry: {row.scorerDepartmentName}</p>
                        <p className="text-slate-600">Last updated: {new Date(row.updatedAt).toLocaleString()}</p>
                        <p className="mt-1 whitespace-pre-wrap text-slate-700">{row.viewText || "(no text)"}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      ) : null}
    </CollapsibleSection>
  );
}

export function ScorerScoringPanel({ projectId, scorerDeadlineAt }: { projectId: string; scorerDeadlineAt?: number | null }) {
  const [selectedScopeKey, setSelectedScopeKey] = useState("");
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [collapsedRequirementIds, setCollapsedRequirementIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [viewDraft, setViewDraft] = useState("");
  const [viewSaveState, setViewSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [viewLastSavedAt, setViewLastSavedAt] = useState<number | null>(null);
  const [hydratedViewVendorId, setHydratedViewVendorId] = useState("");
  const saveViewTimerRef = useRef<number | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [focusedRowIndex, setFocusedRowIndex] = useState(-1);

  const workboard = useQuery(
    api.scores.getScorerWorkboard,
    { projectId: projectId as any, scopeKey: selectedScopeKey || undefined },
  ) as
    | {
      projectId: string;
      scorerCanSeePeerScores: boolean;
      selectionStage?: "rfp" | "demos";
      conflictDeclaration?: { conflictVendorIds: string[]; notes: string; declaredAt: number; updatedAt: number } | null;
      scorerHistoryMigrationRequired?: boolean;
      scorerScopes: Array<{ scopeKey: string; scopeType: "individual" | "department"; label: string }>;
      activeScopeKey: string;
      vendors: Array<{
        vendorId: string;
        vendorName: string;
        vendorUserId: string | null;
        vendorContactName: string | null;
        contactConflict?: boolean;
        hasScorerHistoryConflicts?: boolean;
        answeredCount: number;
        totalRequirements: number;
        status: "not-started" | "in-progress" | "completed";
        completedAt: number | null;
        lastScoredAt: number | null;
        conflicted?: boolean;
      }>;
    }
    | undefined;

  useEffect(() => {
    if (!workboard) {
      return;
    }

    if (!selectedScopeKey || !workboard.scorerScopes.some((scope) => scope.scopeKey === selectedScopeKey)) {
      setSelectedScopeKey(workboard.activeScopeKey);
    }

    // Never open a vendor the scorer declared a conflict with.
    const scorable = workboard.vendors.filter((vendor) => !vendor.conflicted);
    if (!selectedVendorId || !scorable.some((vendor) => vendor.vendorId === selectedVendorId)) {
      setSelectedVendorId(scorable[0]?.vendorId ?? "");
    }
  }, [workboard, selectedScopeKey, selectedVendorId]);

  const selectedVendor = workboard?.conflictDeclaration
    ? workboard.vendors.find((vendor) => vendor.vendorId === selectedVendorId && !vendor.conflicted)
    : undefined;
  const selectedVendorUserId = selectedVendor?.vendorUserId ?? "";

  const grid = useQuery(
    api.scores.getScorerVendorGrid,
    workboard && selectedVendor
      ? { projectId: projectId as any, vendorId: selectedVendorId as Id<"vendorOrganizations">, scopeKey: selectedScopeKey || undefined }
      : "skip",
  ) as
    | {
      projectId: string;
      vendorUserId: string | null;
      vendorName: string;
      vendorContactName: string | null;
      scorerScope: { scopeKey: string; scopeType: "individual" | "department"; label: string };
      canSeePeerScores: boolean;
      isCompleted: boolean;
      migrationRequired?: boolean;
      hasVendorAnswerConflicts?: boolean;
      scorerHistoryMigrationRequired?: boolean;
      hasScorerHistoryConflicts?: boolean;
      scoringScale?: "met-not-met" | "three-point";
      completedAt: number | null;
      rows: Array<{
        requirementId: string;
        text: string;
        type: "user-story" | "nfr";
        priority: 9 | 3 | 1 | 0;
        ownScore: 0 | 0.5 | 1 | null;
        ownComment: string;
        ownEnteredByDisplayName: string | null;
        ownEnteredAt: number | null;
        vendorScore: 0 | 0.5 | 1 | null;
        vendorComment: string | null;
        vendorEvidenceLinks?: EvidenceLink[];
        clarifications?: Array<{ clarificationId: string; question: string; answer: string }>;
        peerScores: Array<{ scopeKey: string; scopeLabel: string; score: 0 | 0.5 | 1; comment: string; enteredByDisplayName: string; enteredAt: number }>;
      }>;
    }
    | undefined;

  const saveScorerScore = useMutation(api.scores.saveScorerScore);
  // What the scorer has typed in each comment box, so Partly met can check for a comment before saving.
  const [scorerCommentDrafts, setScorerCommentDrafts] = useState<Record<string, string>>({});
  const partlyMetAllowed = grid?.scoringScale === "three-point";
  const commentDraftKey = (requirementId: string) => `${selectedVendorId}:${requirementId}`;
  const currentScorerComment = (row: { requirementId: string; ownComment: string }) =>
    scorerCommentDrafts[commentDraftKey(row.requirementId)] ?? row.ownComment;
  const askForPartlyComment = (requirementId: string) => {
    setNotice({ kind: "error", message: `Partly met needs a comment. Write why ${requirementId} is only partly met, then choose Partly met.` });
    // Open the requirement if it's folded, then put the cursor in its comment box.
    setCollapsedRequirementIds((current) => ({ ...current, [requirementId]: false }));
    if (typeof window !== "undefined") {
      window.setTimeout(() => document.getElementById(`scorer-comment-${requirementId}`)?.focus(), 0);
    }
  };
  const completeScorerVendor = useMutation(api.scores.completeScorerVendor);
  const reopenScorerVendor = useMutation(api.scores.reopenScorerVendor);
  const saveProjectView = useMutation(api.projectViews.saveProjectView);
  const scorerViews = useQuery(
    api.projectViews.listProjectViews,
    selectedVendor ? { projectId: projectId as any, vendorId: selectedVendorId as Id<"vendorOrganizations"> } : "skip",
  ) as
    | {
      projectId: string;
      vendorUserId: string | null;
      canViewAll: boolean;
      peerVisibilityEnabled: boolean;
      peerViewsUnlocked: boolean;
      historyMigrationRequired?: boolean;
      hasViewConflicts?: boolean;
      rows: Array<{
        _id: string;
        projectId: string;
        scorerUserId: string;
        scorerDisplayName: string;
        isOwnView: boolean;
        vendorUserId: string;
        viewText: string;
        scorerDepartmentId: string | null;
        scorerDepartmentName: string;
        createdAt: number;
        updatedAt: number;
      }>;
    }
    | undefined;

  const scorerHistoryLocked = Boolean(!selectedVendorUserId || workboard?.scorerHistoryMigrationRequired || grid?.scorerHistoryMigrationRequired || grid?.hasScorerHistoryConflicts);

  useEffect(() => () => {
    if (saveViewTimerRef.current !== null) {
      window.clearTimeout(saveViewTimerRef.current);
      saveViewTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!selectedVendorId || !scorerViews) {
      return;
    }

    const ownView = scorerViews.rows.find((row) => row.isOwnView) ?? null;
    setViewDraft(ownView?.viewText ?? "");
    setViewLastSavedAt(ownView?.updatedAt ?? null);
    setViewSaveState("idle");
    setHydratedViewVendorId(selectedVendorId);
  }, [selectedVendorId, scorerViews]);

  const scheduleViewSave = (nextText: string) => {
    if (!selectedVendorUserId) {
      return;
    }

    if (saveViewTimerRef.current !== null) {
      window.clearTimeout(saveViewTimerRef.current);
      saveViewTimerRef.current = null;
    }

    setViewSaveState("saving");
    saveViewTimerRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          const saved = await saveProjectView({
            projectId: projectId as any,
            vendorUserId: selectedVendorUserId,
            viewText: nextText,
          });
          setViewLastSavedAt(saved.updatedAt ?? Date.now());
          setViewSaveState("saved");
        } catch (error) {
          setViewSaveState("error");
          setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to save scorer views.") });
        }
      })();
    }, 650);
  };

  const saveScore = async (payload: { requirementId: string; score: 0 | 0.5 | 1; comment: string }) => {
    if (!selectedVendorUserId || !selectedScopeKey) {
      return;
    }

    const requestKey = `${payload.requirementId}:${payload.score}:${payload.comment}`;
    setBusyKey(requestKey);
    setNotice(null);
    try {
      await saveScorerScore({
        projectId: projectId as any,
        vendorUserId: selectedVendorUserId,
        requirementId: payload.requirementId,
        score: payload.score,
        comment: payload.comment.trim() || undefined,
        scopeKey: selectedScopeKey,
      });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to save scorer value.") });
    } finally {
      setBusyKey("");
    }
  };

  const markComplete = async () => {
    if (!selectedVendorUserId || !selectedScopeKey) {
      return;
    }

    setNotice(null);
    setBusyKey("complete");
    try {
      await completeScorerVendor({
        projectId: projectId as any,
        vendorUserId: selectedVendorUserId,
        scopeKey: selectedScopeKey,
      });
      setNotice({ kind: "success", message: "Scoring marked complete for this vendor. Vendor responses are now visible for comparison." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to mark scorer completion.") });
    } finally {
      setBusyKey("");
    }
  };

  const reopenCompletion = async () => {
    if (!selectedVendorUserId || !selectedScopeKey) {
      return;
    }

    setNotice(null);
    setBusyKey("reopen");
    try {
      await reopenScorerVendor({
        projectId: projectId as any,
        vendorUserId: selectedVendorUserId,
        scopeKey: selectedScopeKey,
      });
      setNotice({ kind: "success", message: "Scorer completion reopened for this vendor." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to reopen scorer completion.") });
    } finally {
      setBusyKey("");
    }
  };

  // Keyboard scoring: focus a requirement card, then M = Met, N = Not met, arrows to move.
  const focusRow = (index: number) => {
    const row = grid?.rows[index];
    if (!row) return;
    const element = rowRefs.current[row.requirementId];
    element?.focus();
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const handleRowKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, index: number, row: { requirementId: string; ownComment: string }) => {
    // Only when the card itself is focused, never while typing a comment.
    if (event.target !== event.currentTarget || !grid) return;
    const score = scoreForKey(event.key, partlyMetAllowed);
    if (score !== null) {
      event.preventDefault();
      if (scorerHistoryLocked || busyKey.startsWith(`${row.requirementId}:`)) return;
      const comment = currentScorerComment(row);
      if (score === 0.5 && !comment.trim()) {
        setCollapsedRequirementIds((current) => ({ ...current, [row.requirementId]: false }));
        askForPartlyComment(row.requirementId);
        return;
      }
      void saveScore({ requirementId: row.requirementId, score, comment });
      if (index < grid.rows.length - 1) focusRow(index + 1);
      return;
    }
    const target = moveForKey(event.key, index, grid.rows.length);
    if (target !== null) {
      event.preventDefault();
      focusRow(target);
    }
  };

  const scoredCount = grid ? grid.rows.filter((row) => row.ownScore !== null).length : 0;
  const totalToScore = grid ? grid.rows.length : 0;
  const nextUnscored = grid ? nextUnscoredIndex(grid.rows.map((row) => row.ownScore), focusedRowIndex) : null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-900">Scorer scoring</h3>
      </div>
      <ScoringHistoryNotice
        migrationRequired={workboard?.scorerHistoryMigrationRequired}
        hasConflicts={workboard?.vendors.some((vendor) => vendor.hasScorerHistoryConflicts)}
      />

      {workboard === undefined ? (
        <p className="text-sm text-slate-600">Loading scorer workboard...</p>
      ) : workboard.selectionStage === "rfp" ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-slate-700">
          <p className="font-medium text-slate-900">Scoring hasn't opened yet</p>
          <p className="mt-1">Vendors are still answering the requirements (the RFP stage). Scoring opens after the demos, when your admin moves the project to the Demos stage and shortlists the vendors you'll score.</p>
        </div>
      ) : (
        <>
          <ConflictDeclarationPanel
            projectId={projectId}
            vendors={workboard.vendors.map((vendor) => ({ vendorId: vendor.vendorId, vendorName: vendor.vendorName }))}
            declaration={workboard.conflictDeclaration ?? null}
          />

          {workboard.conflictDeclaration ? (
          <>
          <p className="mb-4 text-[13px] text-slate-600">You always score as yourself. Peer scorer values remain read-only and only appear after you complete your own scoring when peer visibility is enabled.</p>

          <div className="space-y-3">
            {workboard.vendors.map((vendor) => vendor.conflicted ? (
              <div key={vendor.vendorId} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-left opacity-80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-slate-700">{vendor.vendorName}</p>
                  <StatusPill label="Conflict declared: you don't score this vendor" className="border-slate-300 bg-white text-slate-600" />
                </div>
              </div>
            ) : (
              <button
                key={vendor.vendorId}
                type="button"
                onClick={() => setSelectedVendorId(vendor.vendorId)}
                className={`w-full rounded-xl border p-3 text-left ${selectedVendorId === vendor.vendorId ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-slate-50 hover:border-slate-400"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-slate-900">{vendor.vendorName}</p>
                    <p className="text-[13px] text-slate-600">Contact: {vendor.contactConflict ? "Multiple active contacts; ask an admin to resolve this" : vendor.vendorContactName ? safeDisplayName(vendor.vendorContactName) : "No active contact linked"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusPill label={vendor.status === "not-started" ? "Not started" : vendor.status === "in-progress" ? "In progress" : "Completed"} className="border-slate-300 bg-white text-slate-900" />
                    <StatusPill label={`${vendor.answeredCount} / ${vendor.totalRequirements}`} className="border-sky-300 bg-sky-50 text-sky-800" />
                  </div>
                </div>
              </button>
            ))}
          </div>

          {notice ? (
            <div className={`mt-4 rounded-xl border px-3 py-2 text-sm ${notice.kind === "success" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}`}>
              {notice.message}
            </div>
          ) : null}

          {grid ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-base font-semibold text-slate-900">Scoring {grid.vendorName}</p>
                  <p className="text-[13px] text-slate-600">Own scorer column: {safeDisplayName(grid.scorerScope.label)}</p>
                </div>
                {!selectedVendorUserId ? <p className="mb-3 text-sm text-amber-800">Historical scores are read-only until this organisation has one active contact.</p> : null}
                {grid.isCompleted ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      label={`Completed on ${grid.completedAt ? new Date(grid.completedAt).toLocaleDateString() : "today"}`}
                      className="border-emerald-300 bg-emerald-50 text-emerald-800"
                    />
                    {(!scorerDeadlineAt || scorerDeadlineAt > Date.now()) ? (
                      <button
                        type="button"
                        onClick={() => void reopenCompletion()}
                        disabled={busyKey === "reopen" || scorerHistoryLocked}
                        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-60"
                      >
                        Reopen
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void markComplete()}
                    disabled={busyKey === "complete" || scorerHistoryLocked}
                    className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                  >
                    Mark complete
                  </button>
                )}
              </div>

              {!grid.isCompleted ? (
                <p className="mb-3 text-[13px] text-slate-600">Vendor self-scores and comments appear only after you mark this vendor as complete.</p>
              ) : null}

              {grid.canSeePeerScores ? (
                <p className="mb-3 text-[13px] text-slate-600">Peer scorer columns are enabled for this project.</p>
              ) : null}

              <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCollapsedRequirementIds(() => Object.fromEntries(grid.rows.map((row) => [row.requirementId, true])))}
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

              {grid.isCompleted ? <VendorAnswerNotice migrationRequired={grid.migrationRequired} hasConflicts={grid.hasVendorAnswerConflicts} /> : null}
              <div className="space-y-3">
                {grid.rows.map((row) => {
                  const isCollapsed = Boolean(collapsedRequirementIds[row.requirementId]);
                  const rowIndex = grid.rows.indexOf(row);
                  const scoreButtons = (
                        <div className="mt-1 flex flex-wrap gap-4 text-sm text-slate-700">
                          <label className="inline-flex items-center gap-2">
                            <input
                              type="radio"
                              name={`scorer-score-${row.requirementId}`}
                              checked={row.ownScore === 0}
                              disabled={scorerHistoryLocked || busyKey.startsWith(`${row.requirementId}:`)}
                              onChange={() => void saveScore({ requirementId: row.requirementId, score: 0, comment: currentScorerComment(row) })}
                            />
                            Not met (0)
                          </label>
                          {partlyMetAllowed ? (
                            <label className="inline-flex items-center gap-2">
                              <input
                                type="radio"
                                name={`scorer-score-${row.requirementId}`}
                                checked={row.ownScore === 0.5}
                                disabled={scorerHistoryLocked || busyKey.startsWith(`${row.requirementId}:`)}
                                onChange={() => {
                                  const comment = currentScorerComment(row);
                                  if (!comment.trim()) {
                                    askForPartlyComment(row.requirementId);
                                    return;
                                  }
                                  void saveScore({ requirementId: row.requirementId, score: 0.5, comment });
                                }}
                              />
                              Partly met (0.5)
                            </label>
                          ) : null}
                          <label className="inline-flex items-center gap-2">
                            <input
                              type="radio"
                              name={`scorer-score-${row.requirementId}`}
                              checked={row.ownScore === 1}
                              disabled={scorerHistoryLocked || busyKey.startsWith(`${row.requirementId}:`)}
                              onChange={() => void saveScore({ requirementId: row.requirementId, score: 1, comment: currentScorerComment(row) })}
                            />
                            Met (1)
                          </label>
                        </div>
                  );
                  return (
                    <div
                      key={row.requirementId}
                      ref={(element) => { rowRefs.current[row.requirementId] = element; }}
                      tabIndex={0}
                      onFocus={(event) => { if (event.target === event.currentTarget) setFocusedRowIndex(rowIndex); }}
                      onKeyDown={(event) => handleRowKeyDown(event, rowIndex, row)}
                      aria-label={`${row.requirementId}: ${scoreWord(row.ownScore)}. Press M for Met, N for Not met${partlyMetAllowed ? ", P for Partly met" : ""}, arrow keys to move.`}
                      className={`rounded-xl border bg-white p-3 outline-none focus:ring-2 focus:ring-sky-500 ${requirementCardClassName(row.type)}`}
                    >
                    <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{row.requirementId}</p>
                        <p className="text-sm text-slate-900">{row.text}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <StatusPill label={requirementTypeLabel(row.type)} className={requirementTypePillClassName(row.type)} />
                          <StatusPill label={priorityLabel(row.priority)} className={priorityPillClassName(row.priority)} />
                          <StatusPill
                            label={`Your score: ${scoreWord(row.ownScore)}`}
                            className={row.ownScore === 1
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                              : row.ownScore === 0.5
                                ? "border-sky-300 bg-sky-50 text-sky-800"
                              : row.ownScore === 0
                                ? "border-rose-300 bg-rose-50 text-rose-800"
                                : "border-amber-300 bg-amber-50 text-amber-800"}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCollapsedRequirementIds((current) => ({ ...current, [row.requirementId]: !isCollapsed }))}
                        className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:border-slate-400"
                      >
                        {isCollapsed ? "Expand" : "Collapse"}
                      </button>
                    </div>

                    {/* The score buttons stay visible when the requirement is folded. */}
                    {isCollapsed ? <div className="mt-1 text-sm text-slate-600">{scoreButtons}</div> : null}

                    {isCollapsed ? null : (
                      <>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="text-sm text-slate-600">
                        <span className="mb-1 block">Your score</span>
                        {scoreButtons}
                      </div>

                      <label className="text-sm text-slate-600">
                        <span className="mb-1 block">Your comment{partlyMetAllowed ? " (needed for Partly met)" : ""}</span>
                        <textarea
                          id={`scorer-comment-${row.requirementId}`}
                          defaultValue={row.ownComment}
                          disabled={scorerHistoryLocked}
                          onChange={(event) => {
                            const value = event.target.value;
                            setScorerCommentDrafts((current) => ({ ...current, [commentDraftKey(row.requirementId)]: value }));
                          }}
                          onBlur={(event) => {
                            if (row.ownScore === null) {
                              if (event.target.value.trim()) {
                                setNotice({ kind: "error", message: "Choose a score before your comment can be saved." });
                              }
                              return;
                            }
                            if (row.ownScore === 0.5 && !event.target.value.trim()) {
                              askForPartlyComment(row.requirementId);
                              return;
                            }

                            void saveScore({ requirementId: row.requirementId, score: row.ownScore, comment: event.target.value });
                          }}
                          rows={2}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
                        />
                      </label>
                    </div>

                    {grid.isCompleted ? (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                        <p>Vendor answer: {row.vendorScore === null ? "-" : scoreWord(row.vendorScore)}</p>
                        <p className="mt-1 truncate" title={row.vendorComment ?? ""}>Vendor comment: {row.vendorComment || "(none)"}</p>
                        <EvidenceLinkList links={row.vendorEvidenceLinks} className="mt-2" />
                      </div>
                    ) : null}

                    <PublishedClarifications items={row.clarifications} />

                    {grid.canSeePeerScores && row.peerScores.length > 0 ? (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[13px] text-slate-600">
                        <p className="mb-2 uppercase tracking-[0.14em] text-slate-600">Peer scores</p>
                        <div className="space-y-2">
                          {row.peerScores.map((peer) => (
                            <div key={`${row.requirementId}-${peer.scopeKey}-${peer.enteredAt}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                              <p className="text-slate-900">{safeDisplayName(peer.enteredByDisplayName)} score: {scoreWord(peer.score)}</p>
                              <p className="text-slate-600">Date: {new Date(peer.enteredAt).toLocaleDateString()}</p>
                              <p className="mt-1 text-slate-600">Comment: {peer.comment || "(no comment)"}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                      </>
                    )}
                  </div>
                );
                })}
              </div>

              <div className="sticky bottom-4 z-20 mt-4 rounded-xl border border-sky-300 bg-white/95 p-3 shadow-lg backdrop-blur" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-[12rem] flex-1">
                    <p className="text-sm font-medium text-slate-900">{scoredCount} of {totalToScore} scored for {grid.vendorName}</p>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={totalToScore} aria-valuenow={scoredCount} aria-label="Scoring progress">
                      <div className="h-full rounded-full bg-sky-700" style={{ width: `${totalToScore === 0 ? 0 : Math.round((scoredCount / totalToScore) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {nextUnscored !== null ? (
                      <button
                        type="button"
                        onClick={() => focusRow(nextUnscored)}
                        className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500"
                      >
                        Next unscored
                      </button>
                    ) : !grid.isCompleted && totalToScore > 0 ? (
                      <button
                        type="button"
                        onClick={() => void markComplete()}
                        disabled={busyKey === "complete" || scorerHistoryLocked}
                        className="rounded-xl bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                      >
                        All scored: Mark complete
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="mt-2 text-[13px] text-slate-600">Keyboard: click a requirement, then press M for Met{partlyMetAllowed ? ", P for Partly met (write the comment first)" : ""} or N for Not met (moves to the next one). Use ↑ and ↓ to move.</p>
              </div>

              <div className="mt-4 rounded-xl border border-slate-300 bg-slate-50 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-900">Overall views (separate from requirement scoring)</p>
                  <span className="text-[13px] text-slate-600">
                    {viewSaveState === "saving"
                      ? "Saving..."
                      : viewSaveState === "saved"
                        ? `Saved${viewLastSavedAt ? ` ${new Date(viewLastSavedAt).toLocaleTimeString()}` : ""}`
                        : viewSaveState === "error"
                          ? "Save failed"
                          : "Ready"}
                  </span>
                </div>
                <ScorerViewNotice migrationRequired={scorerViews?.historyMigrationRequired} hasConflicts={scorerViews?.hasViewConflicts} />
                <textarea
                  value={hydratedViewVendorId === selectedVendorId ? viewDraft : ""}
                  onChange={(event) => {
                    const nextValue = event.target.value;
                    setViewDraft(nextValue);
                    scheduleViewSave(nextValue);
                  }}
                  placeholder="Write your overall view of this vendor..."
                  rows={4}
                  disabled={!selectedVendorUserId || !scorerViews || Boolean(scorerViews.historyMigrationRequired || scorerViews.hasViewConflicts || (scorerDeadlineAt && scorerDeadlineAt <= Date.now()))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600 disabled:opacity-60"
                />
                {scorerDeadlineAt && scorerDeadlineAt <= Date.now() ? (
                  <p className="mt-2 text-[13px] text-rose-700">Scorer deadline has passed. Reopen the deadline to edit scorer views.</p>
                ) : null}

                {!scorerViews?.peerVisibilityEnabled ? (
                  <p className="mt-2 text-[13px] text-slate-600">Peer scorer views are off for this project.</p>
                ) : !scorerViews.peerViewsUnlocked ? (
                  <p className="mt-2 text-[13px] text-slate-600">Complete your scoring for this vendor to unlock peer scorer views.</p>
                ) : scorerViews.rows.some((row) => !row.isOwnView) ? (
                  <div className="mt-2 space-y-2">
                    <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">Peer scorer views</p>
                    {scorerViews.rows.filter((row) => !row.isOwnView).map((row) => (
                      <div key={row._id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[13px] text-slate-700">
                        <p className="font-medium text-slate-900">{row.scorerDisplayName}</p>
                        <p className="text-slate-600">Department at entry: {row.scorerDepartmentName}</p>
                        <p className="mt-1 whitespace-pre-wrap">{row.viewText || "(no text)"}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-[13px] text-slate-600">No peer scorer views saved yet.</p>
                )}
              </div>
            </div>
          ) : null}
          </>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Before scoring, each scorer declares either no conflicts of interest, or which vendors they
 * have a conflict with. They can change it later; every change is logged.
 */
export function ConflictDeclarationPanel({ projectId, vendors, declaration }: {
  projectId: string;
  vendors: Array<{ vendorId: string; vendorName: string }>;
  declaration: { conflictVendorIds: string[]; notes: string; declaredAt: number; updatedAt: number } | null;
}) {
  const declareConflicts = useMutation(api.conflicts.declareConflicts);
  const [editing, setEditing] = useState(!declaration);
  const [choice, setChoice] = useState<"none" | "some" | null>(declaration ? (declaration.conflictVendorIds.length > 0 ? "some" : "none") : null);
  const [chosen, setChosen] = useState<Record<string, boolean>>(Object.fromEntries((declaration?.conflictVendorIds ?? []).map((id) => [id, true])));
  const [notes, setNotes] = useState(declaration?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const conflictVendorIds = choice === "some" ? vendors.filter((vendor) => chosen[vendor.vendorId]).map((vendor) => vendor.vendorId) : [];
    if (choice === null) {
      setError("Choose whether you have any conflicts of interest.");
      return;
    }
    if (choice === "some" && conflictVendorIds.length === 0) {
      setError("Tick the vendor or vendors you have a conflict with.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await declareConflicts({ projectId: projectId as Id<"projects">, conflictVendorIds: conflictVendorIds as Id<"vendorOrganizations">[], notes: notes.trim() || undefined });
      setEditing(false);
    } catch (caught) {
      setError(friendlyErrorMessage(caught, "Unable to save your declaration."));
    } finally {
      setBusy(false);
    }
  };

  const conflictNames = vendors.filter((vendor) => declaration?.conflictVendorIds.includes(vendor.vendorId)).map((vendor) => vendor.vendorName);

  if (declaration && !editing) {
    return (
      <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <p>
          <span className="font-medium text-slate-900">Conflict of interest declaration: </span>
          {conflictNames.length === 0 ? "no conflicts." : `conflict with ${conflictNames.join(", ")}; you won't score ${conflictNames.length === 1 ? "that vendor" : "those vendors"}.`}
          <span className="ml-1 text-[13px] text-slate-500">Declared {new Date(declaration.updatedAt).toLocaleDateString()}.</span>
        </p>
        <button type="button" onClick={() => setEditing(true)} className="mt-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400">Change declaration</button>
      </div>
    );
  }

  return (
    <section className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4" aria-labelledby="conflict-heading">
      <h4 id="conflict-heading" className="text-base font-semibold text-slate-900">Declare any conflicts of interest</h4>
      <p className="mt-1 text-sm text-slate-700">
        Before you score, say whether you have a conflict of interest with any vendor on this project, for example a close relationship with someone who works there, a financial interest, or recent employment. You won't score a vendor you have a conflict with. Your declaration is recorded and shown in the sign-off report.
      </p>
      <fieldset className="mt-3 space-y-2 text-sm text-slate-800">
        <legend className="sr-only">Conflicts of interest</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="conflict-choice" checked={choice === "none"} onChange={() => setChoice("none")} disabled={busy} />
          I have no conflicts of interest with any of these vendors
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="conflict-choice" checked={choice === "some"} onChange={() => setChoice("some")} disabled={busy} />
          I have a conflict of interest with:
        </label>
        {choice === "some" ? (
          <div className="ml-6 space-y-1">
            {vendors.map((vendor) => (
              <label key={vendor.vendorId} className="flex items-center gap-2">
                <input type="checkbox" checked={Boolean(chosen[vendor.vendorId])} onChange={(event) => setChosen((current) => ({ ...current, [vendor.vendorId]: event.target.checked }))} disabled={busy} />
                {vendor.vendorName}
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
      <label className="mt-3 block text-sm text-slate-700">
        <span className="mb-1 block">Note (optional)</span>
        <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} disabled={busy} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600" />
      </label>
      {declaration ? <p className="mt-2 text-[13px] text-amber-900">If you add a conflict with a vendor you've already scored, those scores stop counting.</p> : null}
      {error ? <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={busy} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Save declaration</button>
        {declaration ? <button type="button" onClick={() => { setEditing(false); setError(null); }} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">Cancel</button> : null}
      </div>
    </section>
  );
}

/** Moderation of a Split requirement: record (or change, or remove) the agreed verdict and its reason. */
export function AgreedVerdictPanel({ projectId, vendorId, vendorName, requirementId, isSplit, agreedVerdict, partlyMetAllowed }: {
  projectId: string;
  vendorId: string;
  vendorName: string;
  requirementId: string;
  isSplit: boolean;
  agreedVerdict: { verdict: 0 | 0.5 | 1; reason: string; decidedByDisplayName: string; decidedAt: number } | null;
  partlyMetAllowed: boolean;
}) {
  const setAgreedVerdict = useMutation(api.agreedVerdicts.setAgreedVerdict);
  const clearAgreedVerdict = useMutation(api.agreedVerdicts.clearAgreedVerdict);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [editing, setEditing] = useState(!agreedVerdict);
  const [verdict, setVerdict] = useState<0 | 0.5 | 1 | null>(agreedVerdict?.verdict ?? null);
  const [reason, setReason] = useState(agreedVerdict?.reason ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  const save = async () => {
    if (verdict === null) {
      setNotice({ kind: "error", message: "Choose the agreed verdict." });
      return;
    }
    if (!reason.trim()) {
      setNotice({ kind: "error", message: "Add a reason for the agreed verdict." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await setAgreedVerdict({ projectId: projectId as any, vendorId: vendorId as any, requirementId, verdict, reason: reason.trim() });
      setEditing(false);
      setNotice({ kind: "success", message: "Agreed verdict saved. It now replaces the scorers' result in the totals." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to save the agreed verdict.") });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const confirmed = await confirm({
      title: "Remove the agreed verdict?",
      body: [`The scorers' own result for ${requirementId} (${vendorName}) will count in the totals again.`],
      confirmLabel: "Remove verdict",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusy(true);
    setNotice(null);
    try {
      await clearAgreedVerdict({ projectId: projectId as any, vendorId: vendorId as any, requirementId });
      setVerdict(null);
      setReason("");
      setEditing(true);
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to remove the agreed verdict.") });
    } finally {
      setBusy(false);
    }
  };

  const options: Array<{ value: 0 | 0.5 | 1; label: string }> = [
    { value: 0, label: "Not met" },
    ...(partlyMetAllowed ? [{ value: 0.5 as const, label: "Partly met" }] : []),
    { value: 1, label: "Met" },
  ];

  return (
    <section className={`mb-4 rounded-xl border p-3 ${agreedVerdict ? "border-emerald-300 bg-emerald-50" : "border-amber-400 bg-amber-50"}`} aria-label="Agreed verdict">
      {agreedVerdict && !editing ? (
        <>
          <p className="text-sm font-semibold text-emerald-900">Agreed verdict: {scoreWord(agreedVerdict.verdict)}</p>
          <p className="mt-1 text-sm text-emerald-900">Reason: {agreedVerdict.reason}</p>
          <p className="mt-1 text-[13px] text-emerald-800">
            Recorded by {safeDisplayName(agreedVerdict.decidedByDisplayName)} on {new Date(agreedVerdict.decidedAt).toLocaleDateString()}. This replaces the scorers' result in the totals.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-60">
              Change verdict
            </button>
            <button type="button" onClick={() => void remove()} disabled={busy} className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-800 hover:border-rose-500 disabled:opacity-60">
              Remove verdict
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-amber-900">{isSplit ? "Split: the scorers disagree" : "Change the agreed verdict"}</p>
          <p className="mt-1 text-[13px] text-amber-900">
            Discuss it with the scorers, then record the agreed verdict and why. It replaces the scorers' result in the totals and appears in the sign-off report.
          </p>
          <fieldset className="mt-3">
            <legend className="sr-only">Agreed verdict</legend>
            <div className="flex flex-wrap gap-4 text-sm text-slate-800">
              {options.map((option) => (
                <label key={option.value} className="inline-flex items-center gap-2">
                  <input type="radio" name={`agreed-${requirementId}-${vendorId}`} checked={verdict === option.value} onChange={() => setVerdict(option.value)} disabled={busy} />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-3 block text-sm text-slate-700">
            <span className="mb-1 block">Reason</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={2}
              disabled={busy}
              placeholder="For example: agreed at the moderation meeting that reporting needs a paid add-on."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 outline-none focus:border-sky-600"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void save()} disabled={busy} className="rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">
              Save agreed verdict
            </button>
            {agreedVerdict ? (
              <button type="button" onClick={() => { setEditing(false); setVerdict(agreedVerdict.verdict); setReason(agreedVerdict.reason); setNotice(null); }} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400">
                Cancel
              </button>
            ) : null}
          </div>
        </>
      )}
      {notice ? (
        <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-2 text-sm ${notice.kind === "success" ? "text-emerald-800" : "text-rose-700"}`}>{notice.message}</p>
      ) : null}
      {confirmDialog}
    </section>
  );
}

/**
 * Selection stage: RFP (vendors answer, no scoring) then Demos (shortlisted vendors are scored).
 * Consultants and company admins only.
 */
export function SelectionStagePanel({ projectId, project, vendors }: {
  projectId: string;
  project: ProjectDetailProject;
  vendors: Array<{ vendorId: string; vendorName: string; shortlisted: boolean; submitted: boolean; dueAt: number | null }>;
}) {
  const moveToDemos = useMutation(api.selection.moveToDemos);
  const setVendorShortlisted = useMutation(api.selection.setVendorShortlisted);
  const moveBackToRfp = useMutation(api.selection.moveBackToRfp);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const stage = project.selectionStage === "rfp" ? "rfp" : "demos";
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const now = Date.now();
  // Only vendors who submitted can be shortlisted; others either still have time or missed the deadline.
  const isChosen = (vendorId: string) => {
    const vendor = vendors.find((item) => item.vendorId === vendorId);
    return Boolean(vendor?.submitted) && (chosen[vendorId] ?? true);
  };
  const stillAnswering = vendors.filter((vendor) => !vendor.submitted && (vendor.dueAt === null || vendor.dueAt > now));
  const submissionLabel = (vendor: { submitted: boolean; dueAt: number | null }) => vendor.submitted
    ? "Submitted"
    : vendor.dueAt !== null && vendor.dueAt <= now
      ? "Missed the deadline: not submitted"
      : `Not submitted yet${vendor.dueAt ? ` (due ${new Date(vendor.dueAt).toLocaleDateString()})` : " (no deadline set)"}`;

  const run = async (action: () => Promise<unknown>, success: string, fallback: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ kind: "success", message: success });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, fallback) });
    } finally {
      setBusy(false);
    }
  };

  const handleMoveToDemos = async () => {
    const shortlist = vendors.filter((vendor) => isChosen(vendor.vendorId));
    if (shortlist.length === 0) {
      setNotice({ kind: "error", message: "Shortlist at least one vendor for the demos." });
      return;
    }
    const left = vendors.filter((vendor) => !isChosen(vendor.vendorId));
    const confirmed = await confirm({
      title: "Move to the Demos stage?",
      body: [
        `Shortlisted: ${shortlist.map((vendor) => vendor.vendorName).join(", ")}.`,
        ...(left.length > 0 ? [`Not shortlisted: ${left.map((vendor) => vendor.vendorName).join(", ")}. Their answers are kept; vendors aren't told.`] : []),
        "Scoring opens for your scorers straight away.",
      ],
      confirmLabel: "Move to Demos",
    });
    if (!confirmed) return;
    await run(
      () => moveToDemos({ projectId: projectId as Id<"projects">, shortlistedVendorIds: shortlist.map((vendor) => vendor.vendorId as Id<"vendorOrganizations">) }),
      "The project is at the Demos stage. Scorers can now score the shortlisted vendors.",
      "Unable to move the project to the Demos stage.",
    );
  };

  return (
    <section id="selection-stage" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="selection-stage-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 id="selection-stage-heading" className="text-lg font-semibold text-slate-900">Selection stage</h3>
        <StatusPill
          label={stage === "rfp" ? "1. RFP: vendors answering" : "2. Demos: scoring open"}
          className={stage === "rfp" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"}
        />
      </div>

      {vendors.length === 0 ? (
        <p className="text-sm text-slate-600">Add vendors to the project first.</p>
      ) : stage === "rfp" ? (
        <>
          <p className="text-sm text-slate-600">Vendors are answering the requirements; scorers can't score yet. Once every vendor has submitted, or their deadline has passed, tick the vendors on the shortlist and move the project to the Demos stage. Only vendors who submitted can be shortlisted.</p>
          <fieldset className="mt-3 space-y-2">
            <legend className="text-sm font-medium text-slate-900">Shortlist for the demos</legend>
            {vendors.map((vendor) => (
              <label key={vendor.vendorId} className={`flex flex-wrap items-center gap-2 text-sm ${vendor.submitted ? "text-slate-700" : "text-slate-500"}`}>
                <input type="checkbox" checked={isChosen(vendor.vendorId)} onChange={(event) => setChosen((current) => ({ ...current, [vendor.vendorId]: event.target.checked }))} disabled={busy || !vendor.submitted} />
                {vendor.vendorName}
                <StatusPill
                  label={submissionLabel(vendor)}
                  className={vendor.submitted ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}
                />
              </label>
            ))}
          </fieldset>
          {stillAnswering.length > 0 ? (
            <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Move to Demos unlocks once every vendor has submitted, or their deadline has passed. Still waiting for: {stillAnswering.map((vendor) => vendor.vendorName).join(", ")}.
            </p>
          ) : vendors.some((vendor) => !vendor.submitted) ? (
            <p className="mt-3 text-[13px] text-slate-600">Vendors who missed the deadline can't be shortlisted. To give them more time, extend the vendor deadline (Edit project) before moving on.</p>
          ) : null}
          <button type="button" onClick={() => void handleMoveToDemos()} disabled={busy || stillAnswering.length > 0 || !vendors.some((vendor) => vendor.submitted)} className="mt-4 rounded-xl bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500">
            Move to Demos
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">Scorers score the shortlisted vendors. Vendors not on the shortlist aren't scored and can't lead; their answers are kept.</p>
          <ul className="mt-3 space-y-2">
            {vendors.map((vendor) => (
              <li key={vendor.vendorId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                <span className="font-medium text-slate-900">{vendor.vendorName}</span>
                <span className="flex items-center gap-2">
                  <StatusPill label={vendor.shortlisted ? "Shortlisted" : "Not shortlisted"} className={vendor.shortlisted ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-white text-slate-600"} />
                  {!vendor.submitted && !vendor.shortlisted ? <span className="text-[13px] text-slate-500">Not submitted</span> : null}
                  <button
                    type="button"
                    disabled={busy || (!vendor.shortlisted && !vendor.submitted)}
                    onClick={() => void run(
                      () => setVendorShortlisted({ projectId: projectId as Id<"projects">, vendorId: vendor.vendorId as Id<"vendorOrganizations">, shortlisted: !vendor.shortlisted }),
                      vendor.shortlisted ? `${vendor.vendorName} removed from the shortlist.` : `${vendor.vendorName} added to the shortlist.`,
                      "Unable to change the shortlist.",
                    )}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400 disabled:opacity-60"
                  >
                    {vendor.shortlisted ? "Remove from shortlist" : "Add to shortlist"}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => moveBackToRfp({ projectId: projectId as Id<"projects"> }), "Back at the RFP stage. Scoring is closed.", "Unable to move back to the RFP stage.")}
            className="mt-4 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:border-slate-400 disabled:opacity-60"
          >
            Move back to RFP
          </button>
          <p className="mt-1 text-[13px] text-slate-500">Only possible before any scoring has started.</p>
        </>
      )}
      {notice ? (
        <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-3 text-sm ${notice.kind === "error" ? "text-rose-700" : "text-emerald-800"}`}>{notice.message}</p>
      ) : null}
      {confirmDialog}
    </section>
  );
}

/** For Consultants and company admins: who has declared, and any conflicts. */
export function ProjectConflictDeclarationsPanel({ projectId }: { projectId: string }) {
  const rows = useQuery(api.conflicts.listProjectConflictDeclarations, { projectId: projectId as Id<"projects"> }) as
    | Array<{ scorerUserId: string; scorerName: string; declared: boolean; conflictVendorNames: string[]; notes: string; updatedAt: number | null }>
    | undefined;
  const list = Array.isArray(rows) ? rows : undefined;
  const notDeclared = list ? list.filter((row) => !row.declared).length : 0;
  return (
    <CollapsibleSection
      title="Conflict of interest declarations"
      subtitle={list === undefined ? "Loading…" : list.length === 0 ? "No scorers assigned yet" : notDeclared > 0 ? `${notDeclared} of ${list.length} scorers haven't declared yet` : "Every scorer has declared"}
    >
      {list === undefined ? null : list.length === 0 ? (
        <p className="text-sm text-slate-600">Scorers declare before they start scoring.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((row) => (
            <li key={row.scorerUserId} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">{row.scorerName}</p>
                {row.notes ? <p className="mt-1 text-[13px] text-slate-600">Note: {row.notes}</p> : null}
              </div>
              <div className="text-right">
                <StatusPill
                  label={!row.declared ? "Not declared yet" : row.conflictVendorNames.length === 0 ? "No conflicts" : `Conflict: ${row.conflictVendorNames.join(", ")}`}
                  className={!row.declared ? "border-amber-300 bg-amber-50 text-amber-800" : row.conflictVendorNames.length === 0 ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-rose-300 bg-rose-50 text-rose-800"}
                />
                {row.updatedAt ? <p className="mt-1 text-[13px] text-slate-500">{new Date(row.updatedAt).toLocaleDateString()}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </CollapsibleSection>
  );
}
