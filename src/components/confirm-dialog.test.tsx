import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ConfirmDialog } from "./confirm-dialog";

describe("in-app confirmation box", () => {
  it("shows the title, the explanation and named buttons", () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog
        title="Deactivate Green Test4?"
        body={["They lose access straight away.", "Their scores stay in projects and reports."]}
        confirmLabel="Deactivate"
        tone="danger"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Deactivate Green Test4?");
    expect(html).toContain("Their scores stay in projects and reports.");
    expect(html).toMatch(/<button[^>]*>Cancel<\/button>/);
    expect(html).toMatch(/<button[^>]*bg-rose-700[^>]*>Deactivate<\/button>/);
  });

  it("uses the normal blue button for non-destructive actions", () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog title="Apply this import?" confirmLabel="Apply import" onConfirm={() => {}} onCancel={() => {}} />,
    );
    expect(html).toMatch(/<button[^>]*bg-sky-700[^>]*>Apply import<\/button>/);
    expect(html).not.toContain("confirm-dialog-body");
  });
});
