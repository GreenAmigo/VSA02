"use client";

// Small building blocks shared by the workspace screens: foldable sections, status pills,
// labels and formatting. Moved out of consultant-workspace-pages.tsx (step 9 tidy-up).

/** A section that folds down to its title. Closed by default; click the title to open. */
export function CollapsibleSection({ title, subtitle, defaultOpen = false, highlight = false, children }: {
  title: string;
  subtitle?: React.ReactNode;
  defaultOpen?: boolean;
  /** A tinted box for headline sections (for example the leading vendor). */
  highlight?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className={`group rounded-2xl border p-5 ${highlight ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-white"}`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 items-start gap-2">
          {/* The arrow points right when folded and down when open. */}
          <span aria-hidden="true" className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-slate-50 text-sm text-slate-700 transition-transform duration-150 group-open:rotate-90">▸</span>
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            {subtitle ? <div className="mt-1 text-[13px] text-slate-600">{subtitle}</div> : null}
          </div>
        </div>
        <span aria-hidden="true" className="shrink-0 rounded-lg border border-slate-300 px-2 py-1 text-[13px] text-slate-600">
          <span className="group-open:hidden">Show</span>
          <span className="hidden group-open:inline">Hide</span>
        </span>
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

export function StatusPill({ label, className = "border-slate-300 bg-slate-200 text-slate-700" }: { label: string; className?: string }) {
  return (
    <span className={`rounded-full border px-2 py-1 text-xs font-medium uppercase tracking-[0.14em] ${className}`}>
      {label}
    </span>
  );
}

export function toDateInputValue(timestamp?: number | null) {
  if (!timestamp) {
    return "";
  }

  const date = new Date(timestamp);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function fromDateInputValue(value: string) {
  if (!value.trim()) {
    return null;
  }

  return new Date(value).getTime();
}

export function requirementTypeLabel(type: "user-story" | "nfr") {
  return type === "user-story" ? "Requirement" : "NFR";
}

export function requirementTypePillClassName(type: "user-story" | "nfr") {
  return type === "user-story"
    ? "border-sky-300 bg-sky-50 text-sky-800"
    : "border-emerald-300 bg-emerald-50 text-emerald-800";
}

export function requirementCardClassName(type: "user-story" | "nfr") {
  return type === "user-story"
    ? "border-sky-300 bg-sky-50"
    : "border-emerald-300 bg-emerald-50";
}

export function workspacePersonRoleLabel(role: string) {
  return role === "vs-consultant" ? "Consultant" : role;
}

export function priorityLabel(priority: 9 | 3 | 1 | 0) {
  if (priority === 9) {
    return "Must";
  }
  if (priority === 3) {
    return "Should";
  }
  if (priority === 1) {
    return "Could";
  }
  return "Out of scope";
}

export function priorityPillClassName(priority: 9 | 3 | 1 | 0) {
  if (priority === 9) {
    return "border-rose-300 bg-rose-50 text-rose-800";
  }
  if (priority === 3) {
    return "border-amber-300 bg-amber-50 text-amber-800";
  }
  if (priority === 1) {
    return "border-sky-300 bg-sky-50 text-sky-800";
  }
  return "border-slate-300 bg-white text-slate-600";
}

export function parsePriorityValue(value: string | number | null | undefined): 9 | 3 | 1 | 0 | null {
  if (typeof value === "number") {
    if (value === 9 || value === 3 || value === 1 || value === 0) {
      return value;
    }
    return null;
  }

  const raw = `${value ?? ""}`.trim().toLowerCase();
  if (!raw) {
    return null;
  }
  if (raw.includes("must") || raw.includes("critical") || raw === "9" || raw.includes("p9")) {
    return 9;
  }
  if (raw.includes("should") || raw.includes("high") || raw === "3" || raw.includes("p3")) {
    return 3;
  }
  if (raw.includes("could") || raw.includes("low") || raw === "1" || raw.includes("p1")) {
    return 1;
  }
  if (raw.includes("out of scope") || raw.includes("wont") || raw.includes("won't") || raw === "0" || raw.includes("p0")) {
    return 0;
  }

  return null;
}

export function looksLikeIdentityValue(value: string | null | undefined) {
  const normalized = `${value ?? ""}`.trim();
  if (!normalized) {
    return false;
  }

  return (
    normalized.includes("|")
    || normalized.includes("@")
    || /^workos[_-]/i.test(normalized)
    || /^user[_:-]/i.test(normalized)
    || /^org[_:-]/i.test(normalized)
    || /^(scorer|admin|vendor)$/i.test(normalized)
  );
}

export function safeDisplayName(value: string | null | undefined) {
  const normalized = `${value ?? ""}`.trim();
  if (!normalized || looksLikeIdentityValue(normalized)) {
    return "Name not set — ask an admin to update it";
  }

  return normalized;
}

export function formatScoreValue(value: number) {
  return `${Math.round(value * 100) / 100}`;
}

export function getVendorLifecycleLabel(params: { status: "not-started" | "in-progress" | "submitted"; deadlineLocked: boolean }) {
  if (params.deadlineLocked) {
    return "CLOSED";
  }

  if (params.status === "submitted") {
    return "SUBMITTED";
  }

  return "OPEN";
}

export function getVendorScoreCtaLabel(params: { status: "not-started" | "in-progress" | "submitted"; deadlineLocked: boolean }) {
  if (params.deadlineLocked) {
    return "View submitted requirements";
  }

  if (params.status === "submitted") {
    return "Re-score requirements";
  }

  return "Score requirements";
}
