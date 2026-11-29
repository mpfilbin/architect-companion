import { diagramTitle } from "./diagrams";
import { slugify } from "./slug";

export const SKETCH_EXTENSION = ".tldr";

export interface SketchInfo {
  fileName: string;
  title: string;
  /** File modification time, ms. */
  updatedAt: number;
}

export interface SketchDoc extends SketchInfo {
  /** The raw file text. */
  text: string;
  /** Something tldraw's loadSnapshot accepts, or null for a blank canvas. */
  snapshot: unknown | null;
  /** Why the file couldn't be read; such a file must not be overwritten without asking. */
  problem?: string;
}

export function isValidSketchFileName(name: string): boolean {
  return (
    typeof name === "string" &&
    name.endsWith(SKETCH_EXTENSION) &&
    name.length > SKETCH_EXTENSION.length &&
    !name.startsWith(".") &&
    !name.includes("/") &&
    !name.includes("\\")
  );
}

export function sketchTitle(fileName: string): string {
  return diagramTitle(fileName);
}

export function sketchFileName(title: string, taken: (name: string) => boolean): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Sketch name is required");
  const base = slugify(trimmed);
  let name = `${base}${SKETCH_EXTENSION}`;
  for (let suffix = 2; taken(name); suffix += 1) name = `${base}-${suffix}${SKETCH_EXTENSION}`;
  return name;
}

/** The app's writeJsonAtomic format. */
export function serializeSketch(snapshot: unknown): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads the app's TLEditorSnapshot files and tldraw's own .tldr format (spec §11 Q3). */
export function parseSketch(text: string): { snapshot: unknown | null; problem?: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { snapshot: null, problem: "not valid JSON" };
  }
  if (!isRecord(value)) return { snapshot: null, problem: "not a tldraw sketch" };
  if (Object.keys(value).length === 0) return { snapshot: null };
  if ("document" in value) return { snapshot: value };
  if ("store" in value && "schema" in value) return { snapshot: value };
  if (Array.isArray(value.records) && "schema" in value) {
    const store: Record<string, unknown> = {};
    for (const record of value.records) {
      if (isRecord(record) && typeof record.id === "string") store[record.id] = record;
    }
    return { snapshot: { schema: value.schema, store } };
  }
  return { snapshot: null, problem: "not a tldraw sketch" };
}
