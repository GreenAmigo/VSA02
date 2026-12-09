import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { TodoList } from "./workspace-todo";

const now = new Date(2026, 11, 9, 10, 0).getTime();

describe("My to-do list", () => {
  it("shows each item with its project, deadline words and a link", () => {
    const html = renderToStaticMarkup(
      <TodoList
        now={now}
        items={[
          { key: "a", role: "scorer", tone: "action", projectId: "p1", projectName: "HR System", title: "Score Acme: 12 of 40 left", detail: null, href: "/workspaces/c1/scoring", deadlineAt: new Date(2026, 11, 10, 17, 0).getTime() },
          { key: "b", role: "admin", tone: "info", projectId: "p1", projectName: "HR System", title: "Scoring complete: the sign-off report is ready", detail: null, href: "/workspaces/c1/projects/p1/report", deadlineAt: null },
        ]}
      />,
    );
    expect(html).toContain("Scoring · HR System");
    expect(html).toContain("Score Acme: 12 of 40 left");
    expect(html).toContain("Due tomorrow");
    expect(html).toContain('href="/workspaces/c1/scoring"');
    expect(html).toContain("the sign-off report is ready");
  });

  it("says when there is nothing to do", () => {
    expect(renderToStaticMarkup(<TodoList now={now} items={[]} />)).toContain("Nothing needs your attention right now.");
  });
});
