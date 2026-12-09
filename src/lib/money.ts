// Money formatting for the commercial comparison (one currency per project).
export type CostCurrency = "GBP" | "EUR";

export function formatMoney(value: number | null | undefined, currency: CostCurrency) {
  if (value === null || value === undefined) return "Not entered";
  return new Intl.NumberFormat(currency === "EUR" ? "en-IE" : "en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** Reads what someone typed ("£12,500", "12 500.50") as a number, or null if it isn't one. */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.replace(/[£€,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}
