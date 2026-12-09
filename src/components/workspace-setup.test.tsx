import { describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));

import { WorkspaceSetupChecklist } from "./workspace-todo";
import { EmptyState } from "./empty-state";

describe("Getting started checklist", () => {
  test("ticks done steps and points to the next one", () => {
    const html = renderToStaticMarkup(
      <WorkspaceSetupChecklist
        steps={[
          { key: "departments", title: "Add departments", detail: "Group your scorers.", href: "/workspaces/c/departments", done: true },
          { key: "people", title: "Invite admins and scorers", detail: "The people who will score.", href: "/workspaces/c/people", done: false },
          { key: "vendors", title: "Add vendor organisations", detail: "The companies.", href: "/workspaces/c/vendors", done: false },
        ]}
      />,
    );
    expect(html).toContain("Add departments<span class=\"sr-only\"> (done)</span>");
    expect(html).not.toContain("Group your scorers.");
    expect(html).toContain("The people who will score.");
    expect(html).toMatch(/href="\/workspaces\/c\/people"[^>]*>Start<\/a>/);
    expect(html).toMatch(/href="\/workspaces\/c\/vendors"[^>]*>Open<\/a>/);
    expect(html).not.toContain('href="/workspaces/c/departments"');
  });
});

describe("Empty state", () => {
  test("shows a title and what to do next", () => {
    const html = renderToStaticMarkup(<EmptyState title="No projects yet"><p>Create one above.</p></EmptyState>);
    expect(html).toContain("No projects yet");
    expect(html).toContain("Create one above.");
  });
});
