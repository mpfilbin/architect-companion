import { overBytes } from "../kernel/encoding";
import { TLDRAW_COLOR_HEX, TLDRAW_PAGE_HEX, nearestTldrawColor, tldrawStyle } from "./tldraw-colors";

/**
 * Excalidraw library files (.excalidrawlib) to SVG pictures, for stencils. Pure: no DOM, no obsidian.
 * A library file is untrusted input, so the SVG is built only from validated values: finite, clamped numbers,
 * strictly matched hex colors, and escaped text. No other string from the file reaches the output.
 */

export interface LibraryPicture {
  name: string;
  /** The item's 0-based position in the library file. */
  index: number;
  svg: string;
  width: number;
  height: number;
}

export interface LibraryLimits {
  fileBytes: number;
  items: number;
  shapesPerItem: number;
  pointsPerShape: number;
  pictureBytes: number;
}

export const LIBRARY_LIMITS: LibraryLimits = {
  fileBytes: 25 * 1024 * 1024,
  items: 2000,
  shapesPerItem: 2000,
  pointsPerShape: 10000,
  pictureBytes: 2 * 1024 * 1024,
};

const NAME_LIMIT = 80;
const COORDINATE_LIMIT = 1_000_000;
const ROUND_CORNER_RATIO = 0.25;
const ROUND_CORNER_CAP = 32;
const TEXT_LINE_HEIGHT = 1.25;
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

type Element = Record<string, unknown>;
interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
interface Drawn {
  svg: string;
  bounds: Bounds;
}
interface Context {
  limits: LibraryLimits;
  /** Draw every color as the nearest of tldraw's 13, so a thumbnail matches editable shapes once placed. */
  snap: boolean;
  /** The item's live elements by id, so text can find the shape it is bound inside. */
  byId: Map<string, Element>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(Math.max(n, -COORDINATE_LIMIT), COORDINATE_LIMIT);
}

function fmt(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** A hex color, "none" for transparent, and black for anything else; the nearest tldraw color when snapping. */
function color(value: unknown, context: Context): string {
  if (context.snap) {
    const name = nearestTldrawColor(value);
    return name === "none" ? "none" : TLDRAW_COLOR_HEX[name];
  }
  if (value === "transparent") return "none";
  return typeof value === "string" && HEX_COLOR.test(value) ? value : "#000000";
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Rounded corners or joins: `roundness` in current files, `strokeSharpness: "round"` in version 1 files. */
function hasRoundness(el: Element): boolean {
  return Boolean(el.roundness) || el.strokeSharpness === "round";
}

function strokeWidth(el: Element): number {
  return Math.min(Math.max(num(el.strokeWidth, 1), 0), 50);
}

function boxBounds(x: number, y: number, width: number, height: number): Bounds {
  return { minX: Math.min(x, x + width), minY: Math.min(y, y + height), maxX: Math.max(x, x + width), maxY: Math.max(y, y + height) };
}

const HATCHED = new Set(["hachure", "cross-hatch", "zigzag"]);
const HATCH_FILL_OPACITY = 0.35;

function dashes(el: Element): string {
  const width = Math.max(strokeWidth(el), 1);
  if (el.strokeStyle === "dashed") return ` stroke-dasharray="${fmt(4 * width)} ${fmt(4 * width)}"`;
  if (el.strokeStyle === "dotted") return ` stroke-dasharray="${fmt(width)} ${fmt(3 * width)}" stroke-linecap="round"`;
  return "";
}

/**
 * Fill and stroke attributes. Hatched fills become the same color, lighter. `fill` is "none" for an open line;
 * left out, the fill comes from the background. When snapping, a shape with a fill is painted as tldraw will
 * paint it (see tldrawStyle), so the thumbnail matches what is placed.
 */
function paint(el: Element, context: Context, fill?: string): string {
  let stroke: string;
  let fillColor: string;
  let patterned: boolean;
  if (context.snap && fill !== "none") {
    const style = tldrawStyle(el.strokeColor, el.backgroundColor, el.fillStyle);
    stroke = TLDRAW_COLOR_HEX[style.color];
    fillColor = style.fill === "none" ? "none" : style.fill === "semi" ? TLDRAW_PAGE_HEX : TLDRAW_COLOR_HEX[style.color];
    patterned = style.fill === "pattern";
  } else {
    stroke = color(el.strokeColor, context);
    fillColor = fill ?? color(el.backgroundColor, context);
    patterned = typeof el.fillStyle === "string" && HATCHED.has(el.fillStyle);
  }
  const hatch = patterned && fillColor !== "none" ? ` fill-opacity="${HATCH_FILL_OPACITY}"` : "";
  return `fill="${fillColor}"${hatch} stroke="${stroke}" stroke-width="${fmt(strokeWidth(el))}"${dashes(el)}`;
}

function drawRectangle(el: Element, context: Context): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  const radius = hasRoundness(el) ? Math.min(Math.min(w, h) * ROUND_CORNER_RATIO, ROUND_CORNER_CAP) : 0;
  const corners = radius > 0 ? ` rx="${fmt(radius)}" ry="${fmt(radius)}"` : "";
  return { svg: `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${corners} ${paint(el, context)}/>`, bounds: boxBounds(x, y, w, h) };
}

function drawEllipse(el: Element, context: Context): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  return {
    svg: `<ellipse cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" ${paint(el, context)}/>`,
    bounds: boxBounds(x, y, w, h),
  };
}

function drawDiamond(el: Element, context: Context): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  const points = [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]].map(([px, py]) => `${fmt(px)},${fmt(py)}`).join(" ");
  return { svg: `<polygon points="${points}" ${paint(el, context)}/>`, bounds: boxBounds(x, y, w, h) };
}

function fontFamily(el: Element): string {
  return el.fontFamily === 3 ? "monospace" : "sans-serif";
}

function drawText(el: Element, context: Context): Drawn | null {
  if (typeof el.text !== "string" || el.text === "") return null;
  const container = typeof el.containerId === "string" ? context.byId.get(el.containerId) : undefined;
  const size = Math.min(Math.max(num(el.fontSize, 20), 1), 1000);
  const rows = el.text.split("\n");
  let [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  let align = el.textAlign === "center" ? "middle" : el.textAlign === "right" ? "end" : "start";
  if (container) {
    const [cx, cy, cw, ch] = [num(container.x), num(container.y), Math.abs(num(container.width)), Math.abs(num(container.height))];
    const block = rows.length * size * TEXT_LINE_HEIGHT;
    [x, y, w, h] = [cx, cy + (ch - block) / 2, cw, block];
    align = "middle";
  }
  const anchorX = align === "middle" ? x + w / 2 : align === "end" ? x + w : x;
  const lines = rows.map((line, i) => `<tspan x="${fmt(anchorX)}" dy="${i === 0 ? 0 : fmt(size * TEXT_LINE_HEIGHT)}">${escapeText(line)}</tspan>`);
  const svg = `<text x="${fmt(anchorX)}" y="${fmt(y + size)}" font-size="${fmt(size)}" font-family="${fontFamily(el)}" text-anchor="${align}" fill="${color(el.strokeColor, context)}">${lines.join("")}</text>`;
  return { svg, bounds: boxBounds(x, y, w, h) };
}

/** The element's points as absolute coordinates, or null when there are too few or too many. */
function absolutePoints(el: Element, context: Context): [number, number][] | null {
  if (!Array.isArray(el.points) || el.points.length < 2 || el.points.length > context.limits.pointsPerShape) return null;
  const [x, y] = [num(el.x), num(el.y)];
  const points: [number, number][] = [];
  for (const point of el.points) {
    if (!Array.isArray(point)) return null;
    points.push([x + num(point[0]), y + num(point[1])]);
  }
  return points;
}

function pointsBounds(points: [number, number][]): Bounds {
  return {
    minX: Math.min(...points.map((p) => p[0])),
    minY: Math.min(...points.map((p) => p[1])),
    maxX: Math.max(...points.map((p) => p[0])),
    maxY: Math.max(...points.map((p) => p[1])),
  };
}

function pathData(points: [number, number][], closed: boolean): string {
  return `M${points.map(([px, py]) => `${fmt(px)} ${fmt(py)}`).join(" L")}${closed ? " Z" : ""}`;
}

function drawLine(el: Element, context: Context): Drawn | null {
  const points = absolutePoints(el, context);
  if (!points) return null;
  const [first, last] = [points[0], points[points.length - 1]];
  const closed = points.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.5;
  const fill = closed ? undefined : "none";
  const joins = hasRoundness(el) ? ' stroke-linejoin="round" stroke-linecap="round"' : "";
  return { svg: `<path d="${pathData(points, closed)}" ${paint(el, context, fill)}${joins}/>`, bounds: pointsBounds(points) };
}

function drawFreehand(el: Element, context: Context): Drawn | null {
  const points = absolutePoints(el, context);
  if (!points) return null;
  return { svg: `<path d="${pathData(points, false)}" ${paint(el, context, "none")} stroke-linejoin="round" stroke-linecap="round"/>`, bounds: pointsBounds(points) };
}

/** An arrowhead at `tip`, pointing away from `from`. Anything but the four known kinds draws nothing. */
function arrowhead(kind: unknown, tip: [number, number], from: [number, number], el: Element, context: Context): Drawn | null {
  const [dx, dy] = [tip[0] - from[0], tip[1] - from[1]];
  const length = Math.hypot(dx, dy);
  if (typeof kind !== "string" || length === 0) return null;
  const size = 10 + 2 * strokeWidth(el);
  const [ux, uy] = [dx / length, dy / length];
  const [nx, ny] = [-uy, ux];
  const [bx, by] = [tip[0] - ux * size, tip[1] - uy * size];
  const wing = size * 0.45;
  const stroke = `stroke="${color(el.strokeColor, context)}" stroke-width="${fmt(strokeWidth(el))}" stroke-linejoin="round" stroke-linecap="round"`;
  const corners: [number, number][] = [[bx + nx * wing, by + ny * wing], tip, [bx - nx * wing, by - ny * wing]];
  if (kind === "arrow") return { svg: `<path d="${pathData(corners, false)}" fill="none" ${stroke}/>`, bounds: pointsBounds(corners) };
  if (kind === "triangle") return { svg: `<path d="${pathData(corners, true)}" fill="${color(el.strokeColor, context)}" ${stroke}/>`, bounds: pointsBounds(corners) };
  if (kind === "bar") {
    const bar: [number, number][] = [[tip[0] + nx * wing, tip[1] + ny * wing], [tip[0] - nx * wing, tip[1] - ny * wing]];
    return { svg: `<path d="${pathData(bar, false)}" fill="none" ${stroke}/>`, bounds: pointsBounds(bar) };
  }
  if (kind === "dot") {
    const r = size * 0.3;
    return { svg: `<circle cx="${fmt(tip[0])}" cy="${fmt(tip[1])}" r="${fmt(r)}" fill="${color(el.strokeColor, context)}" ${stroke}/>`, bounds: boxBounds(tip[0] - r, tip[1] - r, 2 * r, 2 * r) };
  }
  return null;
}

function drawArrow(el: Element, context: Context): Drawn | null {
  const points = absolutePoints(el, context);
  if (!points) return null;
  const body: Drawn = { svg: `<path d="${pathData(points, false)}" ${paint(el, context, "none")} stroke-linejoin="round"/>`, bounds: pointsBounds(points) };
  const n = points.length;
  const heads = [arrowhead(el.endArrowhead, points[n - 1], points[n - 2], el, context), arrowhead(el.startArrowhead, points[0], points[1], el, context)].filter((h): h is Drawn => h !== null);
  return { svg: [body, ...heads].map((d) => d.svg).join(""), bounds: union([body, ...heads].map((d) => d.bounds)) };
}

const DRAWERS: Record<string, (el: Element, context: Context) => Drawn | null> = {
  rectangle: drawRectangle,
  ellipse: drawEllipse,
  diamond: drawDiamond,
  text: drawText,
  line: drawLine,
  arrow: drawArrow,
  freedraw: drawFreehand,
  draw: drawFreehand, // the type's name in version 1 files
};

function rotateBounds(box: Bounds, radians: number, cx: number, cy: number): Bounds {
  const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
  const corners = [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]].map(([px, py]) => [
    cx + (px - cx) * cos - (py - cy) * sin,
    cy + (px - cx) * sin + (py - cy) * cos,
  ]);
  return { minX: Math.min(...corners.map((c) => c[0])), minY: Math.min(...corners.map((c) => c[1])), maxX: Math.max(...corners.map((c) => c[0])), maxY: Math.max(...corners.map((c) => c[1])) };
}

/** Rotation (about the shape's center, in degrees to two decimals) and opacity, around what was drawn. */
function finish(el: Element, drawn: Drawn): Drawn {
  const opacity = Math.min(Math.max(num(el.opacity, 100), 0), 100);
  const radians = num(el.angle);
  const degrees = Math.round(((radians * 180) / Math.PI) * 100) / 100;
  const rotated = degrees % 360 !== 0;
  if (opacity >= 100 && !rotated) return drawn;
  const [cx, cy] = [(drawn.bounds.minX + drawn.bounds.maxX) / 2, (drawn.bounds.minY + drawn.bounds.maxY) / 2];
  const attributes = `${opacity < 100 ? ` opacity="${fmt(opacity / 100)}"` : ""}${rotated ? ` transform="rotate(${fmt(degrees)} ${fmt(cx)} ${fmt(cy)})"` : ""}`;
  return { svg: `<g${attributes}>${drawn.svg}</g>`, bounds: rotated ? rotateBounds(drawn.bounds, radians, cx, cy) : drawn.bounds };
}

function union(all: Bounds[]): Bounds {
  return all.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
}

/** One library item as an SVG picture, or null when nothing in it can be drawn. */
function drawItem(name: string, elements: unknown[], limits: LibraryLimits, snap: boolean): Omit<LibraryPicture, "index"> | null {
  const live = elements.filter((el): el is Element => isRecord(el) && el.isDeleted !== true && typeof el.type === "string");
  const context: Context = { limits, snap, byId: new Map(live.flatMap((el) => (typeof el.id === "string" ? [[el.id, el] as [string, Element]] : []))) };
  const drawn: Drawn[] = [];
  let widest = 0;
  for (const raw of live) {
    const draw = Object.prototype.hasOwnProperty.call(DRAWERS, raw.type as string) ? DRAWERS[raw.type as string] : undefined;
    const result = draw?.(raw, context);
    if (!result) continue;
    drawn.push(finish(raw, result));
    widest = Math.max(widest, strokeWidth(raw));
  }
  if (drawn.length === 0) return null;
  const pad = widest / 2 + 1;
  const box = union(drawn.map((d) => d.bounds));
  const [minX, minY] = [box.minX - pad, box.minY - pad];
  const [width, height] = [Math.max(box.maxX - box.minX + 2 * pad, 1), Math.max(box.maxY - box.minY + 2 * pad, 1)];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="${fmt(minX)} ${fmt(minY)} ${fmt(width)} ${fmt(height)}">` +
    `${drawn.map((d) => d.svg).join("")}</svg>`;
  return { name, svg, width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 };
}

function itemElements(item: unknown): unknown[] | null {
  if (Array.isArray(item)) return item;
  return isRecord(item) && Array.isArray(item.elements) ? item.elements : null;
}

function itemName(item: unknown, index: number): string {
  const name = isRecord(item) && typeof item.name === "string" ? item.name.trim() : "";
  return name ? name.slice(0, NAME_LIMIT) : `Item ${index + 1}`;
}

/** A library with nothing in it that can be drawn. Callers that can carry on without one side look for this type, not its wording. */
export class NothingDrawableError extends Error {
  constructor() {
    super("This library has nothing that can be drawn");
    this.name = "NothingDrawableError";
  }
}

/** A library file's usable items, read once. */
export interface ReadLibrary {
  items: LibraryItem[];
  skipped: number;
}

/** Library text, or the same library already read (so one library is parsed once however it is used). */
export type LibrarySource = string | ReadLibrary;

export interface LibraryItem {
  name: string;
  /** The item's 0-based position in the library file. */
  index: number;
  elements: unknown[];
}

/**
 * The library's usable items: parses the file, names items ("Item N" by position), and applies the file, item and
 * shape limits. Throws an Error fit to show the user when the text is not a library or the file is too large.
 */
export function readLibraryItems(source: LibrarySource, limits: LibraryLimits = LIBRARY_LIMITS): ReadLibrary {
  if (typeof source !== "string") return source;
  const text = source;
  if (overBytes(text, limits.fileBytes)) throw new Error("This library file is too large");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Not an Excalidraw library");
  }
  const raw = isRecord(parsed) ? (Array.isArray(parsed.libraryItems) ? parsed.libraryItems : Array.isArray(parsed.library) ? parsed.library : null) : null;
  if (!raw) throw new Error("Not an Excalidraw library");

  const items: LibraryItem[] = [];
  let skipped = 0;
  raw.forEach((item, index) => {
    const elements = itemElements(item);
    if (elements && index < limits.items && elements.length <= limits.shapesPerItem) items.push({ name: itemName(item, index), elements, index });
    else skipped += 1;
  });
  return { items, skipped };
}

/** One item as a picture, or null when nothing in it can be drawn or the picture would be over the picture limit. */
export function drawLibraryItem(item: LibraryItem, limits: LibraryLimits = LIBRARY_LIMITS, options: { snapColors?: boolean } = {}): LibraryPicture | null {
  const picture = drawItem(item.name, item.elements, limits, options.snapColors === true);
  return picture && !overBytes(picture.svg, limits.pictureBytes) ? { ...picture, index: item.index } : null;
}

/** Throws an Error with a message fit to show the user. */
export function convertExcalidrawLibrary(
  source: LibrarySource,
  limits: LibraryLimits = LIBRARY_LIMITS,
  options: { snapColors?: boolean } = {},
): { pictures: LibraryPicture[]; skipped: number } {
  const read = readLibraryItems(source, limits);
  const pictures: LibraryPicture[] = [];
  let skipped = read.skipped;
  for (const item of read.items) {
    const picture = drawLibraryItem(item, limits, options);
    if (picture) pictures.push(picture);
    else skipped += 1;
  }
  if (pictures.length === 0) throw new NothingDrawableError();
  return { pictures, skipped };
}
