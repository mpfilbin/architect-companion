import { describe, expect, it } from "vitest";
import { newBlock } from "../../src/domain/architecture";
import { projectHealth } from "../../src/domain/health";
import { normalizeRoadmap } from "../../src/domain/normalize";
import { buildReport } from "../../src/domain/report";
import {
  blankTransition, blankWorkPackage, brokenReferences, doneCount, packagesCovering, plannedTooEarly, ratingLabel, roadmapColumns,
  roadmapSubtitle, statusLabel, statusTone, uncoveredGaps,
} from "../../src/domain/roadmap";
import { summarize } from "../../src/domain/summary";
import type { BuildingBlock, RoadmapDoc, Transition, WorkPackage } from "../../src/domain/types";
import { buildTiles } from "../../src/ui/overview/tiles";
import { healthRoute } from "../../src/ui/references";
import { emptyData, emptySnapshot } from "../support/fixtures";

const block = (id: string, overrides: Partial<BuildingBlock> = {}): BuildingBlock => ({ ...newBlock({ name: id.toUpperCase(), kind: "Service", responsibility: "" }, id), ...overrides });
const wp = (id: string, overrides: Partial<WorkPackage> = {}): WorkPackage => ({ ...blankWorkPackage([]), id, name: id, ...overrides });
const tr = (id: string, overrides: Partial<Transition> = {}): Transition => ({ id, name: id, timing: "", description: "", ...overrides });
const doc = (transitions: Transition[], workPackages: WorkPackage[]): RoadmapDoc => ({ transitions, workPackages });

describe("numbering and defaults", () => {
  it("numbers one past the highest, ignoring gaps and odd ids", () => {
    expect(blankWorkPackage([]).id).toBe("WP-001");
    expect(blankWorkPackage([wp("WP-002"), wp("WP-009"), wp("x")]).id).toBe("WP-010");
    expect(blankTransition([]).id).toBe("TR-001");
    expect(blankTransition([tr("TR-004")]).id).toBe("TR-005");
  });

  it("starts proposed, unscheduled and unrated", () => {
    expect(blankWorkPackage([])).toMatchObject({ status: "proposed", transitionId: "", blockIds: [], dependsOn: [], value: "", effort: "", risk: "" });
  });

  it("labels statuses, tones and ratings", () => {
    expect(statusLabel("in-progress")).toBe("In progress");
    expect(["proposed", "planned", "in-progress", "done", "dropped"].map((s) => statusTone(s as never))).toEqual(["plain", "blue", "yellow", "green", "red"]);
    expect([ratingLabel(""), ratingLabel("high")]).toEqual(["Not set", "High"]);
  });
});

describe("normalizeRoadmap", () => {
  it("is empty for garbage, and drops entries without an id", () => {
    expect(normalizeRoadmap(42)).toEqual({ transitions: [], workPackages: [] });
    expect(normalizeRoadmap({ transitions: [{ name: "no id" }, null], workPackages: [{ name: "no id" }] })).toEqual({ transitions: [], workPackages: [] });
  });

  it("defaults fields and replaces values it does not know", () => {
    const { transitions, workPackages } = normalizeRoadmap({
      transitions: [{ id: "TR-001", name: "One", timing: 3 }],
      workPackages: [{ id: "WP-001", status: "paused", value: "huge", effort: "low", blockIds: ["a", 4], dependsOn: "x" }],
    });
    expect(transitions).toEqual([{ id: "TR-001", name: "One", timing: "", description: "" }]);
    expect(workPackages[0]).toMatchObject({ name: "", status: "proposed", value: "", effort: "low", blockIds: ["a"], dependsOn: [], links: [], transitionId: "" });
  });
});

describe("the roadmap", () => {
  it("has a column per transition in order, then the unscheduled, including those of a transition that is gone", () => {
    const columns = roadmapColumns(doc([tr("TR-1"), tr("TR-2")], [wp("a", { transitionId: "TR-2" }), wp("b"), wp("c", { transitionId: "TR-1" }), wp("d", { transitionId: "TR-9" })]));
    expect(columns.map((c) => [c.transition?.id ?? null, c.packages.map((p) => p.id)])).toEqual([["TR-1", ["c"]], ["TR-2", ["a"]], [null, ["b", "d"]]]);
  });

  it("has only an unscheduled column when there are no transitions", () => {
    expect(roadmapColumns(doc([], [wp("a")])).map((c) => c.transition)).toEqual([null]);
  });

  it("describes itself", () => {
    expect(roadmapSubtitle(doc([], []))).toBe("Nothing planned yet");
    expect(roadmapSubtitle(doc([tr("T")], [wp("a")]))).toBe("1 work package · 1 transition");
    expect(roadmapSubtitle(doc([tr("T"), tr("U")], [wp("a"), wp("b")]))).toBe("2 work packages · 2 transitions");
    expect(doneCount(doc([], [wp("a", { status: "done" }), wp("b")]))).toBe(1);
  });
});

describe("gaps and work packages", () => {
  const blocks = [block("a", { state: "new" }), block("b", { state: "changed" }), block("c"), block("d", { state: "retired" })];

  it("finds the work packages covering a block, leaving out dropped ones", () => {
    const roadmap = doc([], [wp("x", { blockIds: ["a"] }), wp("y", { blockIds: ["a", "b"], status: "dropped" })]);
    expect(packagesCovering(roadmap, "a").map((p) => p.id)).toEqual(["x"]);
    expect(packagesCovering(roadmap, "b")).toEqual([]);
  });

  it("lists gaps with no work package, never a retained block", () => {
    const roadmap = doc([], [wp("x", { blockIds: ["a"] }), wp("y", { blockIds: ["b"], status: "dropped" })]);
    expect(uncoveredGaps(blocks, roadmap).map((b) => b.id)).toEqual(["b", "d"]);
    expect(uncoveredGaps(blocks, doc([], [wp("x", { blockIds: ["a", "b", "d"] })]))).toEqual([]);
  });
});

describe("order problems", () => {
  const stages = [tr("TR-1"), tr("TR-2")];

  it("flags a package planned before one it depends on", () => {
    const roadmap = doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-2" })]);
    expect(plannedTooEarly(roadmap).map((e) => [e.item.id, e.after.map((p) => p.id)])).toEqual([["a", ["b"]]]);
  });

  it("accepts the same stage, a later stage, an unscheduled package, a dropped dependency and a missing one", () => {
    expect(plannedTooEarly(doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-1" })]))).toEqual([]);
    expect(plannedTooEarly(doc(stages, [wp("a", { transitionId: "TR-2", dependsOn: ["b"] }), wp("b", { transitionId: "TR-1" })]))).toEqual([]);
    expect(plannedTooEarly(doc(stages, [wp("a", { dependsOn: ["b"] }), wp("b", { transitionId: "TR-2" })]))).toEqual([]);
    expect(plannedTooEarly(doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-2", status: "dropped" })]))).toEqual([]);
    expect(plannedTooEarly(doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["zz"] })]))).toEqual([]);
  });

  it("flags a scheduled package that depends on an unscheduled one", () => {
    const roadmap = doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b")]);
    expect(plannedTooEarly(roadmap).map((e) => e.item.id)).toEqual(["a"]);
  });
});

describe("broken references", () => {
  const data = emptyData();
  it("names what each work package points at that is gone", () => {
    const roadmap = doc([tr("TR-1")], [
      wp("a", { blockIds: ["b1", "b9"], dependsOn: ["b", "zz"], transitionId: "TR-1", links: [{ kind: "requirement", id: "REQ-9" }] }),
      wp("b", { transitionId: "TR-9" }),
      wp("c", { blockIds: ["b1"] }),
    ]);
    expect(brokenReferences(roadmap, [block("b1")], data).map((e) => [e.item.id, e.missing])).toEqual([["a", ["b9", "zz", "REQ-9"]], ["b", ["TR-9"]]]);
  });
});

describe("roadmap elsewhere in the project", () => {
  const withRoadmap = (blocks: BuildingBlock[], roadmap: RoadmapDoc) => {
    const data = emptyData();
    data.architecture.blocks = blocks;
    data.roadmap = roadmap;
    return data;
  };
  const ids = (data: ReturnType<typeof emptyData>) => projectHealth(data).map((i) => i.id);

  it("needs attention for gaps without a work package, early plans and dangling references", () => {
    const issues = projectHealth(withRoadmap([block("a", { state: "new", change: "x" })], doc([tr("TR-1"), tr("TR-2")], [
      wp("p", { transitionId: "TR-1", dependsOn: ["q"], blockIds: ["gone"] }),
      wp("q", { transitionId: "TR-2" }),
    ])));
    expect(issues.find((i) => i.id === "gaps-uncovered")).toMatchObject({ count: 1, to: "/roadmap", detail: "A", title: "1 gap has no work package" });
    expect(issues.find((i) => i.id === "roadmap-order")).toMatchObject({ count: 1, to: "/roadmap", detail: "p needs q" });
    expect(issues.find((i) => i.id === "roadmap-broken")).toMatchObject({ count: 1, to: "/roadmap" });
  });

  it("raises nothing when every gap is covered and in order", () => {
    const all = ids(withRoadmap([block("a", { state: "new", change: "x" })], doc([tr("TR-1")], [wp("p", { transitionId: "TR-1", blockIds: ["a"] })])));
    for (const id of ["gaps-uncovered", "roadmap-order", "roadmap-broken"]) expect(all).not.toContain(id);
    expect(ids(emptyData())).not.toContain("gaps-uncovered");
  });

  it("opens the Roadmap module from a health issue", () => {
    expect(healthRoute("/roadmap")).toEqual({ module: "roadmap", tab: null });
  });

  it("counts work packages, transitions and those done, and the tile says so", () => {
    const snapshot = emptySnapshot();
    expect(buildTiles(summarize("P", snapshot)).find((t) => t.module === "roadmap")?.detail).toBe("Work packages and transitions");
    snapshot.roadmap = doc([tr("TR-1")], [wp("a", { status: "done" }), wp("b")]);
    const summary = summarize("P", snapshot);
    expect(summary.counts).toMatchObject({ workPackages: 2, transitions: 1, workPackagesDone: 1 });
    const tile = buildTiles(summary).find((t) => t.module === "roadmap")!;
    expect(tile).toMatchObject({ count: 2, detail: "1 transition · 1 done", label: "Roadmap" });
  });

  it("is reported after the architecture and before the quality attributes, only when something is planned", () => {
    const snapshot = emptySnapshot();
    snapshot.architecture.blocks = [block("a", { state: "new" })];
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Roadmap");
    snapshot.roadmap = doc(
      [tr("TR-1", { name: "Orders split out", timing: "Q2 2027", description: "Orders have their own store" }), tr("TR-2", { name: "Empty stage" })],
      [wp("WP-001", { name: "Move orders", transitionId: "TR-1", blockIds: ["a", "gone"], status: "planned", value: "high", effort: "medium" }), wp("WP-002", { name: "Spare" })],
    );
    const markdown = buildReport("md", summarize("P", snapshot), snapshot, []);
    expect(markdown).toContain("## Roadmap");
    expect(markdown).toContain("### Orders split out");
    expect(markdown).toContain("Timing: Q2 2027. Orders have their own store");
    expect(markdown).toContain("| WP-001 | Move orders | Planned | A, (missing block) | High | Medium | Not set |");
    expect(markdown).toContain("### Empty stage");
    expect(markdown).toContain("No work packages.");
    expect(markdown).toContain("### Unscheduled");
    expect(markdown).toContain("| WP-002 | Spare | Proposed | None |");
    expect(markdown.indexOf("## Architecture")).toBeLessThan(markdown.indexOf("## Roadmap"));
    expect(markdown.indexOf("## Roadmap")).toBeLessThan(markdown.indexOf("## Quality attributes"));
    snapshot.roadmap = doc([tr("TR-1")], []);
    expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("### Unscheduled");
  });
});
