import { describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { blankReview } from "../../src/domain/reviews";
import { blankStakeholder } from "../../src/domain/stakeholders";
import { blankWorkPackage } from "../../src/domain/roadmap";
import { danglingLinks, referencesTo } from "../../src/domain/traceability";
import { emptyData, sampleAdr } from "../support/fixtures";
import { blankPrinciple, type Principle } from "../../src/principles/model/principles";

describe("Listing what refers to a decision", () => {
  describe("when requirements and trade-offs link to it", () => {
    const references = () => {
      const data = emptyData();
      const adr = sampleAdr();
      data.requirements.items = [
        { id: "R1", statement: "Export CSV", type: "functional", priority: "must", source: "x", status: "captured",
          acceptanceCriteria: "", linkedCharacteristics: [], adrIds: ["0001"], notes: "" },
      ];
      data.quality.tradeoffs = [
        { id: "t1", leftId: "performance", rightId: "security", decision: "", adrFileName: adr.fileName },
      ];
      return referencesTo(adr, data);
    };

    it("lists the requirement", () => {
      expect(references().map((ref) => [ref.kind, ref.title])).toContainEqual(["Requirement", "R1 Export CSV"]);
    });

    it("lists the trade-off", () => {
      expect(references().map((ref) => [ref.kind, ref.title])).toContainEqual(["Trade-off", "Performance vs Security"]);
    });

    it("lists the requirement before the trade-off", () => {
      expect(references().map((ref) => ref.kind)).toEqual(["Requirement", "Trade-off"]);
    });
  });

  describe("when governance, stakeholders and the roadmap link to it", () => {
    const references = () => {
      const data = emptyData();
      const adr = sampleAdr();
      const links = [{ kind: "decision", id: adr.id }];
      data.reviews.items = [
        { ...blankReview([]), id: "REV-001", name: "Gate", links },
        { ...blankReview([]), id: "REV-002", name: "Other", links: [{ kind: "decision", id: "0099" }] },
      ];
      data.changeRequests.items = [{ ...blankChangeRequest([]), id: "CR-001", name: "Move", links }];
      data.stakeholders.items = [{ ...blankStakeholder([]), id: "STK-001", name: "Ada", links }];
      data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001", name: "Split", links }];
      return referencesTo(adr, data);
    };

    it("lists a review, change request, stakeholder and work package, each with where to find it", () => {
      expect(references().map((ref) => [ref.kind, ref.title, ref.to])).toEqual([
        ["Compliance review", "REV-001 Gate", "/governance"],
        ["Change request", "CR-001 Move", "/governance/changes"],
        ["Stakeholder", "STK-001 Ada", "/vision/stakeholders"],
        ["Work package", "WP-001 Split", "/roadmap"],
      ]);
    });

    it("leaves out a review that links to another decision", () => {
      expect(references().map((ref) => ref.title)).not.toContain("REV-002 Other");
    });
  });
});

describe("Finding links to decisions that do not exist", () => {
  describe("when some ids name no decision", () => {
    it("keeps only those ids", () => {
      expect(danglingLinks(["0001", "0002"], [sampleAdr()])).toEqual(["0002"]);
    });
  });
});

describe("Listing the principles that refer to a decision", () => {
  const aPrinciple = (overrides: Partial<Principle> = {}): Principle => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", ...overrides });

  describe("when one principle links to it and another does not", () => {
    const data = () => ({ ...emptyData(), adrs: [sampleAdr()], principles: { items: [aPrinciple({ links: [{ kind: "decision", id: "0001" }] }), aPrinciple({ id: "PRN-002" })] } });

    it("lists only the one that links", () => {
      expect(referencesTo(data().adrs[0], data())).toEqual([{ key: "prn-PRN-001", kind: "Principle", title: "PRN-001 Buy before build", to: "/principles" }]);
    });
  });
});
