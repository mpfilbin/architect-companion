import { CHARACTERISTICS, TENSIONS, characteristicById, type CharacteristicDef, type Tension } from "./catalog";
import type { QualityItem } from "./types";

export const QUALITY_PRIORITIES: { value: "high" | "medium" | "low"; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export function availableCharacteristics(items: QualityItem[]): CharacteristicDef[] {
  return CHARACTERISTICS.filter((def) => !items.some((item) => item.catalogId === def.id));
}

/** Tensions with at least one side in the project, and whether both sides are (app parity). */
export function relevantTensions(items: QualityItem[]): { tension: Tension; bothPresent: boolean }[] {
  const has = (id: string) => items.some((item) => item.catalogId === id);
  return TENSIONS.filter((t) => has(t.leftId) || has(t.rightId)).map((tension) => ({
    tension,
    bothPresent: has(tension.leftId) && has(tension.rightId),
  }));
}

/**
 * The characteristics matching `query`, best first. Every word typed must appear in the name or the category; a name
 * that starts with the query comes first, then one with a word that does, then any other match, each in the given order.
 */
export function searchCharacteristics(defs: CharacteristicDef[], query: string): CharacteristicDef[] {
  const wanted = query.trim().toLowerCase();
  const terms = wanted.split(/\s+/);
  const rank = (name: string): number => {
    if (name.startsWith(wanted)) return 0;
    if (name.split(/[\s-]+/).some((word) => word.startsWith(wanted))) return 1;
    return name.includes(wanted) ? 2 : 3;
  };
  return defs
    .filter((def) => terms.every((term) => `${def.name} ${def.category}`.toLowerCase().includes(term)))
    .sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()));
}

export function newQualityItem(catalogId: string, id: string): QualityItem {
  const def = characteristicById(catalogId);
  if (!def) throw new Error("Choose a characteristic from the catalog");
  return {
    id,
    catalogId: def.id,
    name: def.name,
    category: def.category,
    definition: def.definition,
    priority: "medium",
    driving: false,
    scenario: { source: "", stimulus: "", environment: "", response: "", measure: "" },
    adrIds: [],
    notes: "",
  };
}

export function drivingCount(items: QualityItem[]): number {
  return items.filter((item) => item.driving).length;
}

/**
 * Where an item ends up when it is dropped into a gap. `slot` counts gaps from the top (0 is above the first row, n is
 * below the last), measured before the item is lifted out, so a gap below the item's own row shifts up by one.
 */
export function indexAfterDrop(from: number, slot: number): number {
  return slot > from ? slot - 1 : slot;
}
