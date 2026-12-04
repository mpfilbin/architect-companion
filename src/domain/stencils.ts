import { overBytes } from "./encoding";
import { slugify } from "./slug";

/** The stencil library: groups of pictures and saved shapes, one JSON file per group. Pure; no obsidian, no DOM. */

export const STENCIL_FORMAT = "architect-companion-stencils";
const STENCIL_VERSION = 1;
export const DEFAULT_STENCIL_FOLDER = "Stencils";
export const MY_STENCILS = "My stencils";
export const DEFAULT_SVG_GROUP = "SVG icons";
export const MAX_NAME_LENGTH = 80;
export const MAX_SVG_BYTES = 2 * 1024 * 1024;
export const MAX_SHAPES_STENCIL_BYTES = 2 * 1024 * 1024;
export const MAX_PICTURE_SIDE = 160;
export const GROUP_FILE_SUFFIX = ".stencils.json";

const THUMBNAIL = /^data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]*$/;

export type StencilItem =
  | { id: string; name: string; kind: "picture"; svg: string; width: number; height: number }
  | { id: string; name: string; kind: "shapes"; content: unknown; thumbnail: string; width: number; height: number };

export interface StencilGroup {
  name: string;
  items: StencilItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A trimmed name of 1 to 80 characters, or null. */
export function cleanName(input: string): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim();
  return name.length > 0 && name.length <= MAX_NAME_LENGTH ? name : null;
}

/** `name`, or "name (2)", "name (3)" … the first that `taken` does not claim. */
export function uniqueName(name: string, taken: (name: string) => boolean): string {
  if (!taken(name)) return name;
  for (let n = 2; ; n += 1) {
    const candidate = `${name} (${n})`;
    if (!taken(candidate)) return candidate;
  }
}

/** A group's file name from its name; two names with the same slug get a numeric suffix. */
export function groupFileName(name: string, taken: (fileName: string) => boolean): string {
  const slug = slugify(name);
  let fileName = `${slug}${GROUP_FILE_SUFFIX}`;
  for (let n = 2; taken(fileName); n += 1) fileName = `${slug}-${n}${GROUP_FILE_SUFFIX}`;
  return fileName;
}

export function serializeGroup(group: StencilGroup): string {
  return `${JSON.stringify({ format: STENCIL_FORMAT, version: STENCIL_VERSION, name: group.name, items: group.items }, null, 2)}\n`;
}

/** A finite, positive width or height. */
export function validStencilSize(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Saved shapes in the form tldraw's paste takes (`TLContent`): shapes, assets and root shape ids as arrays, a
 * schema record, and bindings absent or an array. Checked so a stencil that could not be placed is never listed.
 */
export function isValidStencilContent(content: unknown): content is Record<string, unknown> {
  if (!isRecord(content)) return false;
  return (
    Array.isArray(content.shapes) &&
    Array.isArray(content.assets) &&
    Array.isArray(content.rootShapeIds) &&
    isRecord(content.schema) &&
    (content.bindings === undefined || Array.isArray(content.bindings))
  );
}

function parseItem(value: unknown): StencilItem | null {
  if (!isRecord(value) || typeof value.id !== "string" || value.id === "") return null;
  const name = typeof value.name === "string" ? cleanName(value.name) : null;
  if (name === null || !validStencilSize(value.width) || !validStencilSize(value.height)) return null;
  const [id, width, height] = [value.id, value.width, value.height];
  if (value.kind === "picture") {
    return typeof value.svg === "string" && !overBytes(value.svg, MAX_SVG_BYTES) ? { id, name, kind: "picture", svg: value.svg, width, height } : null;
  }
  if (value.kind === "shapes") {
    const ok = isValidStencilContent(value.content) && typeof value.thumbnail === "string" && THUMBNAIL.test(value.thumbnail);
    return ok ? { id, name, kind: "shapes", content: value.content, thumbnail: value.thumbnail as string, width, height } : null;
  }
  return null;
}

/** A stencil group from file text, or null when it is not one. Invalid or repeated items are dropped. */
export function parseGroup(text: string): StencilGroup | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.format !== STENCIL_FORMAT || value.version !== STENCIL_VERSION || !Array.isArray(value.items)) return null;
  const name = typeof value.name === "string" ? cleanName(value.name) : null;
  if (name === null) return null;
  const seen = new Set<string>();
  const items: StencilItem[] = [];
  for (const raw of value.items) {
    const item = parseItem(raw);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      items.push(item);
    }
  }
  return { name, items };
}

/** "My stencils" first, then the rest alphabetically. */
export function sortGroups(groups: StencilGroup[]): StencilGroup[] {
  const rank = (group: StencilGroup) => (group.name === MY_STENCILS ? 0 : 1);
  return [...groups].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** The groups with only the stencils whose names contain `query` (trimmed, case-insensitive); empty groups drop out. */
export function searchGroups(groups: StencilGroup[], query: string): StencilGroup[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return groups;
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.name.toLowerCase().includes(needle)) }))
    .filter((group) => group.items.length > 0);
}

/** Natural size, shrunk so the longest side is at most 160, never enlarged and never thinner than 1. */
export function fitPicture(width: number, height: number): { width: number; height: number } {
  if (!validStencilSize(width) || !validStencilSize(height)) return { width: MAX_PICTURE_SIDE, height: MAX_PICTURE_SIDE };
  const scale = Math.min(1, MAX_PICTURE_SIDE / Math.max(width, height));
  const round = (n: number) => Math.round(Math.max(n * scale, 1) * 100) / 100;
  return { width: round(width), height: round(height) };
}

/** A vault-relative folder path with no empty, `.`, `..` or hidden parts. */
export function isValidStencilFolder(value: string): boolean {
  if (typeof value !== "string" || value.trim() === "" || value.includes("\\") || value.startsWith("/")) return false;
  return value.split("/").every((part) => part !== "" && !part.startsWith("."));
}

/** The folder as the setting stores it (trimmed, no trailing slash), or null when it is not valid. */
export function normalizeStencilFolder(input: string): string | null {
  if (typeof input !== "string") return null;
  const folder = input.trim().replace(/\/+$/, "");
  return isValidStencilFolder(folder) ? folder : null;
}
