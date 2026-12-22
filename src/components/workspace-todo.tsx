"use client";

import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { describeDeadline } from "../lib/todoDeadline";

type TodoItem = {
  key: string;
  role: "admin" | "scorer" | "vendor";
  tone: "action" | "info";
  projectId: string | null;
  projectName: string | null;
  title: string;
  detail: string | null;
  href: string;
  deadlineAt: number | null;
};

const roleLabel: Record<TodoItem["role"], string> = { admin: "Admin", scorer: "Scoring", vendor: "Your answers" };

const deadlineClass = {
  overdue: "border-rose-300 bg-rose-50 text-rose-800",
  soon: "border-amber-300 bg-amber-50 text-amber-800",
  later: "border-slate-300 bg-white text-slate-600",
};

function useWorkspaceTodos(companyId: string) {
  const isAuthenticated = useConvexAuth()?.isAuthenticated ?? false;
  return useQuery(api.todo.getMyWorkspaceTodos, !isAuthenticated || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | { items: TodoItem[]; actionCount: number }
    | undefined;
}

/** The number of things to do, shown on the Overview tab. Hidden when there are none. */
export function TodoCountBadge({ companyId }: { companyId: string }) {
  const todos = useWorkspaceTodos(companyId);
  if (!todos || todos.actionCount === 0) return null;
  return (
    <span
      className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-sky-700 px-1.5 text-[13px] font-semibold text-white"
      aria-label={`${todos.actionCount} things to do`}
    >
      {todos.actionCount}
    </span>
  );
}

export function TodoList({ items, now }: { items: TodoItem[]; now: number }) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-600">Nothing needs your attention right now.</p>;
  }
  return (
    <ul className="space-y-3">
      {items.map((entry) => {
        const deadline = describeDeadline(entry.deadlineAt, now);
        return (
          <li key={entry.key} className={`rounded-xl border p-4 ${entry.tone === "info" ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] uppercase tracking-[0.14em] text-slate-600">
                  {roleLabel[entry.role]}{entry.projectName ? ` · ${entry.projectName}` : ""}
                </p>
                <p className="mt-1 text-base font-medium text-slate-900">{entry.title}</p>
                {entry.detail ? <p className="mt-1 text-sm text-slate-600">{entry.detail}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {deadline ? (
                  <span className={`rounded-full border px-2 py-1 text-[13px] ${deadlineClass[deadline.tone]}`}>{deadline.text}</span>
                ) : null}
                <Link href={entry.href} className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500">
                  Open
                </Link>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** "My to-do" at the top of the workspace Overview. */
export function WorkspaceTodoPanel({ companyId }: { companyId: string }) {
  const todos = useWorkspaceTodos(companyId);
  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="my-todo-heading">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="my-todo-heading" className="text-lg font-semibold text-slate-900">My to-do</h2>
        {todos && todos.actionCount > 0 ? (
          <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-1 text-[13px] text-sky-800">
            {todos.actionCount} to do
          </span>
        ) : null}
      </div>
      {todos === undefined ? <p className="text-sm text-slate-600">Checking what needs doing…</p> : <TodoList items={todos.items} now={Date.now()} />}
    </section>
  );
}

/** On a Consultant's workspaces list: how many things need attention in this workspace. */
export function ConsultantWorkspaceTodoPill({ companyId }: { companyId: string }) {
  const isAuthenticated = useConvexAuth()?.isAuthenticated ?? false;
  const counts = useQuery(api.todo.listConsultantTodoCounts, !isAuthenticated ? "skip" : {}) as
    | Array<{ companyId: string; actionCount: number }>
    | undefined;
  const count = counts?.find((row) => row.companyId === companyId)?.actionCount ?? 0;
  if (count === 0) return null;
  return (
    <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-1 text-xs uppercase tracking-[0.14em] text-sky-800">
      {count} to do
    </span>
  );
}

export type WorkspaceSetupStep = {
  key: string;
  title: string;
  detail: string;
  href: string;
  done: boolean;
};

/** The getting-started list itself, kept separate so it can be tested without the server. */
export function WorkspaceSetupChecklist({ steps }: { steps: WorkspaceSetupStep[] }) {
  const nextKey = steps.find((step) => !step.done)?.key;
  return (
    <ol className="space-y-2">
      {steps.map((step, index) => {
        const isNext = step.key === nextKey;
        return (
          <li
            key={step.key}
            className={`flex items-start gap-3 rounded-xl border p-3 ${isNext ? "border-sky-300 bg-sky-50" : "border-slate-200 bg-slate-50"}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold ${step.done ? "bg-emerald-600 text-white" : isNext ? "bg-sky-700 text-white" : "border border-slate-300 bg-white text-slate-600"}`}
            >
              {step.done ? "✓" : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${step.done ? "text-slate-500 line-through" : "text-slate-900"}`}>
                {step.title}
                <span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
              </p>
              {!step.done ? <p className="mt-0.5 text-[13px] text-slate-600">{step.detail}</p> : null}
            </div>
            {!step.done ? (
              <Link
                href={step.href}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-sm ${isNext ? "bg-sky-700 font-medium text-white hover:bg-sky-800" : "border border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
              >
                {isNext ? "Start" : "Open"}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Getting started: shown to Consultants and company admins until the first project is fully set up. */
export function WorkspaceSetupPanel({ companyId }: { companyId: string }) {
  const isAuthenticated = useConvexAuth()?.isAuthenticated ?? false;
  const setup = useQuery(api.todo.getWorkspaceSetup, !isAuthenticated || !companyId ? "skip" : { companyId: companyId as Id<"companies"> }) as
    | { steps: WorkspaceSetupStep[]; doneCount: number; allDone: boolean }
    | null
    | undefined;
  if (!setup || setup.allDone) return null;
  return (
    <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="getting-started-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="getting-started-heading" className="text-lg font-semibold text-slate-900">Getting started</h2>
          <p className="mt-1 text-sm text-slate-600">Five steps to get this workspace ready for scoring. Each one ticks itself off when it's done.</p>
        </div>
        <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-1 text-[13px] text-sky-800">
          {setup.doneCount} of {setup.steps.length} done
        </span>
      </div>
      <WorkspaceSetupChecklist steps={setup.steps} />
    </section>
  );
}
