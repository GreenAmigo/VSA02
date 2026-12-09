import { describe, expect, test } from "vitest";
import { cleanCost, periodTotal, pickCheapest, projectCostCurrency, projectCostPeriodYears } from "./commercialMaths";

describe("commercial comparison maths", () => {
  test("total = one-off + annual x years", () => {
    expect(periodTotal(25000, 12000, 5)).toBe(85000);
    expect(periodTotal(0, 9999.99, 3)).toBe(29999.97);
  });

  test("lowest total wins, ties are kept, missing costs are ignored", () => {
    expect(pickCheapest([{ vendorId: "a", total: 85000 }, { vendorId: "b", total: 70000 }, { vendorId: "c", total: null }])).toEqual(["b"]);
    expect(pickCheapest([{ vendorId: "a", total: 100 }, { vendorId: "b", total: 100 }])).toEqual(["a", "b"]);
    expect(pickCheapest([{ vendorId: "a", total: null }])).toEqual([]);
  });

  test("defaults: pounds and five years", () => {
    expect(projectCostCurrency({})).toBe("GBP");
    expect(projectCostCurrency({ costCurrency: "EUR" })).toBe("EUR");
    expect(projectCostPeriodYears({})).toBe(5);
    expect(projectCostPeriodYears({ costPeriodYears: 3 })).toBe(3);
  });

  test("costs are rounded to pence and can't be negative", () => {
    expect(cleanCost(10.005, "Cost")).toBe(10.01);
    expect(() => cleanCost(-1, "The annual cost")).toThrow("The annual cost must be zero or more.");
  });
});
