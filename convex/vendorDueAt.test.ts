import { describe, expect, test } from "vitest";
import { effectiveVendorDueAt } from "./vendorDeadlines";

describe("when a vendor's answers lock", () => {
  test("a project with no vendor deadline never locks, even after the vendor's first answer", () => {
    // The row created at the vendor's first answer is stamped with that moment.
    expect(effectiveVendorDueAt({}, { dueAt: 1000, createdAt: 1000 })).toBeNull();
    expect(effectiveVendorDueAt({}, null)).toBeNull();
  });

  test("the project's deadline applies, and a reopened deadline wins", () => {
    expect(effectiveVendorDueAt({ vendorDeadline: 5000 }, null)).toBe(5000);
    expect(effectiveVendorDueAt({ vendorDeadline: 5000 }, { dueAt: 5000, createdAt: 1000 })).toBe(5000);
    expect(effectiveVendorDueAt({}, { dueAt: 9000, createdAt: 1000 })).toBe(9000);
  });
});
