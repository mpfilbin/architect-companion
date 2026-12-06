import { describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { blankReview } from "../../src/domain/reviews";
import { blankStakeholder } from "../../src/domain/stakeholders";
import { blankWorkPackage } from "../../src/domain/roadmap";
import { danglingLinks, referencesTo } from "../../src/domain/traceability";
import { emptyData, sampleAdr } from "../support/fixtures";

describe("referencesTo", () => {
  it("lists requirements, quality items and trade-offs that link to the decision", () => {
    const data = emptyData();
    const adr = sampleAdr();
    data.requirements.items = [
      { id: "R1", statement: "Export CSV", type: "functional", priority: "must", source: "x", status: "captured",
        acceptanceCriteria: "", linkedCharacteristics: [], adrIds: ["0001"], notes: "" },
    ];
    data.quality.tradeoffs = [
      { id: "t1", leftId: "performance", rightId: "security", decision: "", adrFileName: adr.fileName },
    ];
    expect(referencesTo(adr, data).map((ref) => [ref.kind, ref.title])).toEqual([
      ["Requirement", "R1 Export CSV"],
      ["Trade-off", "Performance vs Security"],
    ]);
  });
});

describe("referencesTo for governance, stakeholders and the roadmap", () => {
  it("lists a review, change request, stakeholder and work package that link to the decision", () => {
    const data = emptyData();
    const adr = sampleAdr();
    const links = [{ kind: "decision", id: adr.id }];
    data.reviews.items = [{ ...blankReview([]), id: "REV-001", name: "Gate", links }];
    data.changeRequests.items = [{ ...blankChangeRequest([]), id: "CR-001", name: "Move", links }];
    data.stakeholders.items = [{ ...blankStakeholder([]), id: "STK-001", name: "Ada", links }];
    data.roadmap.workPackages = [{ ...blankWorkPackage([]), id: "WP-001", name: "Split", links }];
    data.reviews.items.push({ ...blankReview([]), id: "REV-002", name: "Other", links: [{ kind: "decision", id: "0099" }] });
    expect(referencesTo(adr, data).map((ref) => [ref.kind, ref.title, ref.to])).toEqual([
      ["Compliance review", "REV-001 Gate", "/governance"],
      ["Change request", "CR-001 Move", "/governance/changes"],
      ["Stakeholder", "STK-001 Ada", "/vision/stakeholders"],
      ["Work package", "WP-001 Split", "/roadmap"],
    ]);
  });
});

describe("danglingLinks", () => {
  it("keeps ids no decision has", () => {
    expect(danglingLinks(["0001", "0002"], [sampleAdr()])).toEqual(["0002"]);
  });
});
