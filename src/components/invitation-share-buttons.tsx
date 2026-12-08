"use client";

import { useState } from "react";

import { buildInvitationMessage, type InvitationDetails } from "../lib/invitationMessage";

/** The signed-in person's name for an invitation's sign-off. */
export function invitationSenderName(access: any, companyId: string): string | null {
  return access?.consultantDisplayName
    ?? access?.profiles?.find((profile: { companyId: string }) => profile.companyId === companyId)?.displayName
    ?? access?.displayName
    ?? null;
}

export function InvitationShareButtons(props: Omit<InvitationDetails, "appUrl">) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const appUrl = typeof window !== "undefined" ? window.location.origin : "";
  const message = buildInvitationMessage({ ...props, appUrl });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 2500);
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-sm text-sky-200 hover:border-sky-400"
      >
        {copied === "copied" ? "Copied" : "Copy invitation"}
      </button>
      <a
        href={message.mailto}
        className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 hover:border-slate-500"
      >
        Open in email
      </a>
      {copied === "failed" ? (
        <span className="text-xs text-amber-200">Couldn't copy automatically. Use "Open in email" instead.</span>
      ) : null}
    </div>
  );
}
