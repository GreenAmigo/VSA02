import { describe, expect, it } from "vitest";
import { describeDeadline } from "./todoDeadline";

const now = new Date(2026, 11, 9, 10, 0).getTime(); // 9 Dec 2026, 10:00 local

describe("deadline words", () => {
  it("handles no deadline", () => {
    expect(describeDeadline(null, now)).toBeNull();
  });
  it("counts days ahead by calendar day", () => {
    expect(describeDeadline(new Date(2026, 11, 9, 17, 0).getTime(), now)).toEqual({ text: "Due today", tone: "soon" });
    expect(describeDeadline(new Date(2026, 11, 10, 9, 0).getTime(), now)).toEqual({ text: "Due tomorrow", tone: "soon" });
    expect(describeDeadline(new Date(2026, 11, 12, 9, 0).getTime(), now)).toEqual({ text: "Due in 3 days", tone: "soon" });
    expect(describeDeadline(new Date(2026, 11, 20, 9, 0).getTime(), now)).toEqual({ text: "Due in 11 days", tone: "later" });
  });
  it("says how overdue", () => {
    expect(describeDeadline(new Date(2026, 11, 9, 8, 0).getTime(), now)).toEqual({ text: "Deadline passed today", tone: "overdue" });
    expect(describeDeadline(new Date(2026, 11, 8, 17, 0).getTime(), now)).toEqual({ text: "Overdue by 1 day", tone: "overdue" });
    expect(describeDeadline(new Date(2026, 11, 5, 17, 0).getTime(), now)).toEqual({ text: "Overdue by 4 days", tone: "overdue" });
  });
});
