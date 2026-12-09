"use client";

import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";

import { api } from "../../convex/_generated/api";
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
  overdue: "border-rose-500/50 bg-rose-500/10 text-rose-200",
  soon: "border-amber-500/50 bg-amber-500/10 text-amber-200",
  later: "border-slate-700 bg-slate-900 text-slate-300",
};

function useWorkspaceTodos(companyId: string) {
  const isAuthenticated = useConvexAuth()?.isAuthenticated ?? false;
  return useQuery((api as any).todo.getMyWorkspaceTodos, !isAuthenticated || !companyId ? "skip" : { companyId }) as
    | { items: TodoItem[]; actionCount: number }
    | undefined;
}

/** The number of things to do, shown on the Overview tab. Hidden when there are none. */
export function TodoCountBadge({ companyId }: { companyId: string }) {
  const todos = useWorkspaceTodos(companyId);
  if (!todos || todos.actionCount === 0) return null;
  return (
    <span
      className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-sky-500 px-1.5 text-xs font-semibold text-slate-950"
      aria-label={`${todos.actionCount} things to do`}
    >
      {todos.actionCount}
    </span>
  );
}

export function TodoList({ items, now }: { items: TodoItem[]; now: number }) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-400">Nothing needs your attention right now.</p>;
  }
  return (
    <ul className="space-y-3">
      {items.map((entry) => {
        const deadline = describeDeadline(entry.deadlineAt, now);
        return (
          <li key={entry.key} className={`rounded-xl border p-4 ${entry.tone === "info" ? "border-emerald-500/30 bg-emerald-500/5" : "border-slate-800 bg-slate-950/60"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[0.14em] text-slate-400">
                  {roleLabel[entry.role]}{entry.projectName ? ` · ${entry.projectName}` : ""}
                </p>
                <p className="mt-1 text-base font-medium text-white">{entry.title}</p>
                {entry.detail ? <p className="mt-1 text-sm text-slate-300">{entry.detail}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {deadline ? (
                  <span className={`rounded-full border px-2 py-1 text-xs ${deadlineClass[deadline.tone]}`}>{deadline.text}</span>
                ) : null}
                <Link href={entry.href} className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-sm text-sky-200 hover:border-sky-400">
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
    <section className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-5" aria-labelledby="my-todo-heading">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="my-todo-heading" className="text-lg font-semibold text-white">My to-do</h2>
        {todos && todos.actionCount > 0 ? (
          <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-xs text-sky-200">
            {todos.actionCount} to do
          </span>
        ) : null}
      </div>
      {todos === undefined ? <p className="text-sm text-slate-400">Checking what needs doing…</p> : <TodoList items={todos.items} now={Date.now()} />}
    </section>
  );
}

/** On a Consultant's workspaces list: how many things need attention in this workspace. */
export function ConsultantWorkspaceTodoPill({ companyId }: { companyId: string }) {
  const isAuthenticated = useConvexAuth()?.isAuthenticated ?? false;
  const counts = useQuery((api as any).todo.listConsultantTodoCounts, !isAuthenticated ? "skip" : {}) as
    | Array<{ companyId: string; actionCount: number }>
    | undefined;
  const count = counts?.find((row) => row.companyId === companyId)?.actionCount ?? 0;
  if (count === 0) return null;
  return (
    <span className="rounded-full border border-sky-500/50 bg-sky-500/10 px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-sky-200">
      {count} to do
    </span>
  );
}
