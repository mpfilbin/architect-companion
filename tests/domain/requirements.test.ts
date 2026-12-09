import { describe, expect, it } from "vitest";
import { blankRequirement, promoteIfQualified, REQUIREMENT_TYPES } from "../../src/domain/requirements";
import type { Requirement } from "../../src/domain/types";

const req = (id: string, overrides: Partial<Requirement> = {}): Requirement => ({
  id, statement: "Export invoices as CSV within 2 seconds", type: "functional", priority: "should",
  source: "Finance", status: "captured", acceptanceCriteria: "Given…", linkedCharacteristics: [],
  adrIds: [], notes: "", ...overrides,
});

describe("Starting a blank requirement", () => {
  describe("when there are no requirements yet", () => {
    it("numbers a functional one REQ-001", () => {
      expect(blankRequirement("functional", []).id).toBe("REQ-001");
    });
  });

  describe("when the type is a business constraint", () => {
    it("uses the CON prefix with the next number from the shared counter", () => {
      expect(blankRequirement("business-constraint", [req("REQ-001")]).id).toBe("CON-002");
    });
  });

  describe("when the type is a technical constraint", () => {
    it("continues from the highest number across prefixes", () => {
      expect(blankRequirement("technical-constraint", [req("REQ-001"), req("CON-007")]).id).toBe("CON-008");
    });
  });

  describe("when the type is an assumption", () => {
    it("uses the ASM prefix", () => {
      expect(blankRequirement("assumption", [req("ASM-003")]).id).toBe("ASM-004");
    });
  });

  describe("when an existing id does not follow the pattern", () => {
    it("ignores it when numbering", () => {
      expect(blankRequirement("non-functional", [req("weird")]).id).toBe("REQ-001");
    });
  });

  describe("when the type is functional", () => {
    it("defaults the priority to must", () => {
      expect(blankRequirement("functional", []).priority).toBe("must");
    });

    it("starts captured", () => {
      expect(blankRequirement("functional", []).status).toBe("captured");
    });

    it("starts with an empty statement", () => {
      expect(blankRequirement("functional", []).statement).toBe("");
    });
  });

  describe("when the type is an assumption and notes are given", () => {
    it("defaults the priority to should", () => {
      expect(blankRequirement("assumption", [], "Who pays?").priority).toBe("should");
    });

    it("carries the notes", () => {
      expect(blankRequirement("assumption", [], "Who pays?").notes).toBe("Who pays?");
    });
  });
});

describe("The requirement types", () => {
  it("have the app's labels", () => {
    expect(REQUIREMENT_TYPES.map((t) => t.label)).toEqual([
      "Functional", "Non-functional", "Business constraint", "Technical constraint", "Assumption",
    ]);
  });
});

describe("Promoting a requirement", () => {
  describe("when it is captured and has no flags", () => {
    it("becomes qualified", () => {
      expect(promoteIfQualified(req("REQ-001")).status).toBe("qualified");
    });
  });

  describe("when it is captured but flagged for a missing source", () => {
    it("stays captured", () => {
      expect(promoteIfQualified(req("REQ-001", { source: "" })).status).toBe("captured");
    });
  });

  describe("when it is not captured", () => {
    it("keeps its status", () => {
      expect(promoteIfQualified(req("REQ-001", { status: "accepted" })).status).toBe("accepted");
    });
  });
});
