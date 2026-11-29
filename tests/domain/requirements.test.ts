import { describe, expect, it } from "vitest";
import { blankRequirement, promoteIfQualified, REQUIREMENT_TYPES } from "../../src/domain/requirements";
import type { Requirement } from "../../src/domain/types";

const req = (id: string, overrides: Partial<Requirement> = {}): Requirement => ({
  id, statement: "Export invoices as CSV within 2 seconds", type: "functional", priority: "should",
  source: "Finance", status: "captured", acceptanceCriteria: "Given…", linkedCharacteristics: [],
  adrIds: [], notes: "", ...overrides,
});

describe("blankRequirement", () => {
  it("uses REQ/CON/ASM prefixes with one counter shared across prefixes (app parity)", () => {
    expect(blankRequirement("functional", []).id).toBe("REQ-001");
    expect(blankRequirement("business-constraint", [req("REQ-001")]).id).toBe("CON-002");
    expect(blankRequirement("technical-constraint", [req("REQ-001"), req("CON-007")]).id).toBe("CON-008");
    expect(blankRequirement("assumption", [req("ASM-003")]).id).toBe("ASM-004");
    expect(blankRequirement("non-functional", [req("weird")]).id).toBe("REQ-001");
  });

  it("defaults priority by type, status captured, and carries notes", () => {
    expect(blankRequirement("functional", [])).toMatchObject({ priority: "must", status: "captured", statement: "", notes: "" });
    expect(blankRequirement("assumption", [], "Who pays?")).toMatchObject({ priority: "should", notes: "Who pays?" });
  });

  it("has the app's type labels", () => {
    expect(REQUIREMENT_TYPES.map((t) => t.label)).toEqual([
      "Functional", "Non-functional", "Business constraint", "Technical constraint", "Assumption",
    ]);
  });
});

describe("promoteIfQualified", () => {
  it("promotes a clean captured requirement to qualified", () => {
    expect(promoteIfQualified(req("REQ-001")).status).toBe("qualified");
  });
  it("leaves flagged or non-captured requirements alone", () => {
    expect(promoteIfQualified(req("REQ-001", { source: "" })).status).toBe("captured");
    expect(promoteIfQualified(req("REQ-001", { status: "accepted" })).status).toBe("accepted");
  });
});
