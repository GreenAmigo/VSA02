// Kept on its own (no spreadsheet library) so the dashboard can use it cheaply.

/** "Fails 2 Musts · 1 Must only partly met", or "" when there is nothing to warn about. A warning, never a disqualification. */
export function mustWarning(check: { failed: string[]; partly: string[] } | undefined) {
  if (!check) return "";
  const parts: string[] = [];
  if (check.failed.length > 0) parts.push(`Fails ${check.failed.length} ${check.failed.length === 1 ? "Must" : "Musts"} (${check.failed.join(", ")})`);
  if (check.partly.length > 0) parts.push(`${check.partly.length} ${check.partly.length === 1 ? "Must" : "Musts"} only partly met (${check.partly.join(", ")})`);
  return parts.join(" · ");
}
