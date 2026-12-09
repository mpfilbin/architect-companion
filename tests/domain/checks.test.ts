import { describe, expect, it } from "vitest";
import { qualifyRequirement } from "../../src/domain/checks";
import type { Requirement } from "../../src/domain/types";

const requirement = (overrides: Partial<Requirement>): Requirement => ({
  id: "R1", statement: "", type: "non-functional", priority: "should", source: "Finance", status: "captured",
  acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "", ...overrides,
});

const VAGUE = "Wording is vague. Name the person, the condition, and the measure.";
const NO_MEASURE = "Quality requirement has no measure. Add a number, unit, or threshold.";

describe("Qualifying a requirement", () => {
  describe("when the wording is vague and the source is missing", () => {
    it("flags the wording, then the source", () => {
      const issues = qualifyRequirement(requirement({ statement: "Search must be fast", type: "functional", source: "" }));
      expect(issues).toEqual([VAGUE, "Source is missing. Who asked, or which constraint forces this?"]);
    });
  });

  describe("when a quality requirement has no number", () => {
    it.each([
      "The system must be responsive for all users",
      "Handle requests under heavy load",
      "Respond within seconds",
      "Keep it up for days",
    ])("flags that %j has no measure, since a unit or a noun alone is not one", (statement) => {
      expect(qualifyRequirement(requirement({ statement }))).toContain(NO_MEASURE);
    });
  });

  describe("when a quality requirement has a measure", () => {
    it("is met by a digit in the statement", () => {
      expect(qualifyRequirement(requirement({ statement: "Respond within 200 ms" }))).toEqual([]);
    });

    it("is met by a spelled number in the statement", () => {
      expect(qualifyRequirement(requirement({ statement: "Serve one hundred users", source: "Ops" }))).toEqual([]);
    });

    it("is met by a number in the acceptance criteria, though the wording is still vague", () => {
      expect(qualifyRequirement(requirement({ statement: "Be fast under load", acceptanceCriteria: "p95 under 300 ms" }))).toEqual([VAGUE]);
    });
  });

  describe("when a vague word carries a number", () => {
    it("does not call the statement vague", () => {
      expect(qualifyRequirement(requirement({ statement: "99.9% reliable" }))).toEqual([]);
    });
  });

  describe("when a statement has a vague word and no number", () => {
    it("flags the wording and the missing measure", () => {
      expect(qualifyRequirement(requirement({ statement: "Search must be fast" }))).toEqual([VAGUE, NO_MEASURE]);
    });
  });

  describe("when a constraint has no acceptance criteria", () => {
    const constraint = { type: "technical-constraint" as const, statement: "Must integrate with the existing user directory" };

    it("asks how it will be known to be met, not for a unit", () => {
      expect(qualifyRequirement(requirement(constraint))).toEqual(["Constraint is not testable. Say how you will know it is met."]);
    });

    it("is satisfied once it has criteria", () => {
      expect(qualifyRequirement(requirement({ ...constraint, acceptanceCriteria: "LDAP bind succeeds" }))).toEqual([]);
    });
  });

  describe("when the statement is blank", () => {
    it("says it is empty", () => {
      expect(qualifyRequirement(requirement({ statement: "  " }))).toContain("Statement is empty");
    });
  });
});
