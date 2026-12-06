import { describe, expect, it } from "vitest";
import { qualifyRequirement } from "../../src/domain/checks";
import type { Requirement } from "../../src/domain/types";

describe("qualifyRequirement", () => {
  it("flags vague wording and a missing source", () => {
    const issues = qualifyRequirement({
      id: "R1", statement: "Search must be fast", type: "functional", priority: "should", source: "",
      status: "captured", acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "",
    });
    expect(issues).toEqual([
      "Wording is vague. Name the person, the condition, and the measure.",
      "Source is missing. Who asked, or which constraint forces this?",
    ]);
  });
});

const requirement = (overrides: Partial<Requirement>): Requirement => ({
  id: "R1", statement: "", type: "non-functional", priority: "should", source: "Finance", status: "captured",
  acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "", ...overrides,
});

describe("the measure of a quality requirement", () => {
  const noMeasure = "Quality requirement has no measure. Add a number, unit, or threshold.";

  it("is a number: a unit or a noun alone is not one", () => {
    for (const statement of ["The system must be responsive for all users", "Handle requests under heavy load", "Respond within seconds", "Keep it up for days"]) {
      expect(qualifyRequirement(requirement({ statement })), statement).toContain(noMeasure);
    }
  });

  it("is met by a digit or a spelled number, in the statement or the acceptance criteria", () => {
    expect(qualifyRequirement(requirement({ statement: "Respond within 200 ms" }))).toEqual([]);
    expect(qualifyRequirement(requirement({ statement: "Serve one hundred users", source: "Ops" }))).toEqual([]);
    expect(qualifyRequirement(requirement({ statement: "Be fast under load", acceptanceCriteria: "p95 under 300 ms" }))).toEqual([
      "Wording is vague. Name the person, the condition, and the measure.",
    ]);
  });

  it("does not call a statement vague when its word carries a number", () => {
    expect(qualifyRequirement(requirement({ statement: "99.9% reliable" }))).toEqual([]);
    expect(qualifyRequirement(requirement({ statement: "Search must be fast" }))).toEqual([
      "Wording is vague. Name the person, the condition, and the measure.",
      noMeasure,
    ]);
  });

  it("asks a constraint for a number or criteria, not a unit", () => {
    const constraint = { type: "technical-constraint" as const, statement: "Must integrate with the existing user directory" };
    expect(qualifyRequirement(requirement(constraint))).toEqual(["Constraint is not testable. Say how you will know it is met."]);
    expect(qualifyRequirement(requirement({ ...constraint, acceptanceCriteria: "LDAP bind succeeds" }))).toEqual([]);
  });

  it("says an empty statement is empty", () => {
    expect(qualifyRequirement(requirement({ statement: "  " }))).toContain("Statement is empty");
  });
});

