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

describe("architectureEnds", () => {
  it("counts what exists today and in the target, and what changes, retires and arrives", () => {
    const blocks = [block("a", "retained"), block("b", "changed"), block("c", "retired"), block("d", "new"), block("e", "new")];
    expect(architectureEnds(blocks)).toEqual({ baseline: { blocks: 3, changing: 1, retiring: 1 }, target: { blocks: 4, arriving: 2 } });
  });
});

describe("transitionProgress", () => {
  it("counts a transition's done work packages out of those still going ahead", () => {
    const roadmap = doc([pack("1", "TR-1", [], "done"), pack("2", "TR-1", [], "in-progress"), pack("3", "TR-1", [], "dropped"), pack("4", "TR-2", [], "done")]);
    expect(transitionProgress(roadmap, "TR-1")).toEqual({ done: 1, total: 2, started: true });
    expect(transitionProgress(roadmap, "TR-2")).toEqual({ done: 1, total: 1, started: false });
    expect(transitionProgress(roadmap, "TR-3")).toEqual({ done: 0, total: 0, started: false });
  });

  it("counts a transition as started once a work package is in progress, even with none done", () => {
    const roadmap = doc([pack("1", "TR-1", [], "in-progress"), pack("2", "TR-1", [], "planned"), pack("3", "TR-2", [], "planned")]);
    expect(transitionProgress(roadmap, "TR-1").started).toBe(true);
    expect(transitionProgress(roadmap, "TR-2").started).toBe(false);
  });
});

describe("blockRow", () => {
  it("keeps a block's baseline state until the transition that changes it, then its target state", () => {
    const roadmap = doc([pack("WP", "TR-2", ["b", "c", "d"])]);
    expect(kinds(blockRow(block("b", "changed"), roadmap))).toEqual(["present", "present", "changing", "present", "present"]);
    expect(kinds(blockRow(block("c", "retired"), roadmap))).toEqual(["present", "present", "retiring", "absent", "absent"]);
    expect(kinds(blockRow(block("d", "new"), roadmap))).toEqual(["absent", "absent", "arriving", "present", "present"]);
  });

  it("shows a retained block in place at every stage", () => {
    expect(kinds(blockRow(block("a", "retained"), doc([pack("WP", "TR-1", ["a"])])))).toEqual(["present", "present", "present", "present", "present"]);
  });

  it("marks each transition that works on a block, and the block as still there between them", () => {
    const roadmap = doc([pack("1", "TR-1", ["c"]), pack("2", "TR-3", ["c"])]);
    expect(kinds(blockRow(block("c", "retired"), roadmap))).toEqual(["present", "retiring", "present", "retiring", "absent"]);
  });

  it("says a change is done only when every covering work package in that transition is", () => {
    const roadmap = doc([pack("1", "TR-1", ["b"], "done"), pack("2", "TR-2", ["b"], "done"), pack("3", "TR-2", ["b"], "in-progress")]);
    const row = blockRow(block("b", "changed"), roadmap);
    expect(row.cells[1]).toMatchObject({ kind: "changing", done: true });
    expect(row.cells[2]).toMatchObject({ kind: "changing", done: false });
    expect(row.cells[2].packages.map((item) => item.id)).toEqual(["2", "3"]);
  });

  it("flags the target of a gap no transition's work package covers, leaving out dropped and unscheduled packages", () => {
    const roadmap = doc([pack("1", "TR-1", ["d"], "dropped"), pack("2", "", ["d"])]);
    expect(kinds(blockRow(block("d", "new"), roadmap))).toEqual(["absent", "absent", "absent", "absent", "unscheduled"]);
    expect(kinds(blockRow(block("a", "retained"), roadmap)).at(-1)).toBe("present");
  });

  it("goes straight from baseline to target when there are no transitions", () => {
    expect(kinds(blockRow(block("c", "retired"), doc([], [])))).toEqual(["present", "unscheduled"]);
  });
});

describe("transformationMatrix", () => {
  it("groups the blocks that change by domain in TOGAF's order, those with none last, and leaves retained ones out unless asked", () => {
    const blocks = [block("t", "new", "technology"), block("x", "changed"), block("b", "retired", "business"), block("keep", "retained", "business"), block("a", "changed", "application")];
    const groups = transformationMatrix(blocks, doc([]));
    expect(groups.map((group) => [group.label, group.rows.map((row) => row.block.id)])).toEqual([
      ["Business", ["b"]],
      ["Application", ["a"]],
      ["Technology", ["t"]],
      ["No domain", ["x"]],
    ]);
    expect(transformationMatrix(blocks, doc([]), true)[0].rows.map((row) => row.block.id)).toEqual(["b", "keep"]);
  });
});
