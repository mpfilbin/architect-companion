import type { BuildingBlock, Level, RoadmapDoc, Transition, WorkPackage, WorkPackageStatus } from "./types";
import { isGap } from "./gaps";
import { brokenLinks, type LinkData } from "./links";

export const WORK_PACKAGE_STATUSES: { value: WorkPackageStatus; label: string }[] = [
  { value: "proposed", label: "Proposed" },
  { value: "planned", label: "Planned" },
  { value: "in-progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "dropped", label: "Dropped" },
];

/** The ratings offered for value, effort and risk; empty is "not set". */
export const RATINGS: { value: Level | ""; label: string }[] = [
  { value: "", label: "Not set" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export function statusLabel(status: WorkPackageStatus): string {
  return WORK_PACKAGE_STATUSES.find((entry) => entry.value === status)?.label ?? status;
}

export function statusTone(status: WorkPackageStatus): "plain" | "blue" | "yellow" | "green" | "red" {
  return status === "planned" ? "blue" : status === "in-progress" ? "yellow" : status === "done" ? "green" : status === "dropped" ? "red" : "plain";
}

export function ratingLabel(rating: Level | ""): string {
  return RATINGS.find((entry) => entry.value === rating)?.label ?? "Not set";
}

function nextNumber(ids: string[]): number {
  return ids.reduce((max, id) => Math.max(max, Number.parseInt(id.split("-")[1] ?? "0", 10) || 0), 0) + 1;
}

const numbered = (prefix: string, ids: string[]): string => `${prefix}-${String(nextNumber(ids)).padStart(3, "0")}`;

/** A new work package, numbered one past the highest. */
export function blankWorkPackage(items: WorkPackage[]): WorkPackage {
  return {
    id: numbered("WP", items.map((item) => item.id)),
    name: "",
    description: "",
    status: "proposed",
    transitionId: "",
    blockIds: [],
    dependsOn: [],
    value: "",
    effort: "",
    risk: "",
    owner: "",
    links: [],
    notes: "",
  };
}

/** A new transition, numbered one past the highest. */
export function blankTransition(items: Transition[]): Transition {
  return { id: numbered("TR", items.map((item) => item.id)), name: "", timing: "", description: "" };
}

/** Work packages are counted unless they were dropped. */
const live = (item: WorkPackage): boolean => item.status !== "dropped";

export interface Column {
  /** The transition, or null for the packages that belong to none. */
  transition: Transition | null;
  packages: WorkPackage[];
}

/** One column per transition, in order, then the work packages that belong to none (or to one that is gone). */
export function roadmapColumns(doc: RoadmapDoc): Column[] {
  const known = new Set(doc.transitions.map((transition) => transition.id));
  const columns: Column[] = doc.transitions.map((transition) => ({
    transition,
    packages: doc.workPackages.filter((item) => item.transitionId === transition.id),
  }));
  columns.push({ transition: null, packages: doc.workPackages.filter((item) => !known.has(item.transitionId)) });
  return columns;
}

/** The work packages that cover a block, leaving out dropped ones. */
export function packagesCovering(doc: RoadmapDoc, blockId: string): WorkPackage[] {
  return doc.workPackages.filter((item) => live(item) && item.blockIds.includes(blockId));
}

/** Blocks that are gaps and are on no work package that is still going ahead. */
export function uncoveredGaps(blocks: BuildingBlock[], doc: RoadmapDoc): BuildingBlock[] {
  return blocks.filter((block) => isGap(block) && packagesCovering(doc, block.id).length === 0);
}

/** Position of a transition in the order; a work package without one comes after every transition. */
function stage(doc: RoadmapDoc, transitionId: string): number {
  const index = doc.transitions.findIndex((transition) => transition.id === transitionId);
  return index === -1 ? doc.transitions.length : index;
}

/** Work packages placed in an earlier transition than one they depend on. Unscheduled packages are never flagged. */
export function plannedTooEarly(doc: RoadmapDoc): { item: WorkPackage; after: WorkPackage[] }[] {
  return doc.workPackages
    .filter((item) => live(item) && item.transitionId !== "" && doc.transitions.some((transition) => transition.id === item.transitionId))
    .map((item) => ({
      item,
      after: item.dependsOn
        .map((id) => doc.workPackages.find((other) => other.id === id))
        .filter((other): other is WorkPackage => !!other && live(other) && stage(doc, other.transitionId) > stage(doc, item.transitionId)),
    }))
    .filter((entry) => entry.after.length > 0);
}

/** What each work package refers to that is gone: a block, another work package, a transition, or a link. */
export function brokenReferences(doc: RoadmapDoc, blocks: BuildingBlock[], data: LinkData): { item: WorkPackage; missing: string[] }[] {
  return doc.workPackages
    .map((item) => ({
      item,
      missing: [
        ...item.blockIds.filter((id) => !blocks.some((block) => block.id === id)),
        ...item.dependsOn.filter((id) => !doc.workPackages.some((other) => other.id === id)),
        ...(item.transitionId && !doc.transitions.some((transition) => transition.id === item.transitionId) ? [item.transitionId] : []),
        ...brokenLinks(item.links, data).map((link) => link.id),
      ],
    }))
    .filter((entry) => entry.missing.length > 0);
}

export function roadmapSubtitle(doc: RoadmapDoc): string {
  const packages = doc.workPackages.length;
  const stages = doc.transitions.length;
  if (packages === 0 && stages === 0) return "Nothing planned yet";
  return `${packages} ${packages === 1 ? "work package" : "work packages"} · ${stages} ${stages === 1 ? "transition" : "transitions"}`;
}

export const doneCount = (doc: RoadmapDoc): number => doc.workPackages.filter((item) => item.status === "done").length;

/** The work packages still counted in "N of M done": the ones that were not dropped. */
export const liveCount = (doc: RoadmapDoc): number => doc.workPackages.filter(live).length;
