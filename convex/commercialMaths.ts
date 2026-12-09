// Commercial comparison maths: pure functions, proven in commercialMaths.test.ts.
// Costs sit beside the fit score; they are never added into it.

export type CostCurrency = "GBP" | "EUR";

export const DEFAULT_COST_PERIOD_YEARS = 5;
export const MIN_COST_PERIOD_YEARS = 1;
export const MAX_COST_PERIOD_YEARS = 10;
export const MAX_COST = 1_000_000_000_000;

export function projectCostCurrency(project: { costCurrency?: CostCurrency | null } | null | undefined): CostCurrency {
  return project?.costCurrency === "EUR" ? "EUR" : "GBP";
}

export function projectCostPeriodYears(project: { costPeriodYears?: number | null } | null | undefined): number {
  const years = project?.costPeriodYears;
  return typeof years === "number" && Number.isInteger(years) && years >= MIN_COST_PERIOD_YEARS && years <= MAX_COST_PERIOD_YEARS
    ? years
    : DEFAULT_COST_PERIOD_YEARS;
}

export function assertValidPeriodYears(years: number) {
  if (!Number.isInteger(years) || years < MIN_COST_PERIOD_YEARS || years > MAX_COST_PERIOD_YEARS) {
    throw new Error(`The comparison period must be a whole number of years from ${MIN_COST_PERIOD_YEARS} to ${MAX_COST_PERIOD_YEARS}.`);
  }
}

/** Rounds to pence/cents and checks the amount is sensible. */
export function cleanCost(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be zero or more.`);
  if (value > MAX_COST) throw new Error(`${label} is too large.`);
  return Math.round(value * 100) / 100;
}

/** Total cost over the period: one-off + annual x years. */
export function periodTotal(oneOffCost: number, annualCost: number, years: number): number {
  return Math.round((oneOffCost + annualCost * years) * 100) / 100;
}

/** The vendor(s) with the lowest total; several for a tie; none when no costs are entered. */
export function pickCheapest(rows: Array<{ vendorId: string; total: number | null }>): string[] {
  const priced = rows.filter((row): row is { vendorId: string; total: number } => row.total !== null);
  if (priced.length === 0) return [];
  const lowest = Math.min(...priced.map((row) => row.total));
  return priced.filter((row) => row.total === lowest).map((row) => row.vendorId);
}
