import { blankAdr } from "./adr";
import { STYLES, TOPOLOGIES, stylesByTopology, type StyleProfile } from "./catalog";
import type { Adr, BuildingBlock, QualityItem } from "./types";

/** Styles in display order: monolithic group first, then distributed (the app's ORDERED_STYLES). */
export const ORDERED_STYLES: StyleProfile[] = TOPOLOGIES.flatMap((topology) => stylesByTopology(topology.id));

export function topologyLabel(style: StyleProfile): string {
  return TOPOLOGIES.find((topology) => topology.id === style.topology)?.label ?? style.topology;
}

/** The characteristics Compare scores against: driving or high priority. */
export function styleDrivers(items: QualityItem[]): QualityItem[] {
  return items.filter((item) => item.driving || item.priority === "high");
}

export function ratingTone(value: number): "green" | "yellow" | "red" {
  return value >= 4 ? "green" : value === 3 ? "yellow" : "red";
}

/** The app's "Record as decision" ADR for a style; saveAdr assigns the number and file name. */
export function styleDecision(style: StyleProfile, date: string): Adr {
  return {
    ...blankAdr(date),
    title: `Adopt ${style.name}`,
    status: "proposed",
    tags: ["style"],
    context: `${style.summary}\n\nUse it when: ${style.when}`,
    decision: `Use ${style.name} as the primary architectural style.`,
    consequences: style.pitfalls.map((pitfall) => `- ${pitfall}`).join("\n"),
    alternatives: STYLES.filter((other) => other.id !== style.id)
      .map((other) => `- ${other.name}: ${other.summary}`)
      .join("\n"),
  };
}

export function newBlock(input: { name: string; kind: string; responsibility: string }, id: string): BuildingBlock {
  return {
    id,
    name: input.name.trim(),
    kind: input.kind,
    responsibility: input.responsibility.trim(),
    technology: "",
    dependsOn: [],
    state: "retained",
    domain: "",
    change: "",
  };
}

/** Building-block kinds every style offers, after the style's own kinds. */
export const COMMON_BLOCK_KINDS = [
  "User interface",
  "API gateway",
  "Database",
  "Cache",
  "Message queue",
  "External system",
  "Batch job",
  "Library",
  "Identity provider",
];

/** The kinds of a business block (ADM phase B), offered instead of the style's kinds. */
export const BUSINESS_BLOCK_KINDS = ["Business capability", "Business process", "Business service", "Organization unit", "Role"];

/**
 * The Kind choices for a block: the style's kinds (plus the block's current kind when it is on neither list, so
 * it is kept), then the common kinds the style does not already offer.
 */
export function blockKindGroups(styleKinds: string[], current: string): { style: string[]; common: string[] } {
  const offList = current !== "" && !styleKinds.includes(current) && !COMMON_BLOCK_KINDS.includes(current);
  return {
    style: offList ? [...styleKinds, current] : [...styleKinds],
    common: COMMON_BLOCK_KINDS.filter((kind) => !styleKinds.includes(kind)),
  };
}

/** The Kind choices for a block in the Business domain: the business kinds, plus its current kind when it is none of them. */
export function businessKindGroups(current: string): { style: string[]; common: string[] } {
  const offList = current !== "" && !BUSINESS_BLOCK_KINDS.includes(current);
  return { style: offList ? [...BUSINESS_BLOCK_KINDS, current] : [...BUSINESS_BLOCK_KINDS], common: [] };
}

/** A block that is changed, retired or new has to say what happens to it; one that is simply retained does not. */
export function blockNeedsChange(block: Pick<BuildingBlock, "state" | "change">): boolean {
  return block.state !== "retained" && block.change.trim() === "";
}
