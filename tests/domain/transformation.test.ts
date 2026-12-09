import { describe, expect, it } from "vitest";
import { blankTransition, blankWorkPackage } from "../../src/domain/roadmap";
import { architectureEnds, blockRow, transformationMatrix, transitionProgress } from "../../src/domain/transformation";
import type { BlockDomain, BlockState, BuildingBlock, RoadmapDoc, WorkPackage } from "../../src/domain/types";

const block = (id: string, state: BlockState, domain: BlockDomain = ""): BuildingBlock => ({
  id, name: id, kind: "Service", responsibility: "", technology: "", dependsOn: [], state, domain, change: "",
});
const pack = (id: string, transitionId: string, blockIds: string[], status: WorkPackage["status"] = "planned"): WorkPackage => ({
  ...blankWorkPackage([]), id, name: id, transitionId, blockIds, status,
});
const doc = (workPackages: WorkPackage[], stages = ["TR-1", "TR-2", "TR-3"]): RoadmapDoc => ({
  transitions: stages.map((id) => ({ ...blankTransition([]), id, name: id })),
  workPackages,
});
const kinds = (row: { cells: { kind: string }[] }) => row.cells.map((cell) => cell.kind);

describe("Counting the two ends of the architecture", () => {
  it("counts what exists today and in the target, and what changes, retires and arrives", () => {
    const blocks = [block("a", "retained"), block("b", "changed"), block("c", "retired"), block("d", "new"), block("e", "new")];
    expect(architectureEnds(blocks)).toEqual({ baseline: { blocks: 3, changing: 1, retiring: 1 }, target: { blocks: 4, arriving: 2 } });
  });
});

describe("Measuring a transition's progress", () => {
  describe("when a transition has work packages in several states", () => {
    const roadmap = () => doc([pack("1", "TR-1", [], "done"), pack("2", "TR-1", [], "in-progress"), pack("3", "TR-1", [], "dropped"), pack("4", "TR-2", [], "done")]);

    it("counts the done packages out of those still going ahead", () => {
      expect(transitionProgress(roadmap(), "TR-1")).toEqual({ done: 1, total: 2, started: true });
    });

    it("has not started a transition whose packages are all done", () => {
      expect(transitionProgress(roadmap(), "TR-2")).toEqual({ done: 1, total: 1, started: false });
    });

    it("counts nothing for a transition with no packages", () => {
      expect(transitionProgress(roadmap(), "TR-3")).toEqual({ done: 0, total: 0, started: false });
    });
  });

  describe("when a work package is in progress and none is done", () => {
    const roadmap = () => doc([pack("1", "TR-1", [], "in-progress"), pack("2", "TR-1", [], "planned"), pack("3", "TR-2", [], "planned")]);

    it("has started the transition", () => {
      expect(transitionProgress(roadmap(), "TR-1").started).toBe(true);
    });

    it("has not started a transition whose packages are only planned", () => {
      expect(transitionProgress(roadmap(), "TR-2").started).toBe(false);
    });
  });
});

describe("Following a block through the transitions", () => {
  describe("when a transition changes, retires or brings in a block", () => {
    const roadmap = () => doc([pack("WP", "TR-2", ["b", "c", "d"])]);

    it("keeps a changed block's baseline state until the transition, then its target state", () => {
      expect(kinds(blockRow(block("b", "changed"), roadmap()))).toEqual(["present", "present", "changing", "present", "present"]);
    });

    it("keeps a retired block until the transition retires it, then has it absent", () => {
      expect(kinds(blockRow(block("c", "retired"), roadmap()))).toEqual(["present", "present", "retiring", "absent", "absent"]);
    });

    it("has a new block absent until the transition brings it in", () => {
      expect(kinds(blockRow(block("d", "new"), roadmap()))).toEqual(["absent", "absent", "arriving", "present", "present"]);
    });
  });

  describe("when the block is retained", () => {
    it("is in place at every stage", () => {
      expect(kinds(blockRow(block("a", "retained"), doc([pack("WP", "TR-1", ["a"])])))).toEqual(["present", "present", "present", "present", "present"]);
    });
  });

  describe("when several transitions work on a block", () => {
    it("marks each of them, and has the block still there between them", () => {
      const roadmap = doc([pack("1", "TR-1", ["c"]), pack("2", "TR-3", ["c"])]);
      expect(kinds(blockRow(block("c", "retired"), roadmap))).toEqual(["present", "retiring", "present", "retiring", "absent"]);
    });
  });

  describe("when a transition has several covering work packages", () => {
    const row = () => blockRow(block("b", "changed"), doc([pack("1", "TR-1", ["b"], "done"), pack("2", "TR-2", ["b"], "done"), pack("3", "TR-2", ["b"], "in-progress")]));

    it("says the change is done when every covering package in the transition is done", () => {
      expect(row().cells[1]).toMatchObject({ kind: "changing", done: true });
    });

    it("says the change is not done when one is not", () => {
      expect(row().cells[2]).toMatchObject({ kind: "changing", done: false });
    });

    it("lists the packages covering the change", () => {
      expect(row().cells[2].packages.map((item) => item.id)).toEqual(["2", "3"]);
    });
  });

  describe("when no transition's work package covers a gap", () => {
    const roadmap = () => doc([pack("1", "TR-1", ["d"], "dropped"), pack("2", "", ["d"])]);

    it("flags the target of a new block as unscheduled, leaving out dropped and unscheduled packages", () => {
      expect(kinds(blockRow(block("d", "new"), roadmap()))).toEqual(["absent", "absent", "absent", "absent", "unscheduled"]);
    });

    it("leaves a retained block present", () => {
      expect(kinds(blockRow(block("a", "retained"), roadmap())).at(-1)).toBe("present");
    });
  });

  describe("when there are no transitions", () => {
    it("goes straight from baseline to an unscheduled target", () => {
      expect(kinds(blockRow(block("c", "retired"), doc([], [])))).toEqual(["present", "unscheduled"]);
    });
  });
});

describe("Building the transformation matrix", () => {
  const blocks = () => [block("t", "new", "technology"), block("x", "changed"), block("b", "retired", "business"), block("keep", "retained", "business"), block("a", "changed", "application")];

  it("groups the blocks that change by domain in TOGAF's order, those with none last, leaving retained ones out", () => {
    expect(transformationMatrix(blocks(), doc([])).map((group) => [group.label, group.rows.map((row) => row.block.id)])).toEqual([
      ["Business", ["b"]],
      ["Application", ["a"]],
      ["Technology", ["t"]],
      ["No domain", ["x"]],
    ]);
  });

  describe("when retained blocks are asked for", () => {
    it("includes them", () => {
      expect(transformationMatrix(blocks(), doc([]), true)[0].rows.map((row) => row.block.id)).toEqual(["b", "keep"]);
    });
  });
});
