import type { Requirement } from "./types";

const VAGUE =
  /\b(fast|quick|slow|user-friendly|easy to use|easy|robust|flexible|intuitive|seamless|efficient|scalable|reliable|secure|performant|high quality|state of the art|appropriate|reasonable|good|better|etc|and so on|as needed)\b/i;

/**
 * A measure is a number: a digit, or a spelled one. A unit alone ("users", "requests", "seconds") is not one, so
 * "responsive for all users" does not pass for a quality target.
 */
const MEASURE = /\d|\b(two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|fifty|hundred|thousand|million|billion)\b/i;

export interface RequirementFlag {
  id: string;
  issues: string[];
}

export function qualifyRequirement(item: Requirement): string[] {
  const issues: string[] = [];
  const text = `${item.statement} ${item.acceptanceCriteria}`;
  if (!item.statement.trim()) issues.push("Statement is empty");
  // A word such as "reliable" next to a number ("99.9% reliable") is made specific by it.
  if (VAGUE.test(item.statement) && !MEASURE.test(item.statement)) issues.push("Wording is vague. Name the person, the condition, and the measure.");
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
