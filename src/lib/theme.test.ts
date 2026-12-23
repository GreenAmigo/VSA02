import { describe, expect, it } from "vitest";
import { resolveDark } from "./theme";

describe("light / dark mode", () => {
  it("follows the choice, or the device when set to match it", () => {
    expect(resolveDark("dark", false)).toBe(true);
    expect(resolveDark("light", true)).toBe(false);
    expect(resolveDark("system", true)).toBe(true);
    expect(resolveDark("system", false)).toBe(false);
  });
});
