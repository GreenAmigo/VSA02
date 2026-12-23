import { describe, expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ThemeToggle } from "./theme-toggle";

describe("colour mode switch", () => {
  test("offers Light, Dark and Auto, starting on Auto", () => {
    const html = renderToStaticMarkup(<ThemeToggle />);
    expect(html).toContain('aria-label="Colour mode"');
    expect(html).toContain("Light");
    expect(html).toContain("Dark");
    expect(html).toMatch(/aria-pressed="true"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?Auto/);
  });
});
