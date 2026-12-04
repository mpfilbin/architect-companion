/**
 * Excalidraw library elements as plain descriptions of tldraw shapes, for editable stencil imports. Pure: no tldraw,
 * no DOM. The editor completes these with tldraw's defaults (see SketchIsland.buildStencilContent).
 *
 * A library file is untrusted, so only fixed values come out: finite, clamped numbers, tldraw's own enum names
 * (the 13 colors, fill, dash, size, font, alignment, arrowheads) and plain label text.
 */
import { LIBRARY_LIMITS, type LibraryLimits } from "./excalidraw-library";
import { nearestTldrawColor, type TldrawColorName } from "./tldraw-colors";

export interface ShapeSpec {
  /** Unique within the item: "s0", "s1", … */
  key: string;
  type: "geo" | "text" | "arrow" | "line" | "draw" | "group";
  /** Page units. A child's coordinates are absolute: its group sits at 0,0. */
  x: number;
  y: number;
  /** Radians. */
  rotation: number;
  opacity: 0.1 | 0.25 | 0.5 | 0.75 | 1;
  /** A group's key, or null. */
  parentKey: string | null;
  /** tldraw prop names and values only; label text as `text`, points as arrays. */
  props: Record<string, unknown>;
}

export interface BindingSpec {
  arrowKey: string;
  targetKey: string;
  terminal: "start" | "end";
}

export interface ShapesSpec {
  shapes: ShapeSpec[];
  bindings: BindingSpec[];
}

type Element = Record<string, unknown>;
type Point = { x: number; y: number };

const COORDINATE_LIMIT = 1_000_000;
const HATCHED = new Set(["hachure", "cross-hatch", "zigzag"]);
const CLOSED_TOLERANCE = 0.5;
/** tldraw's four text sizes, as font sizes. */
const TEXT_SIZES: [string, number][] = [["s", 16], ["m", 20], ["l", 28], ["xl", 36]];
/** Shapes that can carry a label from text bound inside them. */
const LABELLED = new Set(["rectangle", "ellipse", "diamond"]);

interface Context {
  limits: LibraryLimits;
  /** The item's live elements by id. */
  byId: Map<string, Element>;
  nextKey(): string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(Math.max(n, -COORDINATE_LIMIT), COORDINATE_LIMIT);
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

function opacityStep(el: Element): ShapeSpec["opacity"] {
  const t = Math.min(Math.max(num(el.opacity, 100), 0), 100) / 100;
  if (t < 0.2) return 0.1;
  if (t < 0.4) return 0.25;
  if (t < 0.6) return 0.5;
  if (t < 0.8) return 0.75;
  return 1;
}

function sizeFor(el: Element): "s" | "m" | "l" | "xl" {
  const width = num(el.strokeWidth, 1);
  if (width < 1.5) return "s";
  if (width < 2.5) return "m";
  if (width < 3.5) return "l";
  return "xl";
}

function dashFor(el: Element): "solid" | "dashed" | "dotted" | "draw" {
  if (el.strokeStyle === "dashed") return "dashed";
  if (el.strokeStyle === "dotted") return "dotted";
  return el.roughness === 0 ? "solid" : "draw";
}

function fontFor(el: Element | undefined): "draw" | "sans" | "mono" {
  if (!el) return "draw";
  if (el.fontFamily === 3) return "mono";
  return el.fontFamily === 1 || el.fontFamily === 5 ? "draw" : "sans";
}

function textSize(fontSize: unknown): { size: string; scale: number } {
  const value = Math.min(Math.max(num(fontSize, 20), 1), 1000);
  const [size, base] = TEXT_SIZES.reduce((best, candidate) => (Math.abs(candidate[1] - value) < Math.abs(best[1] - value) ? candidate : best));
  return { size, scale: round2(value / base) };
}

function strokeColor(el: Element): TldrawColorName {
  const name = nearestTldrawColor(el.strokeColor);
  return name === "none" ? "black" : name;
}

/** The shape's color and fill: the outline color, unless a non-white background supplies it. */
function colorAndFill(el: Element): { color: TldrawColorName; fill: "none" | "solid" | "pattern" } {
  const background = nearestTldrawColor(el.backgroundColor);
  if (background === "none") return { color: strokeColor(el), fill: "none" };
  const fill = typeof el.fillStyle === "string" && HATCHED.has(el.fillStyle) ? "pattern" : "solid";
  return { color: background === "white" ? strokeColor(el) : background, fill };
}

function hasRoundness(el: Element): boolean {
  return Boolean(el.roundness) || el.strokeSharpness === "round";
}

function textAlign(el: Element): "start" | "middle" | "end" {
  return el.textAlign === "center" ? "middle" : el.textAlign === "right" ? "end" : "start";
}

/** The text bound inside `container`, if any. */
function labelOf(container: Element, context: Context): Element | undefined {
  if (typeof container.id !== "string") return undefined;
  for (const candidate of context.byId.values()) {
    if (candidate.type === "text" && candidate.containerId === container.id && typeof candidate.text === "string" && candidate.text !== "") return candidate;
  }
  return undefined;
}

/** Text bound inside a shape that carries it as its label is not a shape of its own. */
function isBoundLabel(el: Element, context: Context): boolean {
  if (el.type !== "text" || typeof el.containerId !== "string") return false;
  const container = context.byId.get(el.containerId);
  return container !== undefined && LABELLED.has(container.type as string);
}

function base(el: Element, context: Context, type: ShapeSpec["type"], props: Record<string, unknown>): ShapeSpec {
  return { key: context.nextKey(), type, x: num(el.x), y: num(el.y), rotation: num(el.angle), opacity: opacityStep(el), parentKey: null, props };
}

function relativePoints(el: Element, context: Context): Point[] | null {
  if (!Array.isArray(el.points) || el.points.length < 2 || el.points.length > context.limits.pointsPerShape) return null;
  const points: Point[] = [];
  for (const point of el.points) {
    if (!Array.isArray(point)) return null;
    points.push({ x: num(point[0]), y: num(point[1]) });
  }
  return points;
}

function mapGeo(el: Element, context: Context): ShapeSpec {
  const label = labelOf(el, context);
  const { color, fill } = colorAndFill(el);
  const props: Record<string, unknown> = {
    geo: el.type,
    w: Math.abs(num(el.width)),
    h: Math.abs(num(el.height)),
    color,
    fill,
    dash: dashFor(el),
    size: sizeFor(el),
    font: fontFor(label),
    text: label ? (label.text as string) : "",
  };
  if (label) props.labelColor = strokeColor(label);
  return base(el, context, "geo", props);
}

function mapText(el: Element, context: Context): ShapeSpec | null {
  if (typeof el.text !== "string" || el.text === "") return null;
  const { size, scale } = textSize(el.fontSize);
  return base(el, context, "text", { text: el.text, color: strokeColor(el), size, scale, font: fontFor(el), textAlign: textAlign(el) });
}

function mapDraw(el: Element, context: Context): ShapeSpec | null {
  const points = relativePoints(el, context);
  if (!points) return null;
  return base(el, context, "draw", { points, isClosed: false, color: strokeColor(el), fill: "none", dash: dashFor(el), size: sizeFor(el) });
}

function mapLine(el: Element, context: Context): ShapeSpec | null {
  const points = relativePoints(el, context);
  if (!points) return null;
  const [first, last] = [points[0], points[points.length - 1]];
  const closed = points.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < CLOSED_TOLERANCE;
  const { color, fill } = colorAndFill(el);
  // tldraw lines cannot be filled, so a filled closed line becomes a filled freehand shape.
  if (closed && fill !== "none") return base(el, context, "draw", { points, isClosed: true, color, fill, dash: dashFor(el), size: sizeFor(el) });
  return base(el, context, "line", { points, color: strokeColor(el), dash: dashFor(el), size: sizeFor(el), spline: hasRoundness(el) ? "cubic" : "line" });
}

const MAPPERS: Record<string, (el: Element, context: Context) => ShapeSpec | null> = {
  rectangle: mapGeo,
  ellipse: mapGeo,
  diamond: mapGeo,
  text: mapText,
  freedraw: mapDraw,
  draw: mapDraw, // the type's name in version 1 files
  line: mapLine,
};

/** One library item's elements as shape descriptions, or null when none can be mapped. */
export function elementsToShapes(elements: unknown[], limits: LibraryLimits = LIBRARY_LIMITS): ShapesSpec | null {
  const live = elements.filter((el): el is Element => isRecord(el) && el.isDeleted !== true && typeof el.type === "string");
  let count = 0;
  const context: Context = {
    limits,
    byId: new Map(live.flatMap((el) => (typeof el.id === "string" ? [[el.id, el] as [string, Element]] : []))),
    nextKey: () => `s${count++}`,
  };
  const shapes: ShapeSpec[] = [];
  for (const el of live) {
    if (isBoundLabel(el, context)) continue;
    const map = Object.prototype.hasOwnProperty.call(MAPPERS, el.type as string) ? MAPPERS[el.type as string] : undefined;
    const shape = map?.(el, context);
    if (shape) shapes.push(shape);
  }
  return shapes.length > 0 ? { shapes, bindings: [] } : null;
}
