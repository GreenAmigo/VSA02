import { describe, expect, it } from "vitest";
import { formatMoney, parseMoneyInput } from "./money";

describe("money", () => {
  it("formats pounds and euros", () => {
    expect(formatMoney(12500, "GBP")).toBe("£12,500");
    expect(formatMoney(99.5, "GBP")).toBe("£99.50");
    expect(formatMoney(12500, "EUR")).toBe("€12,500");
    expect(formatMoney(null, "GBP")).toBe("Not entered");
  });

  it("reads typed amounts, with or without symbols and commas", () => {
    expect(parseMoneyInput("£12,500")).toBe(12500);
    expect(parseMoneyInput(" 12 500.50 ")).toBe(12500.5);
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("-5")).toBeNull();
    expect(parseMoneyInput("twelve")).toBeNull();
  });
});
