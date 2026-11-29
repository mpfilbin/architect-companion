import { qualifyRequirement } from "./checks";
import type { Moscow, Requirement, RequirementStatus, RequirementType } from "./types";

// Labels and defaults ported from $APP/renderer/views/requirements-view.tsx.
export const REQUIREMENT_TYPES: { value: RequirementType; label: string }[] = [
  { value: "functional", label: "Functional" },
  { value: "non-functional", label: "Non-functional" },
  { value: "business-constraint", label: "Business constraint" },
  { value: "technical-constraint", label: "Technical constraint" },
  { value: "assumption", label: "Assumption" },
];

export const REQUIREMENT_PRIORITIES: { value: Moscow; label: string }[] = [
  { value: "must", label: "Must" },
  { value: "should", label: "Should" },
  { value: "could", label: "Could" },
  { value: "wont", label: "Won't" },
];

export const REQUIREMENT_STATUSES: { value: RequirementStatus; label: string }[] = [
  { value: "captured", label: "Captured" },
  { value: "qualified", label: "Qualified" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
];

/** A new requirement. The number is one past the highest across all prefixes (app parity). */
export function blankRequirement(type: RequirementType, items: Requirement[], notes = ""): Requirement {
  const prefix = type.includes("constraint") ? "CON" : type === "assumption" ? "ASM" : "REQ";
  const next =
    items.reduce((max, item) => Math.max(max, Number.parseInt(item.id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
  return {
    id: `${prefix}-${String(next).padStart(3, "0")}`,
    statement: "",
    type,
    priority: type === "assumption" ? "should" : "must",
    source: "",
    status: "captured",
    acceptanceCriteria: "",
    linkedCharacteristics: [],
    adrIds: [],
    notes,
  };
}

/** On save, a captured requirement with no quality issues becomes qualified (app parity). */
export function promoteIfQualified(item: Requirement): Requirement {
  return item.status === "captured" && qualifyRequirement(item).length === 0 ? { ...item, status: "qualified" } : item;
}

/** Requirements captured from an elicitation question: Capture puts the question in the notes, so match on that. */
export function requirementsForQuestion(question: string, items: Requirement[]): Requirement[] {
  const needle = question.trim();
  return needle ? items.filter((item) => item.notes.includes(needle)) : [];
}
