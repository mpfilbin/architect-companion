import { describe, expect, it } from "vitest";
import { newBlock } from "../../src/domain/architecture";
import {
  dependingOnRetired, domainLabel, gapCounts, gapsByDomain, inBaseline, inTarget, isGap, stateLabel, stateTone, unexplainedGaps, viewBlocks,
} from "../../src/domain/gaps";
import { projectHealth } from "../../src/domain/health";
import { buildReport } from "../../src/domain/report";
import { summarize } from "../../src/domain/summary";
import type { BuildingBlock } from "../../src/domain/types";
import { buildTiles } from "../../src/ui/overview/tiles";
import { healthRoute } from "../../src/ui/references";
import { emptyData, emptySnapshot } from "../support/fixtures";

const block = (id: string, overrides: Partial<BuildingBlock> = {}): BuildingBlock => ({ ...newBlock({ name: id.toUpperCase(), kind: "Service", responsibility: "" }, id), ...overrides });

describe("Placing a block in the baseline and the target", () => {
  it.each([
    ["retained", true, true, false],
    ["changed", true, true, true],
    ["retired", true, false, true],
    ["new", false, true, true],
  ] as const)("puts a %s block in the baseline: %s, the target: %s, and calls it a gap: %s", (state, baseline, target, gap) => {
    const item = block(state, { state });
    expect([inBaseline(item), inTarget(item), isGap(item)]).toEqual([baseline, target, gap]);
  });
});

describe("Showing blocks by view", () => {
  const blocks = () => [block("a"), block("b", { state: "retired" }), block("c", { state: "new" })];

  it("shows every block in the all view", () => {
    expect(viewBlocks(blocks(), "all").map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("shows all but the new blocks in the baseline view", () => {
    expect(viewBlocks(blocks(), "baseline").map((b) => b.id)).toEqual(["a", "b"]);
  });

  it("shows all but the retired blocks in the target view", () => {
    expect(viewBlocks(blocks(), "target").map((b) => b.id)).toEqual(["a", "c"]);
  });
});

describe("Counting blocks by state", () => {
  it("counts each state, with zero for those with none", () => {
    expect(gapCounts([block("a"), block("b", { state: "new" }), block("c", { state: "new" })])).toEqual({ retained: 1, changed: 0, retired: 0, new: 2 });
  });
});

describe("Grouping gaps by domain", () => {
  const blocks = () => [
    block("a", { state: "new" }),
    block("b", { state: "changed", domain: "technology" }),
    block("c", { state: "retired", domain: "application" }),
    block("d", { state: "changed", domain: "application" }),
    block("e", { domain: "data" }),
    block("f", { state: "new", domain: "business" }),
  ];

  it("lists the domains in order, then blocks with no domain, leaving out retained blocks and empty groups", () => {
    expect(gapsByDomain(blocks()).map((g) => [g.label, g.blocks.map((b) => b.id)])).toEqual([
      ["Business", ["f"]],
      ["Application", ["c", "d"]],
      ["Technology", ["b"]],
      ["No domain", ["a"]],
    ]);
  });

  describe("when no block is a gap", () => {
    it("lists no group", () => {
      expect(gapsByDomain([block("x")])).toEqual([]);
    });
  });
});

describe("Labelling states and domains", () => {
  it("labels a state", () => {
    expect(stateLabel("retired")).toBe("Retired");
  });

  it.each([["data", "Data"], ["business", "Business"], ["", "No domain"]] as const)("labels the domain %j as %s", (domain, label) => {
    expect(domainLabel(domain)).toBe(label);
  });

  it.each([["retained", "plain"], ["changed", "yellow"], ["retired", "red"], ["new", "green"]] as const)("gives the state %s the tone %s", (state, tone) => {
    expect(stateTone(state)).toBe(tone);
  });
});

describe("Finding changes that do not say how", () => {
  it("finds a changed or retired block with no change text, and no other", () => {
    const blocks = [block("a", { state: "changed" }), block("b", { state: "new", change: "Build it" }), block("c", { state: "retired", change: "  " }), block("d")];
    expect(unexplainedGaps(blocks).map((b) => b.id)).toEqual(["a", "c"]);
  });
});

describe("Finding target blocks that depend on a retired block", () => {
  it("lists them with what they lose, and ignores a retired block's own dependencies", () => {
    const blocks = [
      block("db", { state: "retired" }),
      block("api", { dependsOn: ["db"] }),
      block("web", { state: "new", dependsOn: ["db", "api"] }),
      block("old", { state: "retired", dependsOn: ["db"] }),
      block("tool"),
    ];
    expect(dependingOnRetired(blocks).map((e) => [e.block.id, e.retired.map((b) => b.id)])).toEqual([["api", ["db"]], ["web", ["db"]]]);
  });
});

describe("Showing gaps elsewhere in the project", () => {
  const withBlocks = (...blocks: BuildingBlock[]) => {
    const data = emptyData();
    data.architecture.blocks = blocks;
    return data;
  };

  describe("when a block is retired and a target block depends on it, with no explanation", () => {
    const issues = () => projectHealth(withBlocks(block("db", { state: "retired" }), block("api", { dependsOn: ["db"] })));

    it("flags the change without an explanation", () => {
      expect(issues().find((i) => i.id === "gaps-unexplained")).toMatchObject({ count: 1, to: "/architecture/gaps", detail: "DB" });
    });

    it("flags the target block that loses a dependency", () => {
      expect(issues().find((i) => i.id === "gaps-retired-dependency")).toMatchObject({ count: 1, to: "/architecture/gaps", detail: "API needs DB" });
    });
  });

  describe("when every change is explained and no dependency is lost", () => {
    const ids = () => projectHealth(withBlocks(block("a", { state: "new", change: "Build it" }), block("b"))).map((i) => i.id);

    it("does not flag an unexplained change", () => {
      expect(ids()).not.toContain("gaps-unexplained");
    });

    it("does not flag a lost dependency", () => {
      expect(ids()).not.toContain("gaps-retired-dependency");
    });
  });

  describe("when a health issue points at the gaps", () => {
    it("opens the Gap analysis tab", () => {
      expect(healthRoute("/architecture/gaps")).toEqual({ module: "architecture", tab: "gaps" });
    });
  });

  describe("when the Architecture tile shows the gaps", () => {
    const detail = (blocks: BuildingBlock[]) => {
      const snapshot = emptySnapshot();
      snapshot.architecture.primaryStyleId = "layered";
      snapshot.architecture.blocks = blocks;
      return buildTiles(summarize("P", snapshot)).find((t) => t.module === "architecture")?.detail;
    };

    it("counts no gaps in an empty project", () => {
      const snapshot = emptySnapshot();
      expect(summarize("P", snapshot).counts.gaps).toBe(0);
    });

    it("shows only the style when there are no gaps", () => {
      expect(detail([])).toBe("Layered / N-tier");
    });

    it("counts the new and retired blocks as gaps", () => {
      const snapshot = emptySnapshot();
      snapshot.architecture.blocks = [block("a", { state: "new" }), block("b", { state: "retired" }), block("c")];
      expect(summarize("P", snapshot).counts.gaps).toBe(2);
    });

    it("says how many gaps there are", () => {
      expect(detail([block("a", { state: "new" }), block("b", { state: "retired" }), block("c")])).toBe("Layered / N-tier · 2 gaps");
    });

    it("uses the singular for one gap", () => {
      expect(detail([block("a", { state: "new" })])).toBe("Layered / N-tier · 1 gap");
    });
  });

  describe("when no block is anything but retained", () => {
    it("leaves the gap analysis out of the report", () => {
      const snapshot = emptySnapshot();
      snapshot.architecture.primaryStyleId = "microservices";
      snapshot.architecture.blocks = [block("a")];
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("Gap analysis");
    });
  });

  describe("when a block is retired and another is new", () => {
    const snapshot = () => {
      const data = emptySnapshot();
      data.architecture.primaryStyleId = "microservices";
      data.architecture.baselineStyleId = "layered";
      data.architecture.blocks = [
        block("a"),
        block("db", { state: "retired", domain: "data", change: "Replaced by the managed service" }),
        block("kafka", { state: "new", domain: "technology", change: "Needed for events" }),
      ];
      return data;
    };
    const markdown = () => buildReport("md", summarize("P", snapshot()), snapshot(), []);

    it("has a Gap analysis section", () => {
      expect(markdown()).toContain("### Gap analysis");
    });

    it("names the style today and the target style", () => {
      expect(markdown()).toContain("Style today: Layered / N-tier. Target style: Microservices.");
    });

    it("counts the blocks in each state", () => {
      expect(markdown()).toContain("1 retained, 0 changed, 1 retired, 1 new.");
    });

    it("lists the retired block's row", () => {
      expect(markdown()).toContain("| DB | Data | Yes | No | Retired | Replaced by the managed service |");
    });

    it("lists the new block's row", () => {
      expect(markdown()).toContain("| KAFKA | Technology | No | Yes | New | Needed for events |");
    });

    it("comes after the building blocks", () => {
      const text = markdown();
      expect(text.indexOf("### Building blocks")).toBeLessThan(text.indexOf("### Gap analysis"));
    });

    it("comes before the quality section", () => {
      const text = markdown();
      expect(text.indexOf("### Gap analysis")).toBeLessThan(text.indexOf("## Quality"));
    });

    it("says the styles are not recorded when neither is chosen", () => {
      const data = snapshot();
      data.architecture.baselineStyleId = "";
      data.architecture.primaryStyleId = "";
      expect(buildReport("md", summarize("P", data), data, [])).toContain("Style today: not recorded. Target style: not chosen.");
    });
  });
});
