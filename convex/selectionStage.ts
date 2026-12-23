// Selection stages. A project starts at "rfp": vendors answer, scorers don't score yet.
// An admin moves it to "demos" and shortlists vendors; scorers then score the shortlisted
// vendors, after seeing their demos. Older projects (no stage stored) count as "demos" with
// every vendor shortlisted, so nothing changes for them.

export type SelectionStage = "rfp" | "demos";

export function projectSelectionStage(project: { selectionStage?: SelectionStage | null } | null | undefined): SelectionStage {
  return project?.selectionStage === "rfp" ? "rfp" : "demos";
}

export function isScoringOpen(project: { selectionStage?: SelectionStage | null } | null | undefined) {
  return projectSelectionStage(project) === "demos";
}

export const SCORING_NOT_OPEN = "Scoring opens once the project moves to the Demos stage.";
export const VENDOR_NOT_SHORTLISTED = "This vendor wasn't shortlisted for the demos, so it isn't scored.";
