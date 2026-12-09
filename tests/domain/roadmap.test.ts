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

describe("Numbering and starting roadmap items", () => {
  describe("when there are no work packages", () => {
    it("numbers the first WP-001", () => {
      expect(blankWorkPackage([]).id).toBe("WP-001");
    });
  });

  describe("when there are work packages with gaps and odd ids", () => {
    it("numbers one past the highest", () => {
      expect(blankWorkPackage([wp("WP-002"), wp("WP-009"), wp("x")]).id).toBe("WP-010");
    });
  });

  describe("when there are no transitions", () => {
    it("numbers the first TR-001", () => {
      expect(blankTransition([]).id).toBe("TR-001");
    });
  });

  describe("when there are transitions", () => {
    it("numbers a new one past the highest", () => {
      expect(blankTransition([tr("TR-004")]).id).toBe("TR-005");
    });
  });

  describe("when a work package is new", () => {
    it("starts proposed, unscheduled and unrated", () => {
      expect(blankWorkPackage([])).toMatchObject({ status: "proposed", transitionId: "", blockIds: [], dependsOn: [], value: "", effort: "", risk: "" });
    });
  });
});

describe("Labelling statuses and ratings", () => {
  it("labels a status", () => {
    expect(statusLabel("in-progress")).toBe("In progress");
  });

  it.each([["proposed", "plain"], ["planned", "blue"], ["in-progress", "yellow"], ["done", "green"], ["dropped", "red"]] as const)("gives the status %s the tone %s", (status, tone) => {
    expect(statusTone(status)).toBe(tone);
  });

  it("labels an unset rating Not set", () => {
    expect(ratingLabel("")).toBe("Not set");
  });

  it("labels a rating", () => {
    expect(ratingLabel("high")).toBe("High");
  });
});

describe("Reading the roadmap from a file", () => {
  describe("when the file is not an object", () => {
    it("is empty", () => {
      expect(normalizeRoadmap(42)).toEqual({ transitions: [], workPackages: [] });
    });
  });

  describe("when entries have no id or are not objects", () => {
    it("drops them", () => {
      expect(normalizeRoadmap({ transitions: [{ name: "no id" }, null], workPackages: [{ name: "no id" }] })).toEqual({ transitions: [], workPackages: [] });
    });
  });

  describe("when fields are missing or not known", () => {
    const read = () => normalizeRoadmap({
      transitions: [{ id: "TR-001", name: "One", timing: 3 }],
      workPackages: [{ id: "WP-001", status: "paused", value: "huge", effort: "low", blockIds: ["a", 4], dependsOn: "x" }],
    });

    it("defaults a transition's fields", () => {
      expect(read().transitions).toEqual([{ id: "TR-001", name: "One", timing: "", description: "" }]);
    });

    it("defaults a work package's fields and replaces values it does not know", () => {
      expect(read().workPackages[0]).toMatchObject({ name: "", status: "proposed", value: "", effort: "low", blockIds: ["a"], dependsOn: [], links: [], transitionId: "" });
    });
  });
});

describe("Laying out the roadmap in columns", () => {
  describe("when there are transitions", () => {
    it("has a column per transition in order, then the unscheduled, including packages of a transition that is gone", () => {
      const columns = roadmapColumns(doc([tr("TR-1"), tr("TR-2")], [wp("a", { transitionId: "TR-2" }), wp("b"), wp("c", { transitionId: "TR-1" }), wp("d", { transitionId: "TR-9" })]));
      expect(columns.map((c) => [c.transition?.id ?? null, c.packages.map((p) => p.id)])).toEqual([["TR-1", ["c"]], ["TR-2", ["a"]], [null, ["b", "d"]]]);
    });
  });

  describe("when there are no transitions", () => {
    it("has only an unscheduled column", () => {
      expect(roadmapColumns(doc([], [wp("a")])).map((c) => c.transition)).toEqual([null]);
    });
  });
});

describe("Describing the roadmap", () => {
  it("says nothing is planned when it is empty", () => {
    expect(roadmapSubtitle(doc([], []))).toBe("Nothing planned yet");
  });

  it("uses the singular for one of each", () => {
    expect(roadmapSubtitle(doc([tr("T")], [wp("a")]))).toBe("1 work package · 1 transition");
  });

  it("uses the plural for two of each", () => {
    expect(roadmapSubtitle(doc([tr("T"), tr("U")], [wp("a"), wp("b")]))).toBe("2 work packages · 2 transitions");
  });

  it("counts the work packages that are done", () => {
    expect(doneCount(doc([], [wp("a", { status: "done" }), wp("b")]))).toBe(1);
  });
});

describe("Finding the work packages covering a block", () => {
  const roadmap = () => doc([], [wp("x", { blockIds: ["a"] }), wp("y", { blockIds: ["a", "b"], status: "dropped" })]);

  it("finds the ones that name the block", () => {
    expect(packagesCovering(roadmap(), "a").map((p) => p.id)).toEqual(["x"]);
  });

  it("leaves out dropped ones", () => {
    expect(packagesCovering(roadmap(), "b")).toEqual([]);
  });
});

describe("Finding gaps with no work package", () => {
  const blocks = () => [block("a", { state: "new" }), block("b", { state: "changed" }), block("c"), block("d", { state: "retired" })];

  describe("when some gaps are covered", () => {
    it("lists the others, never a retained block, and counts a dropped package as no cover", () => {
      const roadmap = doc([], [wp("x", { blockIds: ["a"] }), wp("y", { blockIds: ["b"], status: "dropped" })]);
      expect(uncoveredGaps(blocks(), roadmap).map((b) => b.id)).toEqual(["b", "d"]);
    });
  });

  describe("when every gap is covered", () => {
    it("lists none", () => {
      expect(uncoveredGaps(blocks(), doc([], [wp("x", { blockIds: ["a", "b", "d"] })]))).toEqual([]);
    });
  });
});

describe("Finding work packages planned too early", () => {
  const stages = [tr("TR-1"), tr("TR-2")];

  describe("when a package is planned before one it depends on", () => {
    it("flags it with what it needs", () => {
      const roadmap = doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-2" })]);
      expect(plannedTooEarly(roadmap).map((e) => [e.item.id, e.after.map((p) => p.id)])).toEqual([["a", ["b"]]]);
    });
  });

  describe("when a scheduled package depends on an unscheduled one", () => {
    it("flags it", () => {
      const roadmap = doc(stages, [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b")]);
      expect(plannedTooEarly(roadmap).map((e) => e.item.id)).toEqual(["a"]);
    });
  });

  describe("when the order is fine", () => {
    it.each([
      ["in the same stage", [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-1" })]],
      ["in a later stage than its dependency", [wp("a", { transitionId: "TR-2", dependsOn: ["b"] }), wp("b", { transitionId: "TR-1" })]],
      ["unscheduled itself", [wp("a", { dependsOn: ["b"] }), wp("b", { transitionId: "TR-2" })]],
      ["depending on a dropped package", [wp("a", { transitionId: "TR-1", dependsOn: ["b"] }), wp("b", { transitionId: "TR-2", status: "dropped" })]],
      ["depending on a package that is missing", [wp("a", { transitionId: "TR-1", dependsOn: ["zz"] })]],
    ])("flags nothing for a package %s", (_case, packages) => {
      expect(plannedTooEarly(doc(stages, packages))).toEqual([]);
    });
  });
});

describe("Finding broken references", () => {
  it("names what each work package points at that is gone, in order", () => {
    const roadmap = doc([tr("TR-1")], [
      wp("a", { blockIds: ["b1", "b9"], dependsOn: ["b", "zz"], transitionId: "TR-1", links: [{ kind: "requirement", id: "REQ-9" }] }),
      wp("b", { transitionId: "TR-9" }),
      wp("c", { blockIds: ["b1"] }),
    ]);
    expect(brokenReferences(roadmap, [block("b1")], emptyData()).map((e) => [e.item.id, e.missing])).toEqual([["a", ["b9", "zz", "REQ-9"]], ["b", ["TR-9"]]]);
  });
});

describe("Showing the roadmap elsewhere in the project", () => {
  const withRoadmap = (blocks: BuildingBlock[], roadmap: RoadmapDoc) => {
    const data = emptyData();
    data.architecture.blocks = blocks;
    data.roadmap = roadmap;
    return data;
  };
  const ids = (data: ReturnType<typeof emptyData>) => projectHealth(data).map((i) => i.id);

  describe("when a gap has no work package, a plan is too early and a reference is dangling", () => {
    const issues = () => projectHealth(withRoadmap([block("a", { state: "new", change: "x" })], doc([tr("TR-1"), tr("TR-2")], [
      wp("p", { transitionId: "TR-1", dependsOn: ["q"], blockIds: ["gone"] }),
      wp("q", { transitionId: "TR-2" }),
    ])));

    it("flags the gap that has no work package", () => {
      expect(issues().find((i) => i.id === "gaps-uncovered")).toMatchObject({ count: 1, to: "/roadmap", detail: "A", title: "1 gap has no work package" });
    });

    it("flags the plan that is too early", () => {
      expect(issues().find((i) => i.id === "roadmap-order")).toMatchObject({ count: 1, to: "/roadmap", detail: "p needs q" });
    });

    it("flags the dangling reference", () => {
      expect(issues().find((i) => i.id === "roadmap-broken")).toMatchObject({ count: 1, to: "/roadmap" });
    });
  });

  describe("when every gap is covered and in order", () => {
    const all = () => ids(withRoadmap([block("a", { state: "new", change: "x" })], doc([tr("TR-1")], [wp("p", { transitionId: "TR-1", blockIds: ["a"] })])));

    it.each(["gaps-uncovered", "roadmap-order", "roadmap-broken"])("raises no %s issue", (id) => {
      expect(all()).not.toContain(id);
    });
  });

  describe("when the project is empty", () => {
    it("raises no uncovered gap", () => {
      expect(ids(emptyData())).not.toContain("gaps-uncovered");
    });
  });

  describe("when a health issue points at the roadmap", () => {
    it("opens the Roadmap module", () => {
      expect(healthRoute("/roadmap")).toEqual({ module: "roadmap", tab: null });
    });
  });

  describe("when nothing is planned", () => {
    it("describes the Roadmap tile generally", () => {
      expect(buildTiles(summarize("P", emptySnapshot())).find((t) => t.module === "roadmap")?.detail).toBe("Work packages and transitions");
    });
  });

  describe("when there are work packages and a transition", () => {
    const snapshot = () => {
      const data = emptySnapshot();
      data.roadmap = doc([tr("TR-1")], [wp("a", { status: "done" }), wp("b")]);
      return data;
    };

    it("counts them and those done", () => {
      expect(summarize("P", snapshot()).counts).toMatchObject({ workPackages: 2, transitions: 1, workPackagesDone: 1 });
    });

    it("shows the work package count and the transitions and work done on the tile", () => {
      expect(buildTiles(summarize("P", snapshot())).find((t) => t.module === "roadmap")).toMatchObject({ count: 2, detail: "1 transition · 1 done", label: "Roadmap" });
    });
  });

  describe("when the report has nothing planned", () => {
    it("has no Roadmap section", () => {
      const snapshot = emptySnapshot();
      snapshot.architecture.blocks = [block("a", { state: "new" })];
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Roadmap");
    });
  });

  describe("when the report has a roadmap", () => {
    const snapshot = (roadmap?: RoadmapDoc) => {
      const data = emptySnapshot();
      data.architecture.blocks = [block("a", { state: "new" })];
      data.roadmap = roadmap ?? doc(
        [tr("TR-1", { name: "Orders split out", timing: "Q2 2027", description: "Orders have their own store" }), tr("TR-2", { name: "Empty stage" })],
        [wp("WP-001", { name: "Move orders", transitionId: "TR-1", blockIds: ["a", "gone"], status: "planned", value: "high", effort: "medium" }), wp("WP-002", { name: "Spare" })],
      );
      return data;
    };
    const markdown = (data = snapshot()) => buildReport("md", summarize("P", data), data, []);

    it("has a Roadmap section", () => {
      expect(markdown()).toContain("## Roadmap");
    });

    it("has a heading for each transition", () => {
      expect(markdown()).toContain("### Orders split out");
    });

    it("gives the transition's timing and description", () => {
      expect(markdown()).toContain("Timing: Q2 2027. Orders have their own store");
    });

    it("lists a work package with its blocks, marking one that is gone, and its ratings", () => {
      expect(markdown()).toContain("| WP-001 | Move orders | Planned | A, (missing block) | High | Medium | Not set |");
    });

    it("says an empty transition has no work packages", () => {
      const text = markdown();
      expect(text).toContain("### Empty stage");
      expect(text).toContain("No work packages.");
    });

    it("lists the unscheduled work packages", () => {
      const text = markdown();
      expect(text).toContain("### Unscheduled");
      expect(text).toContain("| WP-002 | Spare | Proposed | None |");
    });

    it("comes after the architecture", () => {
      const text = markdown();
      expect(text.indexOf("## Architecture")).toBeLessThan(text.indexOf("## Roadmap"));
    });

    it("comes before the quality attributes", () => {
      const text = markdown();
      expect(text.indexOf("## Roadmap")).toBeLessThan(text.indexOf("## Quality attributes"));
    });

    it("has no Unscheduled heading when every package is scheduled or there are none", () => {
      expect(markdown(snapshot(doc([tr("TR-1")], [])))).not.toContain("### Unscheduled");
    });
  });
});
