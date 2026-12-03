/**
 * Excalidraw library files (.excalidrawlib) to SVG pictures, for stencils. Pure: no DOM, no obsidian.
 * A library file is untrusted input, so the SVG is built only from validated values: finite, clamped numbers,
 * strictly matched hex colors, and escaped text. No other string from the file reaches the output.
 */

export interface LibraryPicture {
  name: string;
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
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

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

/** A hex color, "none" for transparent, and black for anything else. */
function color(value: unknown): string {
  if (value === "transparent") return "none";
  return typeof value === "string" && HEX_COLOR.test(value) ? value : "#000000";
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function strokeWidth(el: Element): number {
  return Math.min(Math.max(num(el.strokeWidth, 1), 0), 50);
}

function boxBounds(x: number, y: number, width: number, height: number): Bounds {
  return { minX: Math.min(x, x + width), minY: Math.min(y, y + height), maxX: Math.max(x, x + width), maxY: Math.max(y, y + height) };
}

function paint(el: Element): string {
  return `fill="${color(el.backgroundColor)}" stroke="${color(el.strokeColor)}" stroke-width="${fmt(strokeWidth(el))}"`;
}

function drawRectangle(el: Element): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  const radius = el.roundness ? Math.min(Math.min(w, h) * ROUND_CORNER_RATIO, ROUND_CORNER_CAP) : 0;
  const corners = radius > 0 ? ` rx="${fmt(radius)}" ry="${fmt(radius)}"` : "";
  return { svg: `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${corners} ${paint(el)}/>`, bounds: boxBounds(x, y, w, h) };
}

function drawEllipse(el: Element): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  return {
    svg: `<ellipse cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" ${paint(el)}/>`,
    bounds: boxBounds(x, y, w, h),
  };
}

function drawDiamond(el: Element): Drawn {
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  const points = [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]].map(([px, py]) => `${fmt(px)},${fmt(py)}`).join(" ");
  return { svg: `<polygon points="${points}" ${paint(el)}/>`, bounds: boxBounds(x, y, w, h) };
}

function fontFamily(el: Element): string {
  return el.fontFamily === 3 ? "monospace" : "sans-serif";
}

function drawText(el: Element): Drawn | null {
  if (typeof el.text !== "string" || el.text === "") return null;
  const [x, y, w, h] = [num(el.x), num(el.y), Math.abs(num(el.width)), Math.abs(num(el.height))];
  const size = Math.min(Math.max(num(el.fontSize, 20), 1), 1000);
  const align = el.textAlign === "center" ? "middle" : el.textAlign === "right" ? "end" : "start";
  const anchorX = align === "middle" ? x + w / 2 : align === "end" ? x + w : x;
  const lines = el.text.split("\n").map((line, i) => `<tspan x="${fmt(anchorX)}" dy="${i === 0 ? 0 : fmt(size * TEXT_LINE_HEIGHT)}">${escapeText(line)}</tspan>`);
  const svg = `<text x="${fmt(anchorX)}" y="${fmt(y + size)}" font-size="${fmt(size)}" font-family="${fontFamily(el)}" text-anchor="${align}" fill="${color(el.strokeColor)}">${lines.join("")}</text>`;
  return { svg, bounds: boxBounds(x, y, w, h) };
}

const DRAWERS: Record<string, (el: Element, context: Context) => Drawn | null> = {
  rectangle: drawRectangle,
  ellipse: drawEllipse,
  diamond: drawDiamond,
  text: drawText,
};

function union(all: Bounds[]): Bounds {
  return all.reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
}

/** One library item as an SVG picture, or null when nothing in it can be drawn. */
function drawItem(name: string, elements: unknown[], context: Context): LibraryPicture | null {
  const drawn: Drawn[] = [];
  let widest = 0;
  for (const raw of elements) {
    if (!isRecord(raw) || raw.isDeleted === true || typeof raw.type !== "string") continue;
    const draw = Object.prototype.hasOwnProperty.call(DRAWERS, raw.type) ? DRAWERS[raw.type] : undefined;
    const result = draw?.(raw, context);
    if (!result) continue;
    drawn.push(result);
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

/** Throws an Error with a message fit to show the user. */
export function convertExcalidrawLibrary(text: string, limits: LibraryLimits = LIBRARY_LIMITS): { pictures: LibraryPicture[]; skipped: number } {
  if (text.length > limits.fileBytes) throw new Error("This library file is too large");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Not an Excalidraw library");
  }
  const items = isRecord(parsed) ? (Array.isArray(parsed.libraryItems) ? parsed.libraryItems : Array.isArray(parsed.library) ? parsed.library : null) : null;
  if (!items) throw new Error("Not an Excalidraw library");

  const context: Context = { limits };
  const pictures: LibraryPicture[] = [];
  let skipped = 0;
  items.forEach((item, index) => {
    const elements = itemElements(item);
    const picture =
      elements && index < limits.items && elements.length <= limits.shapesPerItem ? drawItem(itemName(item, index), elements, context) : null;
    if (picture && picture.svg.length <= limits.pictureBytes) pictures.push(picture);
    else skipped += 1;
  });
  if (pictures.length === 0) throw new Error("This library has nothing that can be drawn");
  return { pictures, skipped };
}
