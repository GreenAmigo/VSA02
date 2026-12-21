// Vendor evidence links: https:// links to documents the vendor keeps elsewhere
// (for example SharePoint). The app stores links only, never files.
import { v } from "convex/values";

export type EvidenceLink = { url: string; label?: string };

export const MAX_EVIDENCE_LINKS = 5;
export const MAX_EVIDENCE_URL_LENGTH = 2000;
export const MAX_EVIDENCE_LABEL_LENGTH = 100;

export const evidenceLinkValidator = v.object({ url: v.string(), label: v.optional(v.string()) });

/** Why a link can't be used, or null when it's fine. Shared by the screen and the server. */
export function evidenceLinkProblem(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return "Enter a link.";
  if (trimmed.length > MAX_EVIDENCE_URL_LENGTH) return "That link is too long.";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return "That doesn't look like a web link. It should start with https://";
  }
  if (parsed.protocol !== "https:") return "Only secure links starting with https:// can be added.";
  if (!parsed.hostname || !parsed.hostname.includes(".")) return "That link is missing a web address, for example https://example.com/...";
  if (parsed.username || parsed.password) return "Links can't include a username or password.";
  return null;
}

/** Checks and tidies a vendor's links before saving. Throws a plain message if any link can't be used. */
export function cleanEvidenceLinks(links: EvidenceLink[] | undefined): EvidenceLink[] | undefined {
  if (!links || links.length === 0) return undefined;
  if (links.length > MAX_EVIDENCE_LINKS) throw new Error(`Add up to ${MAX_EVIDENCE_LINKS} evidence links per requirement.`);
  const seen = new Set<string>();
  const cleaned: EvidenceLink[] = [];
  for (const link of links) {
    const problem = evidenceLinkProblem(link.url);
    if (problem) throw new Error(problem);
    const url = new URL(link.url.trim()).toString();
    if (seen.has(url)) continue;
    seen.add(url);
    const label = link.label?.trim().slice(0, MAX_EVIDENCE_LABEL_LENGTH) || undefined;
    cleaned.push(label ? { url, label } : { url });
  }
  return cleaned;
}

/** Only ever hand https links to the screen, even for old data. */
export function safeEvidenceLinks(links: EvidenceLink[] | undefined | null): EvidenceLink[] {
  return (links ?? []).filter((link) => evidenceLinkProblem(link.url) === null);
}
