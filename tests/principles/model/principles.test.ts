import { describe, expect, it } from "vitest";
import { blankPrinciple, isUnexplained, normalizePrinciples, type Principle } from "../../../src/principles/model/principles";

const principle = (overrides: Partial<Principle> = {}): Principle => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", ...overrides });

describe("The principles model", () => {
  describe("Numbering and starting a principle", () => {
    describe("when there are no principles", () => {
      it("numbers the first PRN-001", () => {
        expect(blankPrinciple([]).id).toBe("PRN-001");
      });

      it("starts it general and proposed, with no links", () => {
        expect(blankPrinciple([])).toMatchObject({ category: "general", status: "proposed", links: [] });
      });
    });

    describe("when there are principles", () => {
      it("numbers a new one past the highest", () => {
        expect(blankPrinciple([principle({ id: "PRN-007" }), principle({ id: "PRN-002" })]).id).toBe("PRN-008");
      });
    });
  });

  describe("Checking whether a principle is unexplained", () => {
    describe("when it is only proposed", () => {
      it("returns false", () => {
        expect(isUnexplained(principle())).toBe(false);
      });
    });

    describe("when it is accepted", () => {
      it("returns true with no implications", () => {
        expect(isUnexplained(principle({ status: "accepted", rationale: "r" }))).toBe(true);
      });

      it("returns false with a rationale and implications", () => {
        expect(isUnexplained(principle({ status: "accepted", rationale: "r", implications: "i" }))).toBe(false);
      });
    });
  });

  describe("Reading principles from a file", () => {
    describe("when a principle has an unknown category and links of several shapes", () => {
      it("loads with defaults, keeping links of kinds it does not know and dropping malformed ones", () => {
        const doc = normalizePrinciples({ items: [{ id: "PRN-001", category: "odd", links: [{ kind: "stakeholder", id: "STK-001" }, { kind: "decision" }, "x"] }] });
        expect(doc.items).toEqual([{ ...blankPrinciple([]), links: [{ kind: "stakeholder", id: "STK-001" }] }]);
      });
    });

    describe("when an entry has no id", () => {
      it("drops it", () => {
        expect(normalizePrinciples({ items: [{ name: "no id" }] }).items).toEqual([]);
      });
    });

    describe("when there is no document", () => {
      it("returns no items", () => {
        expect(normalizePrinciples(null)).toEqual({ items: [] });
      });
    });
  });
});
