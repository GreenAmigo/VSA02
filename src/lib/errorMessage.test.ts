import { describe, expect, it } from "vitest";
import { friendlyErrorMessage } from "./errorMessage";

describe("friendly error messages", () => {
  it("keeps only the plain sentence from a wrapped server error", () => {
    const error = new Error("[CONVEX M(admin:deactivateWorkspaceDepartment)] [Request ID: 87be38ff3c3d7b53] Server Error Uncaught Error: Move people to another department before deactivating this department. at handler (../../convex/admin.ts:2242:14) Called by client");
    expect(friendlyErrorMessage(error, "Failed.")).toBe("Move people to another department before deactivating this department.");
  });

  it("uses the fallback when the live site hides the details", () => {
    expect(friendlyErrorMessage(new Error("[CONVEX M(admin:x)] [Request ID: 1] Server Error"), "Failed to deactivate this department.")).toBe("Failed to deactivate this department.");
    expect(friendlyErrorMessage(undefined, "Something went wrong.")).toBe("Something went wrong.");
  });

  it("leaves ordinary messages alone", () => {
    expect(friendlyErrorMessage(new Error("Only .csv and .xlsx files can be imported."), "Failed.")).toBe("Only .csv and .xlsx files can be imported.");
  });
});
