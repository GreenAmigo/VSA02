"use client";

// Edit a person's name or email (People and vendor contacts). Moved out of consultant-workspace-pages.tsx (step 9 tidy-up).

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

export function PersonNameEditor({ companyId, person }: {
  companyId: string;
  person: { id: string; name: string; source: string };
}) {
  const updateName = useMutation(api.admin.updateWorkspacePersonName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(person.name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await updateName({
        companyId: companyId as Id<"companies">,
        ...(person.source === "member"
          ? { memberId: person.id as Id<"companyMembers"> }
          : { inviteId: person.id as Id<"workspaceInvites"> }),
        displayName: draft,
      });
      setEditing(false);
      setMessage({ kind: "success", text: "Name updated." });
    } catch (error) {
      setMessage({ kind: "error", text: friendlyErrorMessage(error, "Unable to update this name.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`person-name-${person.id}`}>Display name</label>
          <input id={`person-name-${person.id}`} value={draft} onChange={(event) => setDraft(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900" />
          <button type="submit" disabled={busy} className="rounded-xl border border-sky-300 px-3 py-2 text-sm text-sky-800 disabled:opacity-60">Save name</button>
          <button type="button" disabled={busy} onClick={() => { setEditing(false); setDraft(person.name); setMessage(null); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600">Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => { setDraft(person.name); setEditing(true); setMessage(null); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700">Edit name</button>
      )}
      {message ? <p role={message.kind === "error" ? "alert" : "status"} className={`mt-2 text-sm ${message.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}>{message.text}</p> : null}
    </div>
  );
}

/**
 * Change a person's or vendor contact's email address. A pending invitation is re-issued to the new
 * address; an accepted person is recognised by the new address the next time they sign in.
 */
export function PersonEmailEditor({ companyId, person }: {
  companyId: string;
  person: { id: string; name: string; email: string; source: string; status: string };
}) {
  const updateEmail = useMutation(api.admin.updateWorkspacePersonEmail);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(person.email);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const isInvite = person.source !== "member";

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await updateEmail({
        companyId: companyId as Id<"companies">,
        ...(isInvite ? { inviteId: person.id as Id<"workspaceInvites"> } : { memberId: person.id as Id<"companyMembers"> }),
        email: draft,
      }) as { reissued: boolean; updated: boolean };
      setEditing(false);
      setMessage({
        kind: "success",
        text: !result.updated
          ? "That's already their email address."
          : result.reissued
            ? "Email updated and the invitation re-issued. Use Copy invitation or Open in email to send it to the new address."
            : `Email updated in the app. Now ask your Consultant to change ${person.name}'s sign-in address too; until then they sign in with the old one.`,
      });
    } catch (error) {
      setMessage({ kind: "error", text: friendlyErrorMessage(error, "Unable to update this email address.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor={`person-email-${person.id}`}>Email address</label>
          <input id={`person-email-${person.id}`} type="email" value={draft} onChange={(event) => setDraft(event.target.value)} className="min-w-[16rem] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900" />
          <button type="submit" disabled={busy} className="rounded-xl border border-sky-300 px-3 py-2 text-sm text-sky-800 disabled:opacity-60">Save email</button>
          <button type="button" disabled={busy} onClick={() => { setEditing(false); setDraft(person.email); setMessage(null); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600">Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => { setDraft(person.email); setEditing(true); setMessage(null); }} className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700">Change email</button>
      )}
      {editing ? (
        <p className="mt-1 text-[13px] text-slate-500">
          {isInvite
            ? "The invitation will be re-issued to the new address."
            : "This updates the address the app holds. Their sign-in account still uses the old address until it's changed there too: ask your Consultant to update it in the sign-in service (WorkOS). Until then, they keep signing in with the old address and nothing breaks. With company single sign-on, your IT team changes it instead."}
        </p>
      ) : null}
      {message ? <p role={message.kind === "error" ? "alert" : "status"} className={`mt-2 text-sm ${message.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}>{message.text}</p> : null}
    </div>
  );
}
