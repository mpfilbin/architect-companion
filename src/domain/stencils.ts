import { overBytes } from "../kernel/encoding";
import { withoutTrailingSlashes } from "./kroki-url";
import { slugify } from "../kernel/slug";

/** The stencil library: groups of pictures and saved shapes, one JSON file per group. Pure; no obsidian, no DOM. */

export const STENCIL_FORMAT = "architect-companion-stencils";
/** The file version: 1 for groups of single stencils, 2 once a group has paired versions or a view. */
const STENCIL_VERSIONS = [1, 2];
export const DEFAULT_STENCIL_FOLDER = "Stencils";
export const MY_STENCILS = "My stencils";
export const DEFAULT_SVG_GROUP = "SVG icons";
export const MAX_NAME_LENGTH = 80;
export const MAX_SVG_BYTES = 2 * 1024 * 1024;
export const MAX_SHAPES_STENCIL_BYTES = 2 * 1024 * 1024;
export const MAX_PICTURE_SIDE = 160;
export const GROUP_FILE_SUFFIX = ".stencils.json";

const THUMBNAIL = /^data:image\/(?:png|svg\+xml);base64,[A-Za-z0-9+/=]*$/;

/** Which version of a paired stencil a group shows. */
export type StencilView = "pictures" | "shapes";

/** `pair` links a picture and a shapes item that are two versions of one library item. */
export type StencilItem =
  | { id: string; name: string; kind: "picture"; svg: string; width: number; height: number; pair?: string }
  | { id: string; name: string; kind: "shapes"; content: unknown; thumbnail: string; width: number; height: number; pair?: string };

export interface StencilGroup {
  name: string;
  items: StencilItem[];
  /** The version of paired stencils the group shows; pictures when absent. */
  view?: StencilView;
}

const PAIR_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** A short id of letters, digits, `-` and `_`. */
export function isValidPairId(value: unknown): value is string {
  return typeof value === "string" && PAIR_ID.test(value);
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
  const version = group.view !== undefined || group.items.some((item) => item.pair !== undefined) ? 2 : 1;
  return `${JSON.stringify({ format: STENCIL_FORMAT, version, name: group.name, view: group.view, items: group.items }, null, 2)}\n`;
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
  const link = isValidPairId(value.pair) ? { pair: value.pair } : {};
  if (value.kind === "picture") {
    return typeof value.svg === "string" && !overBytes(value.svg, MAX_SVG_BYTES) ? { id, name, kind: "picture", svg: value.svg, width, height, ...link } : null;
  }
  if (value.kind === "shapes") {
    const ok = isValidStencilContent(value.content) && typeof value.thumbnail === "string" && THUMBNAIL.test(value.thumbnail);
    return ok ? { id, name, kind: "shapes", content: value.content, thumbnail: value.thumbnail as string, width, height, ...link } : null;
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
  if (!isRecord(value) || value.format !== STENCIL_FORMAT || !STENCIL_VERSIONS.includes(value.version as number) || !Array.isArray(value.items)) return null;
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
  const view = value.view === "pictures" || value.view === "shapes" ? value.view : undefined;
  return view === undefined ? { name, items } : { name, items, view };
}

/**
 * How many entries of the group file's `items` list `parseGroup` would drop (invalid, repeated, or of a kind this
 * version does not know). Saving the parsed group would delete them, so the store refuses while there are any.
 */
export function unreadableItemCount(text: string): number {
  try {
    const value: unknown = JSON.parse(text);
    const group = parseGroup(text);
    return group && isRecord(value) && Array.isArray(value.items) ? value.items.length - group.items.length : 0;
  } catch {
    return 0;
  }
}

/** "My stencils" first, then the rest alphabetically. */
export function sortGroups(groups: StencilGroup[]): StencilGroup[] {
  const rank = (group: StencilGroup) => (group.name === MY_STENCILS ? 0 : 1);
  return [...groups].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** The other version of `item`, when it is paired: exactly one item of the other kind, and no other of its own kind, shares its pair id. */
export function counterpartOf(items: StencilItem[], item: StencilItem): StencilItem | undefined {
  if (item.pair === undefined) return undefined;
  const linked = items.filter((candidate) => candidate.pair === item.pair);
  const sameKind = linked.filter((candidate) => candidate.kind === item.kind);
  const otherKind = linked.filter((candidate) => candidate.kind !== item.kind);
  return sameKind.length === 1 && otherKind.length === 1 ? otherKind[0] : undefined;
}

/** The pair ids that link exactly one picture and one editable item (the same rule as `counterpartOf`), found in one pass. */
function pairedIds(items: StencilItem[]): Set<string> {
  const counts = new Map<string, { picture: number; shapes: number }>();
  for (const item of items) {
    if (item.pair === undefined) continue;
    const count = counts.get(item.pair) ?? { picture: 0, shapes: 0 };
    count[item.kind] += 1;
    counts.set(item.pair, count);
  }
  const paired = new Set<string>();
  for (const [id, count] of counts) if (count.picture === 1 && count.shapes === 1) paired.add(id);
  return paired;
}

/** Whether any item of the group is paired, so the group has a picture and an editable version to switch between. */
export function hasPairs(group: StencilGroup): boolean {
  return pairedIds(group.items).size > 0;
}

/** The stencils a group shows: unpaired items, and for each pair the item of the group's view (pictures when unset). */
export function visibleItems(group: StencilGroup): StencilItem[] {
  const wanted = group.view === "shapes" ? "shapes" : "picture";
  const paired = pairedIds(group.items);
  return group.items.filter((item) => item.pair === undefined || !paired.has(item.pair) || item.kind === wanted);
}

/** A group as the panel lists it. */
export interface GroupListing {
  group: StencilGroup;
  /** The visible stencils, narrowed by the search. */
  items: StencilItem[];
  paired: boolean;
  view: StencilView;
}

/**
 * The groups with their visible stencils whose names contain `query` (trimmed, case-insensitive). Groups with no
 * match drop out only while searching.
 */
export function listGroups(groups: StencilGroup[], query: string): GroupListing[] {
  const needle = query.trim().toLowerCase();
  const listings = groups.map((group) => ({
    group,
    items: visibleItems(group).filter((item) => needle === "" || item.name.toLowerCase().includes(needle)),
    paired: hasPairs(group),
    view: group.view ?? ("pictures" as StencilView),
  }));
  return needle === "" ? listings : listings.filter((listing) => listing.items.length > 0);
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
  return value.split("/").every(isCreatableSegment);
}

/** Characters no file system the plugin runs on lets a name hold, and the device names Windows reserves. */
const SEGMENT_FORBIDDEN = /[:*?"<>|\u0000-\u001f]/;
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** A folder name the vault can create on every system: not hidden, no trailing space or dot, none of the above. */
function isCreatableSegment(part: string): boolean {
  if (part === "" || part.startsWith(".") || part.endsWith(".") || part !== part.trim()) return false;
  return !SEGMENT_FORBIDDEN.test(part) && !WINDOWS_DEVICE.test(part);
}

/** The folder as the setting stores it (trimmed, no trailing slash), or null when it is not valid. */
export function normalizeStencilFolder(input: string): string | null {
  if (typeof input !== "string") return null;
  const folder = withoutTrailingSlashes(input.trim());
  return isValidStencilFolder(folder) ? folder : null;
}
