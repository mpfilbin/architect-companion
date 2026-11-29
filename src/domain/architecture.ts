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

export function provenanceNote(style: StyleProfile): string {
  return style.fromWorksheet
    ? "Based on Mark Richards' Architecture Styles Worksheet (v2.0). Agility, security, and availability are estimates. Cost: more dots means cheaper."
    : "Estimated. This style is not on the Architecture Styles Worksheet. Cost: more dots means cheaper.";
}

/** The app's "Record as decision" ADR for a style; saveAdr assigns the number and file name. */
export function styleDecision(style: StyleProfile, rationale: string, date: string): Adr {
  return {
    ...blankAdr(date),
    title: `Adopt ${style.name}`,
    status: "proposed",
    tags: ["style"],
    context: `${style.summary}\n\nUse it when: ${style.when}`,
    decision: rationale.trim() || `Use ${style.name} as the primary architectural style.`,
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
