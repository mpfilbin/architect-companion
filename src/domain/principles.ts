import type { Principle, PrincipleCategory, PrincipleStatus } from "./types";

export const PRINCIPLE_CATEGORIES: { value: PrincipleCategory; label: string }[] = [
  { value: "general", label: "General" },
  { value: "business", label: "Business" },
  { value: "data", label: "Data" },
  { value: "application", label: "Application" },
  { value: "technology", label: "Technology" },
];

export const PRINCIPLE_STATUSES: { value: PrincipleStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "accepted", label: "Accepted" },
  { value: "retired", label: "Retired" },
];

/** A new principle, numbered one past the highest. */
export function blankPrinciple(items: Principle[]): Principle {
  const next = items.reduce((max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
  return {
    id: `PRN-${String(next).padStart(3, "0")}`,
    name: "",
    category: "general",
    statement: "",
    rationale: "",
    implications: "",
    status: "proposed",
    owner: "",
    links: [],
    notes: "",
  };
}

/** An accepted principle nobody can argue for or act on: it says neither why it holds nor what it asks. */
export function isUnexplained(item: Principle): boolean {
  return item.status === "accepted" && (!item.rationale.trim() || !item.implications.trim());
}
