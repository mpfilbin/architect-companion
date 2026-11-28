import { describe, expect, it } from "vitest";
import { qualifyRequirement } from "../../src/domain/checks";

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
