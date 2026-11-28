import { describe, expect, it } from "vitest";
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

describe("danglingLinks", () => {
  it("keeps ids no decision has", () => {
    expect(danglingLinks(["0001", "0002"], [sampleAdr()])).toEqual(["0002"]);
  });
});
