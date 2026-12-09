"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// In-app confirmation box (replaces the browser's plain window.confirm pop-up).
// Usage:  const { confirm, dialog } = useConfirmDialog();
//         if (!(await confirm({ title, body, confirmLabel, tone: "danger" }))) return;
//         ...and render {dialog} once in the screen.

export type ConfirmOptions = {
  title: string;
  /** Short plain sentences: what happens, and what doesn't. */
  body?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  /** "danger" (red button) for anything that removes access or hides things. */
  tone?: "danger" | "default";
};

type Request = ConfirmOptions & { resolve: (confirmed: boolean) => void };

export function useConfirmDialog() {
  const [request, setRequest] = useState<Request | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve })),
    [],
  );

  const close = (confirmed: boolean) => {
    request?.resolve(confirmed);
    setRequest(null);
  };

  const dialog = request ? (
    <ConfirmDialog
      title={request.title}
      body={request.body}
      confirmLabel={request.confirmLabel}
      cancelLabel={request.cancelLabel}
      tone={request.tone}
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    />
  ) : null;

  return { confirm, dialog };
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
  onCancel,
}: ConfirmOptions & { onConfirm: () => void; onCancel: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Start on the safe choice, and put focus back where it was when the box closes.
  useEffect(() => {
    const previous = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby={body && body.length > 0 ? "confirm-dialog-body" : undefined}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
        }}
      >
        <h2 id="confirm-dialog-title" className="text-xl font-semibold text-slate-900">{title}</h2>
        {body && body.length > 0 ? (
          <div id="confirm-dialog-body" className="mt-3 space-y-2 text-base text-slate-700">
            {body.map((line) => <p key={line}>{line}</p>)}
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:border-slate-400"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-11 rounded-xl px-4 text-sm font-semibold text-white ${tone === "danger" ? "bg-rose-700 hover:bg-rose-800" : "bg-sky-700 hover:bg-sky-800"}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
