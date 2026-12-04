import { diagramTitle } from "./diagrams";
import { baseName, isValidItemPath } from "./folders";
import { slugify } from "./slug";

export const SKETCH_EXTENSION = ".tldr";

export type SketchEngine = "tldraw" | "excalidraw";

/** File names the Excalidraw plugin uses: its Markdown format and the legacy raw format. */
export const EXCALIDRAW_EXTENSIONS = [".excalidraw.md", ".excalidraw"];

export interface SketchInfo {
  /** The file's path under sketches/ ("payments/context.tldr"); just its name at the top level. */
  fileName: string;
  title: string;
  /** Which editor owns the file, from its name. */
  engine: SketchEngine;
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

function isSafeName(name: string): boolean {
  return typeof name === "string" && name !== "" && !name.startsWith(".") && !name.includes("/") && !name.includes("\\");
}

export function isExcalidrawSketchName(name: string): boolean {
  return isSafeName(name) && EXCALIDRAW_EXTENSIONS.some((ext) => name.endsWith(ext) && name.length > ext.length);
}

export function isAnySketchName(name: string): boolean {
  return isValidSketchFileName(name) || isExcalidrawSketchName(name);
}

/** A sketch file name, optionally inside folders under sketches/. */
export function isAnySketchPath(path: string): boolean {
  return isValidItemPath(path, isAnySketchName);
}

export function isValidSketchPath(path: string): boolean {
  return isValidItemPath(path, isValidSketchFileName);
}

export function sketchEngine(path: string): SketchEngine {
  return isExcalidrawSketchName(baseName(path)) ? "excalidraw" : "tldraw";
}

export function sketchTitle(path: string): string {
  const fileName = baseName(path);
  const ext = EXCALIDRAW_EXTENSIONS.find((candidate) => fileName.endsWith(candidate));
  if (!ext) return diagramTitle(fileName);
  const base = fileName.slice(0, -ext.length);
  // Names the user typed in Excalidraw keep their spelling; our slugs become Title Case.
  if (/\s/.test(base)) return base;
  return base
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function sketchFileName(title: string, taken: (name: string) => boolean): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Sketch name is required");
  const base = slugify(trimmed);
  let name = `${base}${SKETCH_EXTENSION}`;
  for (let suffix = 2; taken(name); suffix += 1) name = `${base}-${suffix}${SKETCH_EXTENSION}`;
  return name;
}

/** A slug base name that no sketch file uses with any extension (.tldr, .excalidraw.md, .excalidraw). */
export function uniqueSketchBase(title: string, taken: (fileName: string) => boolean): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Sketch name is required");
  const base = slugify(trimmed);
  const used = (candidate: string) => [SKETCH_EXTENSION, ...EXCALIDRAW_EXTENSIONS].some((ext) => taken(`${candidate}${ext}`));
  let candidate = base;
  for (let suffix = 2; used(candidate); suffix += 1) candidate = `${base}-${suffix}`;
  return candidate;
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

function isRemote(value: unknown): value is string {
  return typeof value === "string" && value !== "" && !/^data:/i.test(value.trim());
}

/**
 * Neutralises every record field tldraw would load from the network (threat model C-15): an image or video
 * asset's non-data: `src` becomes null, a bookmark asset's non-data: `image` and `favicon` become "", and an
 * embed shape's `url` becomes "" so it can never become an iframe. Anything else is returned unchanged.
 */
export function sanitizeSketchRecord<T>(record: T): T {
  if (!isRecord(record) || !isRecord(record.props)) return record;
  const { typeName, type, props } = record;
  const changes: Record<string, unknown> = {};
  if (typeName === "asset" && (type === "image" || type === "video") && isRemote(props.src)) changes.src = null;
  if (typeName === "asset" && type === "bookmark") {
    if (isRemote(props.image)) changes.image = "";
    if (isRemote(props.favicon)) changes.favicon = "";
  }
  if (typeName === "shape" && type === "embed" && typeof props.url === "string" && props.url !== "") changes.url = "";
  if (Object.keys(changes).length === 0) return record;
  return { ...record, props: { ...props, ...changes } } as T;
}

function sanitizeStore(store: unknown): unknown {
  if (!isRecord(store)) return store;
  return Object.fromEntries(Object.entries(store).map(([id, record]) => [id, sanitizeSketchRecord(record)]));
}

/** sanitizeSketchRecord over a snapshot in the app's `{document, session}` format or tldraw's `{store, schema}`. */
export function sanitizeSketchSnapshot(snapshot: unknown): unknown {
  if (!isRecord(snapshot)) return snapshot;
  const { document } = snapshot;
  if (isRecord(document) && "store" in document) return { ...snapshot, document: { ...document, store: sanitizeStore(document.store) } };
  if ("store" in snapshot) return { ...snapshot, store: sanitizeStore(snapshot.store) };
  return snapshot;
}
