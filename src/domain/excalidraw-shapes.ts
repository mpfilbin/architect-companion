/**
 * Excalidraw library elements as plain descriptions of tldraw shapes, for editable stencil imports. Pure: no tldraw,
 * no DOM. The editor completes these with tldraw's defaults (see SketchIsland.buildStencilContent).
 *
 * A library file is untrusted, so only fixed values come out: finite, clamped numbers, tldraw's own enum names
 * (the 13 colors, fill, dash, size, font, alignment, arrowheads) and plain label text.
 */
import { base64Utf8 } from "../kernel/encoding";
import { LIBRARY_LIMITS, NothingDrawableError, drawLibraryItem, readLibraryItems, type LibraryLimits, type LibrarySource } from "./excalidraw-library";
import { nearestTldrawColor, tldrawStyle, type TldrawColorName } from "./tldraw-colors";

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
const CLOSED_TOLERANCE = 0.5;
/** tldraw's four text sizes, as font sizes. */
const TEXT_SIZES: [string, number][] = [["s", 16], ["m", 20], ["l", 28], ["xl", 36]];
/** Shapes that can carry a label from text bound inside them. */
const LABELLED = new Set(["rectangle", "ellipse", "diamond", "arrow"]);
const ARROWHEADS: Record<string, string> = { arrow: "arrow", triangle: "triangle", bar: "pipe", dot: "dot" };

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

/** The shape's color and fill, as tldraw will paint them (see tldrawStyle). */
function colorAndFill(el: Element): { color: TldrawColorName; fill: "none" | "semi" | "fill" | "pattern" } {
  return tldrawStyle(el.strokeColor, el.backgroundColor, el.fillStyle);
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

/**
 * Excalidraw turns a shape about its center; tldraw turns it about its own x, y. So a rotated shape's origin moves
 * to where Excalidraw's turn puts it: the origin rotated about the center (the middle of its box, or of its points).
 */
function base(el: Element, context: Context, type: ShapeSpec["type"], props: Record<string, unknown>, center?: Point): ShapeSpec {
  const [x, y, angle] = [num(el.x), num(el.y), num(el.angle)];
  const c = center ?? { x: x + Math.abs(num(el.width)) / 2, y: y + Math.abs(num(el.height)) / 2 };
  const [dx, dy] = [x - c.x, y - c.y];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const origin = angle === 0 ? { x, y } : { x: num(c.x + dx * cos - dy * sin), y: num(c.y + dx * sin + dy * cos) };
  return { key: context.nextKey(), type, x: origin.x, y: origin.y, rotation: angle, opacity: opacityStep(el), parentKey: null, props };
}

/** The middle of an element's points, as a page position. */
function pointsCenter(el: Element, points: Point[]): Point {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: num(el.x) + (Math.min(...xs) + Math.max(...xs)) / 2, y: num(el.y) + (Math.min(...ys) + Math.max(...ys)) / 2 };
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
    w: Math.max(Math.abs(num(el.width)), 1),
    h: Math.max(Math.abs(num(el.height)), 1),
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
  return base(el, context, "draw", { points, isClosed: false, color: strokeColor(el), fill: "none", dash: dashFor(el), size: sizeFor(el) }, pointsCenter(el, points));
}

function mapLine(el: Element, context: Context): ShapeSpec | null {
  const points = relativePoints(el, context);
  if (!points) return null;
  const [first, last] = [points[0], points[points.length - 1]];
  const closed = points.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < CLOSED_TOLERANCE;
  const { color, fill } = colorAndFill(el);
  // tldraw lines cannot be filled, so a filled closed line becomes a filled freehand shape.
  if (closed && fill !== "none") return base(el, context, "draw", { points, isClosed: true, color, fill, dash: dashFor(el), size: sizeFor(el) }, pointsCenter(el, points));
  return base(el, context, "line", { points, color: strokeColor(el), dash: dashFor(el), size: sizeFor(el), spline: hasRoundness(el) ? "cubic" : "line" }, pointsCenter(el, points));
}

/** The arrow's bend, as tldraw's own Excalidraw importer works it out: the middle point's signed distance from the chord's midpoint. */
function bendOf(points: Point[]): number {
  if (points.length <= 2) return 0;
  const [start, end, handle] = [points[0], points[points.length - 1], points[1]];
  const [dx, dy] = [end.x - start.x, end.y - start.y];
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const med = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  // The perpendicular through the midpoint has direction (dy, -dx); the nearest point to the handle is its projection.
  const [ux, uy] = [dy / length, -dx / length];
  const along = (handle.x - med.x) * ux + (handle.y - med.y) * uy;
  const nearest = { x: med.x + ux * along, y: med.y + uy * along };
  const bend = Math.hypot(nearest.x - med.x, nearest.y - med.y);
  const clockwise = (med.x - nearest.x) * (end.y - nearest.y) - (end.x - nearest.x) * (med.y - nearest.y) < 0;
  return clockwise ? -bend : bend;
}

function mapArrow(el: Element, context: Context): ShapeSpec | null {
  const points = relativePoints(el, context);
  if (!points) return null;
  const label = labelOf(el, context);
  const head = (kind: unknown): string => (typeof kind === "string" && Object.prototype.hasOwnProperty.call(ARROWHEADS, kind) ? ARROWHEADS[kind] : "none");
  const props: Record<string, unknown> = {
    kind: el.elbowed === true ? "elbow" : "arc",
    start: points[0],
    end: points[points.length - 1],
    bend: bendOf(points),
    color: strokeColor(el),
    dash: dashFor(el),
    size: sizeFor(el),
    arrowheadStart: head(el.startArrowhead),
    arrowheadEnd: head(el.endArrowhead),
    font: fontFor(label),
    text: label ? (label.text as string) : "",
  };
  if (label) props.labelColor = strokeColor(label);
  return base(el, context, "arrow", props, pointsCenter(el, points));
}

const MAPPERS: Record<string, (el: Element, context: Context) => ShapeSpec | null> = {
  rectangle: mapGeo,
  ellipse: mapGeo,
  diamond: mapGeo,
  text: mapText,
  freedraw: mapDraw,
  draw: mapDraw, // the type's name in version 1 files
  line: mapLine,
  arrow: mapArrow,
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
  const emitted: { el: Element; shape: ShapeSpec }[] = [];
  const keyById = new Map<string, string>();
  for (const el of live) {
    if (isBoundLabel(el, context)) continue;
    const map = Object.prototype.hasOwnProperty.call(MAPPERS, el.type as string) ? MAPPERS[el.type as string] : undefined;
    const shape = map?.(el, context);
    if (!shape) continue;
    shapes.push(shape);
    emitted.push({ el, shape });
    if (typeof el.id === "string") keyById.set(el.id, shape.key);
  }
  if (shapes.length === 0) return null;
  return { shapes: withGroups(emitted, shapes, context), bindings: bindingsOf(emitted, keyById) };
}

/** An arrow's end is attached only to another shape that was emitted (not deleted, skipped, or a bound label). */
function bindingsOf(emitted: { el: Element; shape: ShapeSpec }[], keyById: Map<string, string>): BindingSpec[] {
  const bindings: BindingSpec[] = [];
  for (const { el, shape } of emitted) {
    if (shape.type !== "arrow") continue;
    for (const [terminal, binding] of [["start", el.startBinding], ["end", el.endBinding]] as const) {
      const targetId = isRecord(binding) ? binding.elementId : undefined;
      const targetKey = typeof targetId === "string" ? keyById.get(targetId) : undefined;
      if (targetKey !== undefined && targetKey !== shape.key) bindings.push({ arrowKey: shape.key, targetKey, terminal });
    }
  }
  return bindings;
}

/**
 * Excalidraw groups (each element's first group id) become tldraw groups. A group needs two or more shapes, and a
 * group that holds the whole item is dropped: the placed stencil is selected together anyway.
 */
function withGroups(emitted: { el: Element; shape: ShapeSpec }[], shapes: ShapeSpec[], context: Context): ShapeSpec[] {
  const members = new Map<string, ShapeSpec[]>();
  for (const { el, shape } of emitted) {
    const id = Array.isArray(el.groupIds) && typeof el.groupIds[0] === "string" ? el.groupIds[0] : null;
    if (id !== null) members.set(id, [...(members.get(id) ?? []), shape]);
  }
  const result: ShapeSpec[] = [];
  const groupKeys = new Map<string, string>();
  for (const [id, group] of members) {
    if (group.length < 2 || group.length === shapes.length) continue;
    groupKeys.set(id, context.nextKey());
  }
  for (const { el, shape } of emitted) {
    const id = Array.isArray(el.groupIds) && typeof el.groupIds[0] === "string" ? el.groupIds[0] : null;
    const groupKey = id !== null ? groupKeys.get(id) : undefined;
    if (groupKey !== undefined) {
      if (!result.some((s) => s.key === groupKey)) result.push({ key: groupKey, type: "group", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null, props: {} });
      shape.parentKey = groupKey;
    }
    result.push(shape);
  }
  return result;
}

export interface EditableItem {
  name: string;
  /** The item's 0-based position in the library file. */
  index: number;
  spec: ShapesSpec;
  /** The item drawn as a picture in tldraw's colors, so it matches what is placed (an SVG data URL). */
  thumbnail: string;
  width: number;
  height: number;
}

/** Throws like convertExcalidrawLibrary: "Not an Excalidraw library", "too large", "nothing that can be drawn". */
export function convertLibraryToShapes(source: LibrarySource, limits: LibraryLimits = LIBRARY_LIMITS): { items: EditableItem[]; skipped: number } {
  const read = readLibraryItems(source, limits);
  const items: EditableItem[] = [];
  let skipped = read.skipped;
  for (const item of read.items) {
    const spec = elementsToShapes(item.elements, limits);
    const picture = drawLibraryItem(item, limits, { snapColors: true });
    if (spec && picture) items.push({ name: item.name, index: item.index, spec, thumbnail: `data:image/svg+xml;base64,${base64Utf8(picture.svg)}`, width: picture.width, height: picture.height });
    else skipped += 1;
  }
  if (items.length === 0) throw new NothingDrawableError();
  return { items, skipped };
}

const DIAGRAM_TYPES = new Set(["rectangle", "diamond", "ellipse", "text", "arrow"]);

/** Editable shapes when more than half of the library's shapes are diagram parts (boxes, text, arrows), else pictures. */
export function suggestImportMode(source: LibrarySource, limits: LibraryLimits = LIBRARY_LIMITS): { mode: "pictures" | "shapes"; reason: string } {
  let diagram = 0;
  let total = 0;
  for (const item of readLibraryItems(source, limits).items) {
    for (const el of item.elements) {
      if (!isRecord(el) || el.isDeleted === true || typeof el.type !== "string") continue;
      total += 1;
      if (DIAGRAM_TYPES.has(el.type)) diagram += 1;
    }
  }
  return diagram * 2 > total
    ? { mode: "shapes", reason: "Mostly diagram shapes, so editable shapes are suggested." }
    : { mode: "pictures", reason: "Mostly line art, so pictures are suggested." };
}
