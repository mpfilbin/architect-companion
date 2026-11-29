import { describe, expect, it } from "vitest";
import { summarize } from "../../src/domain/summary";
import { emptySnapshot, sampleAdr } from "../support/fixtures";

describe("summarize", () => {
  it("counts every module and lists driving characteristics", () => {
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
    const summary = summarize("Projects/Payments", snapshot);
    expect(summary).toMatchObject({
      folderPath: "Projects/Payments",
      name: "Payments",
      primaryStyleId: "layered",
      drivingCharacteristics: ["Performance"],
      counts: { decisions: 1, characteristics: 1, requirements: 0, risks: 0, diagrams: 2, sketches: 3, notes: 4, blocks: 0 },
    });
  });
});
