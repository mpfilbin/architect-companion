import type { Adr } from "../../domain/types";

/** Deep copy that also works on Svelte $state proxies. */
export function cloneAdr(adr: Adr): Adr {
  return JSON.parse(JSON.stringify(adr)) as Adr;
}

export function sameAdr(a: Adr, b: Adr): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function parseTags(text: string): string[] {
  return text.split(",").map((tag) => tag.trim()).filter(Boolean);
}

export function tagsText(tags: string[]): string {
  return tags.join(", ");
}

export type DiskSync =
  | { kind: "unchanged" }
  | { kind: "replace"; adr: Adr }
  | { kind: "conflict"; adr: Adr }
  | { kind: "gone" };

/**
 * Decides what the editor does when the project reloads. `loaded` is the version
 * the form started from; `draft` is the form's current content.
 */
export function syncFromDisk(state: { loaded: Adr | null; draft: Adr }, onDisk: Adr | undefined): DiskSync {
  if (!state.loaded) return { kind: "unchanged" };
  if (!onDisk) return { kind: "gone" };
  if (sameAdr(onDisk, state.loaded)) return { kind: "unchanged" };
  if (sameAdr(state.draft, state.loaded)) return { kind: "replace", adr: onDisk };
  return { kind: "conflict", adr: onDisk };
}
