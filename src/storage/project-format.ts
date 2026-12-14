import { NOT_A_PROJECT } from "../domain/project-errors";
import { isRecord } from "../domain/normalize";
import { parseJsonText } from "../domain/json-text";
import type { FileSystem } from "../kernel/ports/FileSystem";
import { SCHEMA_VERSION } from "../domain/types";
import { PROJECT_FILES } from "./paths";

export { NOT_A_PROJECT };

export function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export const NEWER_FORMAT = "This project uses a newer format than this version of Architect Companion. Update the plugin before editing it.";

/** Whether architect.json says a newer version of the format wrote this project. */
export function isNewerFormat(meta: unknown): boolean {
  return isRecord(meta) && typeof meta.schemaVersion === "number" && meta.schemaVersion > SCHEMA_VERSION;
}

/** Fields this plugin once stored and removed on purpose, by file. Saving drops them, unlike fields it never knew. */
export const RETIRED_FIELDS: Record<string, string[]> = {
  [PROJECT_FILES.architecture]: ["rationale"],
};

export function withoutRetired(relative: string, parsed: unknown): unknown {
  const retired = RETIRED_FIELDS[relative];
  if (!retired || !isRecord(parsed)) return parsed;
  return Object.fromEntries(Object.entries(parsed).filter(([key]) => !retired.includes(key)));
}

export function parsedOr(text: string, fallback: unknown): unknown {
  try {
    return parseJsonText(text);
  } catch {
    return fallback;
  }
}

export function cannotSave(relative: string): string {
  return `${relative} could not be read; fix or remove it before saving`;
}

/** The list-valued keys of each item file. Saving rewrites them, so they must load without losing entries. */
export const COLLECTIONS: Record<string, string[]> = {
  [PROJECT_FILES.architecture]: ["blocks"],
  [PROJECT_FILES.quality]: ["items", "tradeoffs"],
  [PROJECT_FILES.requirements]: ["items"],
  [PROJECT_FILES.risks]: ["items"],
  [PROJECT_FILES.principles]: ["items"],
  [PROJECT_FILES.stakeholders]: ["items"],
  [PROJECT_FILES.roadmap]: ["transitions", "workPackages"],
  [PROJECT_FILES.reviews]: ["items"],
  [PROJECT_FILES.changeRequests]: ["items"],
};

/**
 * Why saving `normalized` back over `parsed` would lose data, or null when it wouldn't:
 * the root isn't an object, a collection isn't a list, or the normalizer dropped entries (e.g. ones with no id).
 */
export function shapeProblem(relative: string, parsed: unknown, normalized: unknown): string | null {
  if (relative === PROJECT_FILES.vision) return visionProblem(parsed);
  const keys = COLLECTIONS[relative];
  if (!keys) return null;
  if (!isRecord(parsed)) return "expected a JSON object";
  const doc = normalized as Record<string, unknown[]>;
  for (const key of keys) {
    const raw = parsed[key];
    if (raw === undefined) continue;
    if (!Array.isArray(raw)) return `"${key}" is not a list`;
    const dropped = raw.length - doc[key].length;
    if (dropped > 0) return `${dropped} ${dropped === 1 ? "entry" : "entries"} in "${key}" could not be loaded (missing an id?)`;
    // Deleting or replacing goes by id, so two entries with one id would be deleted together or only one of them edited.
    const seen = new Set<string>();
    for (const entry of doc[key] as { id?: unknown }[]) {
      if (typeof entry.id !== "string") continue;
      if (seen.has(entry.id)) return `"${key}" has more than one entry with the id ${entry.id}`;
      seen.add(entry.id);
    }
  }
  return null;
}

/** The vision's lists hold text; an entry of another kind (something a newer version stored) would be dropped on save. */
export const VISION_LISTS = ["drivers", "goals", "inScope", "outOfScope"];

export function visionProblem(parsed: unknown): string | null {
  if (!isRecord(parsed)) return "expected a JSON object";
  for (const key of VISION_LISTS) {
    const raw = parsed[key];
    if (raw === undefined || typeof raw === "string") continue;
    if (!Array.isArray(raw)) return `"${key}" is not a list`;
    if (raw.some((entry) => typeof entry !== "string")) return `"${key}" has entries that are not text`;
  }
  return null;
}

export async function ensureFolder(files: FileSystem, path: string): Promise<void> {
  if (files.isFolder(path)) return;
  const slash = path.lastIndexOf("/");
  if (slash > 0) await ensureFolder(files, path.slice(0, slash));
  try {
    await files.createFolder(path);
  } catch (error) {
    if (!files.isFolder(path)) throw error;
  }
}
