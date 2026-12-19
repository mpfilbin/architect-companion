import { type ItemLink, normalizeLink } from "../../kernel/item-link";
import { asString, isRecord, list, oneOf } from "../../kernel/read-values";

export type PrincipleCategory = "general" | "business" | "data" | "application" | "technology";
export type PrincipleStatus = "proposed" | "accepted" | "retired";

export interface Principle {
  id: string;
  name: string;
  category: PrincipleCategory;
  statement: string;
  rationale: string;
  implications: string;
  status: PrincipleStatus;
  owner: string;
  links: ItemLink[];
  notes: string;
}

export interface PrinciplesDoc {
  items: Principle[];
}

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

const PRINCIPLE_CATEGORY_IDS = ["general", "business", "data", "application", "technology"] as const;
const PRINCIPLE_STATUS_IDS = ["proposed", "accepted", "retired"] as const;

function normalizePrinciple(value: unknown): Principle | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  return {
    id: value.id,
    name: asString(value.name),
    category: oneOf(value.category, PRINCIPLE_CATEGORY_IDS, "general"),
    statement: asString(value.statement),
    rationale: asString(value.rationale),
    implications: asString(value.implications),
    status: oneOf(value.status, PRINCIPLE_STATUS_IDS, "proposed"),
    owner: asString(value.owner),
    links: list(value.links, normalizeLink),
    notes: asString(value.notes),
  };
}

export function normalizePrinciples(value: unknown): PrinciplesDoc {
  const record = isRecord(value) ? value : {};
  return { items: list(record.items, normalizePrinciple) };
}
