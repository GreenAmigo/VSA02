// Turns a deadline date into plain words, worked out in the browser
// (the server never reads the clock for live queries).
const DAY = 24 * 60 * 60 * 1000;

export type DeadlineLabel = { text: string; tone: "overdue" | "soon" | "later" };

export function describeDeadline(deadlineAt: number | null | undefined, now: number): DeadlineLabel | null {
  if (typeof deadlineAt !== "number") return null;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfDeadlineDay = new Date(deadlineAt);
  startOfDeadlineDay.setHours(0, 0, 0, 0);
  const days = Math.round((startOfDeadlineDay.getTime() - startOfToday.getTime()) / DAY);

  if (deadlineAt < now) {
    if (days === 0) return { text: "Deadline passed today", tone: "overdue" };
    const late = Math.max(1, -days);
    return { text: `Overdue by ${late} ${late === 1 ? "day" : "days"}`, tone: "overdue" };
  }
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", tone: "soon" };
  return { text: `Due in ${days} days`, tone: days <= 3 ? "soon" : "later" };
}
