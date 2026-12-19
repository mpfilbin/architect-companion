import { beforeEach, describe, expect, it } from "vitest";
import { summarize } from "../../src/domain/summary";
import type { ProjectSummary } from "../../src/domain/types";
import { emptySnapshot, sampleAdr } from "../support/fixtures";
import { blankPrinciple } from "../../src/principles/model/principles";

describe("Summarizing a project", () => {
  describe("when every module has content", () => {
    let summary: ProjectSummary;

    beforeEach(() => {
      const snapshot = emptySnapshot();
      snapshot.adrs = [sampleAdr()];
      snapshot.diagramCount = 2;
      snapshot.sketchCount = 3;
      snapshot.noteCount = 4;
      snapshot.architecture.primaryStyleId = "layered";
      snapshot.quality.items = [
        {
          id: "q1", catalogId: "performance", name: "Performance", category: "", definition: "",
          priority: "high", driving: true,
          scenario: { source: "", stimulus: "", environment: "", response: "", measure: "" },
          adrIds: [], notes: "",
        },
      ];
      summary = summarize("Projects/Payments", snapshot);
    });

    it("keeps the folder path", () => {
      expect(summary.folderPath).toBe("Projects/Payments");
    });

    it("names the project after its folder", () => {
      expect(summary.name).toBe("Payments");
    });

    it("reports the primary architecture style", () => {
      expect(summary.primaryStyleId).toBe("layered");
    });

    it("lists the driving characteristics", () => {
      expect(summary.drivingCharacteristics).toEqual(["Performance"]);
    });

    it("counts every module", () => {
      expect(summary.counts).toMatchObject({ decisions: 1, characteristics: 1, requirements: 0, risks: 0, diagrams: 2, sketches: 3, notes: 4, blocks: 0 });
    });
  });
});

describe("Counting principles in the summary", () => {
  describe("when the project has a principle", () => {
    const snapshot = () => ({ ...emptySnapshot(), principles: { items: [blankPrinciple([])] } });

    it("counts it", () => {
      expect(summarize("P", snapshot()).counts.principles).toBe(1);
    });
  });
});
