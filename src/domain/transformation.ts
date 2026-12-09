import { BLOCK_DOMAINS, NO_DOMAIN, inBaseline, inTarget } from "./gaps";
import type { BlockDomain, BuildingBlock, RoadmapDoc, WorkPackage } from "./types";

/**
 * How the architecture gets from the baseline to the target, as the Roadmap tab draws it: what each end holds, how far
 * each transition has got, and each building block's state at every stage. Nothing is stored; all of it is read from
 * the building blocks (their state) and the roadmap (which transition's work packages cover them).
 */

/** Work packages still going ahead: dropped ones neither count nor change a block. */
const live = (item: WorkPackage): boolean => item.status !== "dropped";

export interface ArchitectureEnds {
  baseline: { blocks: number; changing: number; retiring: number };
  target: { blocks: number; arriving: number };
}

export function architectureEnds(blocks: BuildingBlock[]): ArchitectureEnds {
  const count = (state: BuildingBlock["state"]): number => blocks.filter((block) => block.state === state).length;
  return {
    baseline: { blocks: blocks.filter(inBaseline).length, changing: count("changed"), retiring: count("retired") },
    target: { blocks: blocks.filter(inTarget).length, arriving: count("new") },
  };
}

export interface Progress {
  done: number;
  total: number;
  /** Some work has begun (a package is in progress or done) but not all of it is done. */
  started: boolean;
}

/** How many of a transition's work packages are done, dropped ones left out. */
export function transitionProgress(doc: RoadmapDoc, transitionId: string): Progress {
  const packages = doc.workPackages.filter((item) => live(item) && item.transitionId === transitionId);
  const done = packages.filter((item) => item.status === "done").length;
  const begun = packages.some((item) => item.status === "in-progress" || item.status === "done");
  return { done, total: packages.length, started: begun && done < packages.length };
}

/**
 * A block at one stage. `present` and `absent` say whether it is part of the architecture then; the other three are
 * the stage in which a work package changes it. `unscheduled` marks the target of a gap that no transition's work
 * package covers, so nothing on the roadmap gets it there.
 */
export type CellKind = "present" | "absent" | "changing" | "retiring" | "arriving" | "unscheduled";

export interface StageCell {
  kind: CellKind;
  /** For a change: every covering work package in the stage is done. */
  done: boolean;
  /** For a change: the work packages in the stage that cover the block. */
  packages: WorkPackage[];
}

export interface BlockRow {
  block: BuildingBlock;
  /** The baseline, each transition in order, then the target. */
  cells: StageCell[];
}

export interface DomainGroup {
  domain: BlockDomain;
  label: string;
  rows: BlockRow[];
}

const EVENT: Record<BuildingBlock["state"], CellKind> = { retained: "present", changed: "changing", retired: "retiring", new: "arriving" };
const cell = (kind: CellKind, packages: WorkPackage[] = []): StageCell => ({
  kind,
  done: packages.length > 0 && packages.every((item) => item.status === "done"),
  packages,
});

/** One block's row: its baseline state until a transition changes it, then its target state. */
export function blockRow(block: BuildingBlock, doc: RoadmapDoc): BlockRow {
  const covering = (transitionId: string) => doc.workPackages.filter((item) => live(item) && item.transitionId === transitionId && item.blockIds.includes(block.id));
  const stages = doc.transitions.map((transition) => covering(transition.id));
  const first = stages.findIndex((packages) => packages.length > 0);
  const last = stages.length - 1 - [...stages].reverse().findIndex((packages) => packages.length > 0);
  const before = cell(inBaseline(block) ? "present" : "absent");
  const after = cell(inTarget(block) ? "present" : "absent");
  const changes = block.state !== "retained";
  const middle = stages.map((packages, index) => {
    if (!changes || first === -1 || index < first) return before;
    if (packages.length > 0) return cell(EVENT[block.state], packages);
    // Between two transitions that both work on it, the block is still there: half built, or not yet gone.
    return index < last ? cell("present") : after;
  });
  const target = changes && first === -1 ? cell("unscheduled") : after;
  return { block, cells: [before, ...middle, target] };
}

/**
 * The rows of the matrix, grouped by domain in TOGAF's order with blocks that have none last; empty groups are left
 * out. Retained blocks are included only when asked for: they look the same at every stage.
 */
export function transformationMatrix(blocks: BuildingBlock[], doc: RoadmapDoc, includeRetained = false): DomainGroup[] {
  const shown = blocks.filter((block) => includeRetained || block.state !== "retained");
  const domains: { value: BlockDomain; label: string }[] = [...BLOCK_DOMAINS, { value: "", label: NO_DOMAIN }];
  return domains
    .map(({ value, label }) => ({
      domain: value,
      label,
      rows: shown.filter((block) => (BLOCK_DOMAINS.some((entry) => entry.value === block.domain) ? block.domain : "") === value).map((block) => blockRow(block, doc)),
    }))
    .filter((group) => group.rows.length > 0);
}
