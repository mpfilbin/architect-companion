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
