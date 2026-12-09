import { describe, expect, it } from "vitest";
import { mustWarning } from "./mustWarning";

describe("Must warning wording", () => {
  it("names failed and partly met Musts in plain words", () => {
    expect(mustWarning({ failed: ["R1", "R4"], partly: ["R7"] })).toBe("Fails 2 Musts (R1, R4) · 1 Must only partly met (R7)");
    expect(mustWarning({ failed: ["R1"], partly: [] })).toBe("Fails 1 Must (R1)");
  });

  it("says nothing when every scored Must is met", () => {
    expect(mustWarning({ failed: [], partly: [] })).toBe("");
    expect(mustWarning(undefined)).toBe("");
  });
});
