"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { friendlyErrorMessage } from "../lib/errorMessage";

export type VendorClarification = {
  clarificationId: string;
  requirementId: string;
  question: string;
  askedAt: number;
  answer: string | null;
  answeredAt: number | null;
  askedByYou: boolean;
  isPrivate: boolean;
};

const textArea = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600";

/** On the vendor's answer page: questions and answers for one requirement, and a way to ask. */
export function VendorClarificationThread({ projectId, requirementId, items, canAsk }: {
  projectId: string;
  requirementId: string;
  items: VendorClarification[];
  canAsk: boolean;
}) {
  const askClarification = useMutation((api as any).clarifications.askClarification);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  const send = async () => {
    if (!question.trim()) {
      setNotice({ kind: "error", message: "Type your question first." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await askClarification({ projectId: projectId as any, requirementId, question: question.trim() });
      setQuestion("");
      setOpen(false);
      setNotice({ kind: "success", message: "Question sent. You'll see the answer here." });
    } catch (error) {
      setNotice({ kind: "error", message: friendlyErrorMessage(error, "Unable to send your question.") });
    } finally {
      setBusy(false);
    }
  };

  if (items.length === 0 && !canAsk) return null;
  return (
    <div className="mt-3">
      {items.length > 0 ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
          <p className="text-sm font-medium text-slate-900">Questions and answers</p>
          <ul className="mt-2 space-y-2">
            {items.map((item) => (
              <li key={item.clarificationId} className="rounded-lg border border-sky-100 bg-white p-2 text-sm">
                <p className="text-slate-900"><span className="font-medium">Q:</span> {item.question}</p>
                {item.answer ? (
                  <p className="mt-1 text-slate-800"><span className="font-medium">A:</span> {item.answer}</p>
                ) : (
                  <p className="mt-1 text-amber-800">Waiting for an answer.</p>
                )}
                <p className="mt-1 text-[13px] text-slate-500">
                  {item.askedByYou ? "Asked by your organisation. " : ""}
                  {item.answer ? (item.isPrivate ? "Answered privately to you." : "This answer is shared with all vendors.") : "When answered, the answer is normally shared with all vendors, without saying who asked."}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {canAsk ? (
        open ? (
          <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="block text-sm text-slate-700">
              <span className="mb-1 block">Your question about {requirementId}</span>
              <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} maxLength={2000} className={textArea} disabled={busy} />
            </label>
            <p className="mt-1 text-[13px] text-slate-500">To keep things fair, answers are usually shared with every vendor, without saying who asked.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => void send()} disabled={busy} className="rounded-xl bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Send question</button>
              <button type="button" onClick={() => { setOpen(false); setNotice(null); }} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-slate-400">Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="mt-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-sky-500">
            Ask a question
          </button>
        )
      ) : null}
      {notice ? <p role={notice.kind === "error" ? "alert" : "status"} className={`mt-1 text-[13px] ${notice.kind === "error" ? "text-rose-700" : "text-emerald-800"}`}>{notice.message}</p> : null}
    </div>
  );
}

/** For scorers: the published questions and answers on one requirement. */
export function PublishedClarifications({ items }: { items: Array<{ clarificationId: string; question: string; answer: string }> | undefined }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-[13px]">
      <p className="font-medium text-slate-900">Vendor questions and answers</p>
      <ul className="mt-1 space-y-1">
        {items.map((item) => (
          <li key={item.clarificationId} className="text-slate-700">
            <span className="font-medium">Q:</span> {item.question} <span className="font-medium">A:</span> {item.answer}
          </li>
        ))}
      </ul>
    </div>
  );
}

type StaffClarification = {
  clarificationId: string;
  requirementId: string;
  question: string;
  answer: string;
  answeredAt: number | null;
  vendorName: string | null;
  askedByDisplayName: string | null;
  askedAt: number | null;
  visibility: "all-vendors" | "asker-only" | null;
  answeredByDisplayName: string | null;
};

function AnswerForm({ item, onDone }: { item: StaffClarification; onDone: () => void }) {
  const answerClarification = useMutation((api as any).clarifications.answerClarification);
  const [answer, setAnswer] = useState(item.answer);
  const [answerPrivately, setAnswerPrivately] = useState(item.visibility === "asker-only");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!answer.trim()) {
      setError("Type the answer first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await answerClarification({ clarificationId: item.clarificationId as any, answer: answer.trim(), answerPrivately });
      onDone();
    } catch (caught) {
      setError(friendlyErrorMessage(caught, "Unable to save the answer."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2">
      <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={3} className={textArea} disabled={busy} aria-label={`Answer to the question on ${item.requirementId}`} />
      <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={answerPrivately} onChange={(event) => setAnswerPrivately(event.target.checked)} disabled={busy} />
        Answer privately (only {item.vendorName ?? "the asking vendor"} sees it)
      </label>
      <p className="mt-1 text-[13px] text-slate-500">{answerPrivately ? "Use this only for questions about that vendor's own submission." : "Shared with every vendor on the project, and with scorers, without saying who asked."}</p>
      {error ? <p role="alert" className="mt-1 text-sm text-rose-700">{error}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={busy} className="rounded-xl bg-sky-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-60">Save answer</button>
        {item.answer ? <button type="button" onClick={onDone} disabled={busy} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-slate-400">Cancel</button> : null}
      </div>
    </div>
  );
}

export function ClarificationList({ items, canAnswer }: { items: StaffClarification[]; canAnswer: boolean }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const open = items.filter((item) => !item.answer);
  const answered = items.filter((item) => item.answer);
  if (items.length === 0) {
    return <p className="text-sm text-slate-600">No vendor questions yet. Vendors can ask about any requirement from their answer page.</p>;
  }
  const card = (item: StaffClarification) => (
    <li key={item.clarificationId} className={`rounded-xl border p-3 ${item.answer ? "border-slate-200 bg-slate-50" : "border-amber-300 bg-amber-50"}`}>
      <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">{item.requirementId}</p>
      <p className="mt-1 text-sm text-slate-900"><span className="font-medium">Q:</span> {item.question}</p>
      {canAnswer ? (
        <p className="mt-1 text-[13px] text-slate-500">
          Asked by {item.vendorName}{item.askedByDisplayName ? ` (${item.askedByDisplayName})` : ""}{item.askedAt ? ` on ${new Date(item.askedAt).toLocaleDateString()}` : ""}
        </p>
      ) : null}
      {item.answer && editingId !== item.clarificationId ? (
        <>
          <p className="mt-2 text-sm text-slate-800"><span className="font-medium">A:</span> {item.answer}</p>
          {canAnswer ? (
            <p className="mt-1 text-[13px] text-slate-500">
              {item.visibility === "asker-only" ? "Answered privately to the asking vendor" : "Shared with all vendors"}
              {item.answeredByDisplayName ? ` by ${item.answeredByDisplayName}` : ""}{item.answeredAt ? ` on ${new Date(item.answeredAt).toLocaleDateString()}` : ""}.
            </p>
          ) : null}
          {canAnswer ? (
            <button type="button" onClick={() => setEditingId(item.clarificationId)} className="mt-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 hover:border-slate-400">Change answer</button>
          ) : null}
        </>
      ) : canAnswer ? (
        <AnswerForm item={item} onDone={() => setEditingId(null)} />
      ) : null}
    </li>
  );
  return (
    <div className="space-y-4">
      {canAnswer && open.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-amber-900">{open.length === 1 ? "1 question needs" : `${open.length} questions need`} an answer</p>
          <ul className="mt-2 space-y-2">{open.map(card)}</ul>
        </div>
      ) : null}
      {answered.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-slate-900">Answered</p>
          <ul className="mt-2 space-y-2">{answered.map(card)}</ul>
        </div>
      ) : null}
    </div>
  );
}

/** On the project page: the whole clarification log. */
export function ProjectClarificationsPanel({ projectId }: { projectId: string }) {
  const data = useQuery((api as any).clarifications.listProjectClarifications, { projectId: projectId as any }) as
    | { canAnswer: boolean; items: StaffClarification[] }
    | undefined;
  // Be forgiving about the shape while loading.
  const items = data && Array.isArray(data.items) ? data.items : undefined;
  const openCount = items ? items.filter((item) => !item.answer).length : 0;
  return (
    <section id="clarifications" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="clarifications-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id="clarifications-heading" className="text-lg font-semibold text-slate-900">Clarifications</h3>
        {data?.canAnswer && openCount > 0 ? (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-[13px] text-amber-900">{openCount} to answer</span>
        ) : null}
      </div>
      {items === undefined ? <p className="text-sm text-slate-600">Loading questions…</p> : <ClarificationList items={items} canAnswer={Boolean(data?.canAnswer)} />}
    </section>
  );
}
