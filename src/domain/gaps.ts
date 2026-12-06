import type { BlockDomain, BlockState, BuildingBlock } from "./types";

/** What happens to a block between the baseline (today) and the target. */
export const BLOCK_STATES: { value: BlockState; label: string; detail: string }[] = [
  { value: "retained", label: "Retained", detail: "Exists today and stays as it is." },
  { value: "changed", label: "Changed", detail: "Exists today and will be modified." },
  { value: "retired", label: "Retired", detail: "Exists today and will be removed." },
  { value: "new", label: "New", detail: "Does not exist yet and will be built or bought." },
];

/** In TOGAF's order: business (phase B), then application and data (C), then technology (D). */
export const BLOCK_DOMAINS: { value: BlockDomain; label: string }[] = [
  { value: "business", label: "Business" },
  { value: "application", label: "Application" },
  { value: "data", label: "Data" },
  { value: "technology", label: "Technology" },
];

export const NO_DOMAIN = "No domain";

export function stateLabel(state: BlockState): string {
  return BLOCK_STATES.find((entry) => entry.value === state)?.label ?? state;
}

export function domainLabel(domain: BlockDomain): string {
  return BLOCK_DOMAINS.find((entry) => entry.value === domain)?.label ?? NO_DOMAIN;
}

/** The colour of a state's badge: a gap stands out, a retained block does not. */
export function stateTone(state: BlockState): "green" | "yellow" | "red" | "plain" {
  return state === "new" ? "green" : state === "changed" ? "yellow" : state === "retired" ? "red" : "plain";
}

export const inBaseline = (block: BuildingBlock): boolean => block.state !== "new";
export const inTarget = (block: BuildingBlock): boolean => block.state !== "retired";
export const isGap = (block: BuildingBlock): boolean => block.state !== "retained";

export type BlockView = "all" | "baseline" | "target";

export function viewBlocks(blocks: BuildingBlock[], view: BlockView): BuildingBlock[] {
  return view === "baseline" ? blocks.filter(inBaseline) : view === "target" ? blocks.filter(inTarget) : blocks;
}

export function gapCounts(blocks: BuildingBlock[]): Record<BlockState, number> {
  const counts: Record<BlockState, number> = { retained: 0, changed: 0, retired: 0, new: 0 };
  for (const block of blocks) counts[block.state] += 1;
  return counts;
}

/** The blocks that are not retained, grouped by domain: the four domains in order, then those without one. */
export function gapsByDomain(blocks: BuildingBlock[]): { domain: BlockDomain; label: string; blocks: BuildingBlock[] }[] {
  const gaps = blocks.filter(isGap);
  const order: BlockDomain[] = [...BLOCK_DOMAINS.map((entry) => entry.value), ""];
  return order
    .map((domain) => ({ domain, label: domainLabel(domain), blocks: gaps.filter((block) => block.domain === domain) }))
    .filter((group) => group.blocks.length > 0);
}

/** Blocks that change, go or arrive without saying how or why. */
export function unexplainedGaps(blocks: BuildingBlock[]): BuildingBlock[] {
  return blocks.filter((block) => isGap(block) && !block.change.trim());
}

/** Blocks in the target that depend on a block being retired, so they would lose it. */
export function dependingOnRetired(blocks: BuildingBlock[]): { block: BuildingBlock; retired: BuildingBlock[] }[] {
  const retired = blocks.filter((block) => block.state === "retired");
  return blocks
    .filter(inTarget)
    .map((block) => ({ block, retired: retired.filter((other) => block.dependsOn.includes(other.id)) }))
    .filter((entry) => entry.retired.length > 0);
}
