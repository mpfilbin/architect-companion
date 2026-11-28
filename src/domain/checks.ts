import type { Requirement } from "./types";

const VAGUE =
  /\b(fast|quick|slow|user-friendly|easy to use|easy|robust|flexible|intuitive|seamless|efficient|scalable|reliable|secure|performant|high quality|state of the art|appropriate|reasonable|good|better|etc|and so on|as needed)\b/i;

const MEASURE = /\d|\b(ms|milliseconds?|seconds?|minutes?|hours?|days?|%|percent|rps|tps|users?|requests?|nines)\b/i;

export interface RequirementFlag {
  id: string;
  issues: string[];
}

export function qualifyRequirement(item: Requirement): string[] {
  const issues: string[] = [];
  const text = `${item.statement} ${item.acceptanceCriteria}`;
  if (!item.statement.trim()) issues.push("Statement is empty");
  if (VAGUE.test(item.statement)) issues.push("Wording is vague. Name the person, the condition, and the measure.");
  if (!item.source.trim()) issues.push("Source is missing. Who asked, or which constraint forces this?");
  if (item.type === "non-functional" && !MEASURE.test(text)) {
    issues.push("Quality requirement has no measure. Add a number, unit, or threshold.");
  }
  if (item.priority === "must" && item.type === "functional" && !item.acceptanceCriteria.trim()) {
    issues.push("A must-have needs acceptance criteria.");
  }
  if (
    (item.type === "business-constraint" || item.type === "technical-constraint") &&
    item.acceptanceCriteria.trim().length === 0 &&
    !MEASURE.test(item.statement)
  ) {
    issues.push("Constraint is not testable. Say how you will know it is met.");
  }
  return issues;
}

export function qualifyAll(items: Requirement[]): RequirementFlag[] {
  return items
    .map((item) => ({ id: item.id, issues: qualifyRequirement(item) }))
    .filter((item) => item.issues.length > 0);
}
