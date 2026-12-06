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

describe("baseline and target", () => {
  it("puts a block in the baseline unless it is new, and in the target unless it is retired", () => {
    const states = (["retained", "changed", "retired", "new"] as const).map((state) => block(state, { state }));
    expect(states.map((b) => [b.state, inBaseline(b), inTarget(b), isGap(b)])).toEqual([
      ["retained", true, true, false],
      ["changed", true, true, true],
      ["retired", true, false, true],
      ["new", false, true, true],
    ]);
  });

  it("shows all, the baseline or the target", () => {
    const blocks = [block("a"), block("b", { state: "retired" }), block("c", { state: "new" })];
    expect(viewBlocks(blocks, "all").map((b) => b.id)).toEqual(["a", "b", "c"]);
    expect(viewBlocks(blocks, "baseline").map((b) => b.id)).toEqual(["a", "b"]);
    expect(viewBlocks(blocks, "target").map((b) => b.id)).toEqual(["a", "c"]);
  });

  it("counts each state", () => {
    expect(gapCounts([block("a"), block("b", { state: "new" }), block("c", { state: "new" })])).toEqual({ retained: 1, changed: 0, retired: 0, new: 2 });
  });

  it("groups the gaps by domain, then those without one, leaving out retained blocks and empty groups", () => {
    const blocks = [
      block("a", { state: "new" }),
      block("b", { state: "changed", domain: "technology" }),
      block("c", { state: "retired", domain: "application" }),
      block("d", { state: "changed", domain: "application" }),
      block("e", { domain: "data" }),
    ];
    blocks.push(block("f", { state: "new", domain: "business" }));
    expect(gapsByDomain(blocks).map((g) => [g.label, g.blocks.map((b) => b.id)])).toEqual([
      ["Business", ["f"]],
      ["Application", ["c", "d"]],
      ["Technology", ["b"]],
      ["No domain", ["a"]],
    ]);
    expect(gapsByDomain([block("x")])).toEqual([]);
  });

  it("labels states, domains and tones", () => {
    expect(stateLabel("retired")).toBe("Retired");
    expect(domainLabel("data")).toBe("Data");
    expect(domainLabel("business")).toBe("Business");
    expect(domainLabel("")).toBe("No domain");
    expect(["retained", "changed", "retired", "new"].map((s) => stateTone(s as never))).toEqual(["plain", "yellow", "red", "green"]);
  });

  it("finds changes that do not say how", () => {
    const blocks = [block("a", { state: "changed" }), block("b", { state: "new", change: "Build it" }), block("c", { state: "retired", change: "  " }), block("d")];
    expect(unexplainedGaps(blocks).map((b) => b.id)).toEqual(["a", "c"]);
  });

  it("finds target blocks that depend on a retired block, and ignores a retired block's own dependencies", () => {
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

describe("gaps elsewhere in the project", () => {
  const withBlocks = (...blocks: BuildingBlock[]) => {
    const data = emptyData();
    data.architecture.blocks = blocks;
    return data;
  };

  it("needs attention for a change without an explanation, and for a target block that loses a dependency", () => {
    const issues = projectHealth(withBlocks(block("db", { state: "retired" }), block("api", { dependsOn: ["db"] })));
    expect(issues.find((i) => i.id === "gaps-unexplained")).toMatchObject({ count: 1, to: "/architecture/gaps", detail: "DB" });
    expect(issues.find((i) => i.id === "gaps-retired-dependency")).toMatchObject({ count: 1, to: "/architecture/gaps", detail: "API needs DB" });
    const calm = projectHealth(withBlocks(block("a", { state: "new", change: "Build it" }), block("b"))).map((i) => i.id);
    expect(calm).not.toContain("gaps-unexplained");
    expect(calm).not.toContain("gaps-retired-dependency");
  });

  it("opens the Gap analysis tab from a health issue", () => {
    expect(healthRoute("/architecture/gaps")).toEqual({ module: "architecture", tab: "gaps" });
  });

  it("counts gaps, and the Architecture tile says how many", () => {
    const snapshot = emptySnapshot();
    snapshot.architecture.primaryStyleId = "layered";
    expect(summarize("P", snapshot).counts.gaps).toBe(0);
    expect(buildTiles(summarize("P", snapshot)).find((t) => t.module === "architecture")?.detail).toBe("Layered / N-tier");
    snapshot.architecture.blocks = [block("a", { state: "new" }), block("b", { state: "retired" }), block("c")];
    expect(summarize("P", snapshot).counts.gaps).toBe(2);
    expect(buildTiles(summarize("P", snapshot)).find((t) => t.module === "architecture")?.detail).toBe("Layered / N-tier · 2 gaps");
    snapshot.architecture.blocks = [block("a", { state: "new" })];
    expect(buildTiles(summarize("P", snapshot)).find((t) => t.module === "architecture")?.detail).toBe("Layered / N-tier · 1 gap");
  });

  it("is reported after the building blocks only when some block is not retained", () => {
    const snapshot = emptySnapshot();
    snapshot.architecture.primaryStyleId = "microservices";
    snapshot.architecture.blocks = [block("a")];
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("Gap analysis");

    snapshot.architecture.baselineStyleId = "layered";
    snapshot.architecture.blocks = [
      block("a"),
      block("db", { state: "retired", domain: "data", change: "Replaced by the managed service" }),
      block("kafka", { state: "new", domain: "technology", change: "Needed for events" }),
    ];
    const markdown = buildReport("md", summarize("P", snapshot), snapshot, []);
    expect(markdown).toContain("### Gap analysis");
    expect(markdown).toContain("Style today: Layered / N-tier. Target style: Microservices.");
    expect(markdown).toContain("1 retained, 0 changed, 1 retired, 1 new.");
    expect(markdown).toContain("| DB | Data | Yes | No | Retired | Replaced by the managed service |");
    expect(markdown).toContain("| KAFKA | Technology | No | Yes | New | Needed for events |");
    snapshot.architecture.baselineStyleId = "";
    snapshot.architecture.primaryStyleId = "";
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).toContain("Style today: not recorded. Target style: not chosen.");
    expect(markdown.indexOf("### Building blocks")).toBeLessThan(markdown.indexOf("### Gap analysis"));
    expect(markdown.indexOf("### Gap analysis")).toBeLessThan(markdown.indexOf("## Quality"));
  });
});
