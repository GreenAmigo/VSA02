"use client";

import { useState } from "react";
import { evidenceLinkProblem, MAX_EVIDENCE_LINKS, type EvidenceLink } from "../../convex/evidenceLinks";

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Read-only list of a vendor's evidence links. Opens in a new tab; only https links are ever shown. */
export function EvidenceLinkList({ links, className = "" }: { links: EvidenceLink[] | null | undefined; className?: string }) {
  const safe = (links ?? []).filter((link) => evidenceLinkProblem(link.url) === null);
  if (safe.length === 0) return null;
  return (
    <div className={className}>
      <p className="text-[13px] text-slate-600">Evidence links:</p>
      <ul className="mt-1 space-y-1">
        {safe.map((link) => (
          <li key={link.url} className="text-[13px]">
            <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-sky-700 underline hover:text-sky-900">
              {link.label || hostOf(link.url)}
            </a>
            {link.label ? <span className="ml-1 text-slate-500">({hostOf(link.url)})</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** For vendors: add and remove evidence links on one requirement. */
export function EvidenceLinkEditor({ links, onChange, disabled }: { links: EvidenceLink[]; onChange: (links: EvidenceLink[]) => void; disabled?: boolean }) {
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const add = () => {
    const issue = evidenceLinkProblem(url);
    if (issue) {
      setProblem(issue);
      return;
    }
    if (links.length >= MAX_EVIDENCE_LINKS) {
      setProblem(`Add up to ${MAX_EVIDENCE_LINKS} evidence links per requirement.`);
      return;
    }
    if (links.some((link) => link.url === url.trim())) {
      setProblem("That link is already added.");
      return;
    }
    onChange([...links, label.trim() ? { url: url.trim(), label: label.trim() } : { url: url.trim() }]);
    setUrl("");
    setLabel("");
    setProblem(null);
  };

  const input = "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-600 disabled:opacity-70";
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-sm font-medium text-slate-900">Evidence links (optional)</p>
      <p className="mt-0.5 text-[13px] text-slate-600">
        Link to documents such as a product sheet or certificate. Use https:// links only, and check scorers can open them: links that need your own sign-in won't work for them.
      </p>
      {links.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {links.map((link) => (
            <li key={link.url} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[13px]">
              <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 break-all text-sky-700 underline">
                {link.label || hostOf(link.url)}
              </a>
              <button
                type="button"
                onClick={() => onChange(links.filter((item) => item.url !== link.url))}
                disabled={disabled}
                aria-label={`Remove link ${link.label || link.url}`}
                className="rounded-lg border border-slate-300 px-2 py-0.5 text-slate-700 hover:border-rose-400 hover:text-rose-800 disabled:opacity-60"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {links.length < MAX_EVIDENCE_LINKS ? (
        <div className="mt-2 flex flex-col gap-2 md:flex-row">
          <input
            value={url}
            onChange={(event) => { setUrl(event.target.value); setProblem(null); }}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }}
            disabled={disabled}
            placeholder="https://..."
            aria-label="Evidence link"
            className={`${input} flex-1`}
          />
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            disabled={disabled}
            placeholder="Name (optional)"
            aria-label="Link name"
            className={`${input} md:w-48`}
          />
          <button type="button" onClick={add} disabled={disabled} className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-800 hover:border-sky-500 disabled:opacity-60">
            Add link
          </button>
        </div>
      ) : null}
      {problem ? <p role="alert" className="mt-1 text-[13px] text-rose-700">{problem}</p> : null}
    </div>
  );
}
