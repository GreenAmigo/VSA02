import { describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EvidenceLinkEditor, EvidenceLinkList } from "./evidence-links";

describe("evidence links on screen", () => {
  test("opens safely in a new tab and never shows unsafe links", () => {
    const html = renderToStaticMarkup(
      <EvidenceLinkList links={[{ url: "https://acme.com/sheet.pdf", label: "Product sheet" }, { url: "javascript:alert(1)" }]} />,
    );
    expect(html).toContain('href="https://acme.com/sheet.pdf"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Product sheet");
    expect(html).not.toContain("javascript:");
  });

  test("shows nothing when there are no links", () => {
    expect(renderToStaticMarkup(<EvidenceLinkList links={[]} />)).toBe("");
  });

  test("the vendor editor explains the https and sign-in rules", () => {
    const html = renderToStaticMarkup(<EvidenceLinkEditor links={[]} onChange={() => undefined} />);
    expect(html).toContain("Use https:// links only");
    expect(html).toContain("links that need your own sign-in won&#x27;t work for them");
    expect(html).toContain("Add link");
  });
});
