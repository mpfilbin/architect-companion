import type { Level, Stakeholder } from "./types";

export const LEVELS: { value: Level; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const RANK: Record<Level, number> = { high: 2, medium: 1, low: 0 };

/** One cell of the influence and interest grid. */
export interface GridFilter {
  influence: Level;
  interest: Level;
}

/** A new stakeholder, numbered one past the highest. */
export function blankStakeholder(items: Stakeholder[]): Stakeholder {
  const next = items.reduce((max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
  return { id: `STK-${String(next).padStart(3, "0")}`, name: "", role: "", concerns: "", influence: "medium", interest: "medium", links: [], notes: "" };
}

/** Most influential first, then most interested, then by id (numerically, so STK-1000 follows STK-999). */
export function sortedStakeholders(items: Stakeholder[]): Stakeholder[] {
  return [...items].sort(
    (a, b) => RANK[b.influence] - RANK[a.influence] || RANK[b.interest] - RANK[a.interest] || a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
}

export function matchesGrid(item: Stakeholder, filter: GridFilter): boolean {
  return item.influence === filter.influence && item.interest === filter.interest;
}

/** A stakeholder who can sway the project, but whose concerns nobody has written down. */
export function isUnheard(item: Stakeholder): boolean {
  return item.influence === "high" && !item.concerns.trim();
}

export function stakeholderSubtitle(items: Stakeholder[]): string {
  if (items.length === 0) return "No stakeholders yet";
  const high = items.filter((item) => item.influence === "high").length;
  return `${items.length} ${items.length === 1 ? "stakeholder" : "stakeholders"}, ${high} high influence`;
}
