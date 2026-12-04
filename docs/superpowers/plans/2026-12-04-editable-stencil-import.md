# Editable Stencil Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import an Excalidraw library as real, editable tldraw shapes (labels retypeable, arrows attached), as an alternative to pictures, with library colors mapped to tldraw's nearest.

**Architecture:** A pure mapping in `src/domain/` turns Excalidraw elements into plain shape descriptions using only tldraw's fixed values. A new `SketchIsland` call completes them with the editor's defaults into saved-shapes content. They are stored as ordinary saved-shapes stencils, so placing, validation and sanitising are unchanged. The import flow asks **Import as** and suggests a mode.

**Tech Stack:** TypeScript, Svelte 5, tldraw 4.5.12 (only under `src/ui/sketches/react/`), Vitest with jsdom (`obsidian` is aliased to `tests/support/obsidian.ts`).

**Spec:** `docs/superpowers/specs/2026-12-04-editable-stencil-import-design.md`. It builds on `docs/superpowers/specs/2026-12-03-stencils-design.md` and the code from that plan.

## Global Constraints

- No network request. `src/domain/` imports nothing from `obsidian`, `svelte`, the DOM or tldraw; tldraw and React stay under `src/ui/sketches/react/`. `StencilStore` stays the only writer.
- A library file is untrusted. The mapping emits only finite, clamped numbers, tldraw's own fixed names (13 colors, fill, dash, size, font, arrowhead, align values) and plain label text. No other string from the file reaches tldraw.
- Colors: the nearest of tldraw's 13 by Lab distance (ΔE76) from the table of tldraw's light-theme values. `transparent` is no fill; anything that is not a hex color is black.
- Limits unchanged: file 25 MB, 2,000 items, 2,000 shapes per item, 10,000 points per shape, 2 MB per saved stencil, all in UTF-8 bytes. An item over a limit is skipped and counted; a library with nothing drawable is refused and writes nothing.
- A group is entirely pictures or entirely editable shapes. SVG files are always pictures.
- Editable stencils are `kind: "shapes"` items: content that passes `isValidStencilContent`, a thumbnail (SVG data URL), and the picture's size.
- "Import as" suggests **Editable shapes** when more than half of a library's shapes are rectangles, diamonds, ellipses, text or arrows, otherwise **Pictures**. Editable shapes is offered only when the sketch editor is ready.
- Styles use Obsidian CSS variables only, every class prefixed `ac-`.
- Version goes 0.24.0 → 0.25.0 as its own `chore: update version to 0.25.0` commit. Work on `feat/edit-stencils`. Do not push. Every commit message ends with the session's attribution trailer.

## Review Focus

- A library whose items are all unsupported (images, frames) or empty: refused, nothing written, in both modes (Tasks 5, 7).
- An arrow attached to a shape that is skipped, deleted, bound text, or in another item: the end stays free, with no dangling binding (Task 4).
- Built content that is invalid, missing or over 2 MB: that item is skipped and counted, never stored (Task 7).
- The editor not ready, or gone, while importing as editable shapes: the option is unavailable or the import stops with a notice, and nothing is written (Tasks 6, 7).
- Hostile library values (non-finite numbers, huge counts, markup in text or colors): only finite numbers, the 13 color names and plain text come out (Tasks 3, 4).

---

### Task 1: Nearest tldraw color

**Files:**
- Create: `src/domain/tldraw-colors.ts`
- Test: `tests/domain/tldraw-colors.test.ts`

**Interfaces:**
- Produces:

```ts
export const TLDRAW_COLOR_NAMES: readonly ["black", "grey", "light-violet", "violet", "blue", "light-blue", "yellow", "orange", "green", "light-green", "light-red", "red", "white"];
export type TldrawColorName = (typeof TLDRAW_COLOR_NAMES)[number];
/** tldraw's light-theme value for each name. */
export const TLDRAW_COLOR_HEX: Record<TldrawColorName, string>;
/** The nearest tldraw color to a hex color (3, 4, 6 or 8 digits; alpha ignored); "none" for transparent; black for anything else. */
export function nearestTldrawColor(color: unknown): TldrawColorName | "none";
```

- [ ] **Step 1: Write the failing tests**

```ts
import { DefaultColorThemePalette } from "@tldraw/tlschema"; // if it does not resolve, import from "tldraw" under // @vitest-environment jsdom
import { TLDRAW_COLOR_HEX, TLDRAW_COLOR_NAMES, nearestTldrawColor } from "../../src/domain/tldraw-colors";

it("holds tldraw's own light-theme value for each of its 13 colors", () => {
  expect(TLDRAW_COLOR_NAMES).toHaveLength(13);
  for (const name of TLDRAW_COLOR_NAMES) expect(TLDRAW_COLOR_HEX[name].toLowerCase(), name).toBe(DefaultColorThemePalette.lightMode[name].solid.toLowerCase());
});
it("maps library colors to the nearest tldraw color", () => {
  const expected: Record<string, string> = {
    "#5c940d": "light-green", "#c92a2a": "red", "#495057": "black", "#fff": "white", "#ffff": "white", "#228be6": "light-blue", "#326ce5": "blue",
    "#912626": "red", "#40c057": "light-green", "#fd7e14": "orange", "#868e96": "grey", "#000000": "black", "#9c36b5": "violet", "#12b886": "green",
  };
  for (const [hex, name] of Object.entries(expected)) expect(nearestTldrawColor(hex), hex).toBe(name);
});
it("returns every color name for its own value, ignores alpha, and handles non-colors", () => {
  for (const name of TLDRAW_COLOR_NAMES) expect(nearestTldrawColor(TLDRAW_COLOR_HEX[name])).toBe(name);
  expect(nearestTldrawColor("#c92a2a80")).toBe("red");
  expect(nearestTldrawColor("transparent")).toBe("none");
  for (const junk of ["red", 'red" onload="x', "url(#a)", "#12", "", 5, null, undefined, {}]) expect(nearestTldrawColor(junk), String(junk)).toBe("black");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/tldraw-colors.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement the interface**

Values to copy into `TLDRAW_COLOR_HEX`: black `#1d1d1d`, grey `#9fa8b2`, light-violet `#e085f4`, violet `#ae3ec9`, blue `#4465e9`, light-blue `#4ba1f1`, yellow `#f1ac4b`, orange `#e16919`, green `#099268`, light-green `#4cb05e`, light-red `#f87777`, red `#e03131`, white `#FFFFFF`. Distance is Euclidean in CIE Lab (sRGB to linear to XYZ, D65). Match hex with an anchored pattern for 3, 4, 6 or 8 digits.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/domain/tldraw-colors.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain/tldraw-colors.ts tests/domain/tldraw-colors.test.ts
git commit -m "feat: map library colors to the nearest tldraw color"
```

---

### Task 2: Shared library reading, legacy fixes and snapped pictures

**Files:**
- Modify: `src/domain/excalidraw-library.ts`
- Test: `tests/domain/excalidraw-library.test.ts`

**Interfaces:**
- Consumes: `nearestTldrawColor`, `TLDRAW_COLOR_HEX` (Task 1)
- Produces:

```ts
export interface LibraryItem { name: string; elements: unknown[] }
/**
 * The library's usable items: parses the file, names items ("Item N" by position), and applies the file, item and
 * shape limits. Throws like convertExcalidrawLibrary for a file that is not a library or is too large.
 */
export function readLibraryItems(text: string, limits?: LibraryLimits): { items: LibraryItem[]; skipped: number };
export function convertExcalidrawLibrary(text: string, limits?: LibraryLimits, options?: { snapColors?: boolean }): { pictures: LibraryPicture[]; skipped: number };
```
- Behavior changes: type `draw` is drawn as freehand; `strokeSharpness: "round"` means rounded corners; `#rgba` (4-digit hex, e.g. `#ffff`) is a valid color; with `snapColors`, every stroke, fill and text color is replaced by `TLDRAW_COLOR_HEX` of its nearest tldraw color before drawing.

- [ ] **Step 1: Write the failing tests** (add to the existing file; reuse `rect`, `v2`, `picture`)

```ts
describe("shared reading and legacy fields", () => {
  it("reads the usable items with their names, applying the limits", () => {
    const named = JSON.parse(v2([rect()], [rect()], [rect(), rect(), rect()]));
    named.libraryItems[1].name = "Lambda";
    const { items, skipped } = readLibraryItems(JSON.stringify(named), { ...LIBRARY_LIMITS, shapesPerItem: 2 });
    expect(items.map((i) => i.name)).toEqual(["Item 1", "Lambda"]);
    expect(skipped).toBe(1);
    expect(() => readLibraryItems("nope")).toThrow("Not an Excalidraw library");
  });
  it("draws the legacy freehand type", () => {
    expect(picture({ ...rect(), type: "draw", points: [[0, 0], [10, 5], [20, 0]] })).toContain("<path");
  });
  it("reads legacy rounded corners", () => {
    expect(picture(rect({ roundness: undefined, strokeSharpness: "round" }))).toMatch(/rx="[1-9]/);
    expect(picture(rect({ roundness: undefined, strokeSharpness: "sharp" }))).not.toContain("rx=");
  });
  it("accepts a 4-digit hex color", () => {
    expect(picture(rect({ backgroundColor: "#ffff" }))).toContain('fill="#ffff"');
  });
  it("can draw with the nearest tldraw colors, for thumbnails", () => {
    const svg = convertExcalidrawLibrary(v2([rect({ strokeColor: "#c92a2a", backgroundColor: "#5c940d" }), rect({ backgroundColor: "transparent" })]), LIBRARY_LIMITS, { snapColors: true }).pictures[0].svg;
    expect(svg).toContain('stroke="#e03131"');
    expect(svg).toContain('fill="#4cb05e"');
    expect(svg).toContain('fill="none"');
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/excalidraw-library.test.ts`
Expected: the new tests FAIL; the rest still pass.

- [ ] **Step 3: Implement**

Extract the parsing, naming and limit checks of `convertExcalidrawLibrary` into `readLibraryItems`, and have `convertExcalidrawLibrary` call it (its `skipped` adds the items it cannot draw or that are over the picture limit). Pass a `snap` flag through the drawing `Context`; the module's color helper snaps when it is set. Register `draw` as an alias of `freedraw`; treat `strokeSharpness === "round"` as `roundness`; accept 4-digit hex in `HEX_COLOR`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/domain tests/ui/sketches tests/services/stencil-import.test.ts && npm run typecheck`
Expected: PASS, no type errors (the earlier stencil tests must still pass).

- [ ] **Step 5: Commit**

```bash
git add src/domain/excalidraw-library.ts tests/domain/excalidraw-library.test.ts
git commit -m "feat: read legacy Excalidraw fields, share item reading and allow snapped colors"
```

---

### Task 3: Shape descriptions: shapes, text, freehand, lines

**Files:**
- Create: `src/domain/excalidraw-shapes.ts`
- Test: `tests/domain/excalidraw-shapes.test.ts`

**Interfaces:**
- Consumes: `LIBRARY_LIMITS`, `LibraryLimits` (Task 2 module), `nearestTldrawColor`, `TldrawColorName` (Task 1)
- Produces:

```ts
export interface ShapeSpec {
  key: string;                          // unique within the item: "s0", "s1", …
  type: "geo" | "text" | "arrow" | "line" | "draw" | "group";
  x: number; y: number;                 // page units; a child's coordinates are absolute (its group sits at 0,0)
  rotation: number;                     // radians
  opacity: 0.1 | 0.25 | 0.5 | 0.75 | 1;
  parentKey: string | null;             // a group's key, or null
  props: Record<string, unknown>;       // tldraw prop names and values only; label text as `text`, points as arrays
}
export interface BindingSpec { arrowKey: string; targetKey: string; terminal: "start" | "end" }
export interface ShapesSpec { shapes: ShapeSpec[]; bindings: BindingSpec[] }
/** One library item's elements as shape descriptions, or null when none can be mapped. */
export function elementsToShapes(elements: unknown[], limits?: LibraryLimits): ShapesSpec | null;
```
- Props written per type: `geo` {geo, w, h, color, fill, dash, size, text, font}; `text` {text, color, size, scale, font, textAlign}; `line` {points: {x,y}[] relative to the shape, color, dash, size, spline}; `draw` {points, isClosed, color, fill, dash, size}. (`arrow` and `group` come in Task 4.)

- [ ] **Step 1: Write the failing tests**

```ts
const rect = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: "#c92a2a", backgroundColor: "transparent", fillStyle: "solid",
  strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, roundness: null, groupIds: [], boundElements: null, isDeleted: false, ...over });
const text = (over = {}) => ({ ...rect(), id: "t", type: "text", text: "Yes", fontSize: 20, fontFamily: 2, textAlign: "left", containerId: null, ...over });
const shapes = (...els: unknown[]) => elementsToShapes(els)!.shapes;
const names = new Set(TLDRAW_COLOR_NAMES as readonly string[]);

describe("elementsToShapes: shapes, text, freehand, lines", () => {
  it("maps a rectangle to a geo shape with tldraw's values", () => {
    expect(shapes(rect())[0]).toMatchObject({ type: "geo", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null,
      props: { geo: "rectangle", w: 100, h: 50, color: "red", fill: "none", dash: "solid", size: "m" } });
    expect(shapes(rect({ type: "ellipse" }))[0].props.geo).toBe("ellipse");
    expect(shapes(rect({ type: "diamond" }))[0].props.geo).toBe("diamond");
  });
  it("keeps the outline color for a white background, and takes a colored background's color", () => {
    expect(shapes(rect({ backgroundColor: "#fff" }))[0].props).toMatchObject({ color: "red", fill: "solid" });
    expect(shapes(rect({ strokeColor: "#000000", backgroundColor: "#5c940d" }))[0].props).toMatchObject({ color: "light-green", fill: "solid" });
    expect(shapes(rect({ backgroundColor: "#5c940d", fillStyle: "hachure" }))[0].props.fill).toBe("pattern");
  });
  it("maps dashes, roughness and stroke widths", () => {
    expect(shapes(rect({ strokeStyle: "dashed" }))[0].props.dash).toBe("dashed");
    expect(shapes(rect({ strokeStyle: "dotted" }))[0].props.dash).toBe("dotted");
    expect(shapes(rect({ roughness: 1 }))[0].props.dash).toBe("draw");
    expect([1, 2, 3, 4, 9].map((strokeWidth) => shapes(rect({ strokeWidth }))[0].props.size)).toEqual(["s", "m", "l", "xl", "xl"]);
  });
  it("maps text with its font, size, scale and alignment", () => {
    expect(shapes(text({ fontSize: 28, fontFamily: 3, textAlign: "center", strokeColor: "#495057" }))[0]).toMatchObject({ type: "text", props: { text: "Yes", font: "mono", size: "l", scale: 1, textAlign: "middle", color: "black" } });
    expect(shapes(text({ fontSize: 13.344, fontFamily: 1 }))[0].props).toMatchObject({ font: "draw", size: "s", scale: 0.83 });
    expect([2, 5, 99].map((fontFamily) => shapes(text({ fontFamily }))[0].props.font)).toEqual(["sans", "draw", "sans"]);
  });
  it("puts text bound inside a shape on the shape as its label, once", () => {
    const result = shapes(rect({ boundElements: [{ type: "text", id: "t" }] }), text({ containerId: "r" }));
    expect(result).toHaveLength(1);
    expect(result[0].props.text).toBe("Yes");
  });
  it("maps opacity to tldraw's steps and keeps rotation", () => {
    expect([5, 30, 55, 70, 100].map((opacity) => shapes(rect({ opacity }))[0].opacity)).toEqual([0.1, 0.25, 0.5, 0.75, 1]);
    expect(shapes(rect({ angle: 1.5 }))[0].rotation).toBe(1.5);
  });
  it("maps freehand strokes, including the legacy type", () => {
    for (const type of ["freedraw", "draw"]) expect(shapes({ ...rect(), type, points: [[0, 0], [10, 5], [20, 0]] })[0]).toMatchObject({ type: "draw", props: { points: [{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 20, y: 0 }], isClosed: false } });
  });
  it("maps open lines, curved when rounded, and a closed filled line to a filled freehand shape", () => {
    const line = { ...rect(), type: "line", points: [[0, 0], [100, 0], [100, 50], [0, 0]] };
    expect(shapes({ ...line, points: line.points.slice(0, 3) })[0]).toMatchObject({ type: "line", props: { spline: "line" } });
    expect(shapes({ ...line, points: line.points.slice(0, 3), roundness: { type: 2 } })[0].props.spline).toBe("cubic");
    expect(shapes({ ...line, backgroundColor: "#5c940d" })[0]).toMatchObject({ type: "draw", props: { isClosed: true, fill: "solid", color: "light-green" } });
  });
  it("skips what it cannot map, and gives null when nothing is left", () => {
    expect(elementsToShapes([{ ...rect(), type: "image" }, rect({ isDeleted: true })])).toBeNull();
    expect(shapes(rect(), { ...rect(), type: "frame" })).toHaveLength(1);
  });
  it("emits only finite numbers, the 13 color names and plain text, whatever the file says", () => {
    const hostile = [rect({ x: Number.POSITIVE_INFINITY, width: 1e300, strokeColor: 'red" onload="x', backgroundColor: "url(#a)" }), text({ text: "<script>x</script>", fontSize: Number.NaN })];
    const result = elementsToShapes(hostile)!;
    const walk = (value: unknown): void => {
      if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
      else if (value && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(result);
    for (const shape of result.shapes) if ("color" in shape.props) expect(names.has(shape.props.color as string)).toBe(true);
    expect(result.shapes[1].props.text).toBe("<script>x</script>"); // plain text: tldraw's rich text escapes it
  });
  it("drops a shape with too many points", () => {
    const points = Array.from({ length: 5 }, (_, i) => [i, i]);
    expect(elementsToShapes([{ ...rect(), type: "freedraw", points }, rect()], { ...LIBRARY_LIMITS, pointsPerShape: 4 })!.shapes.map((s) => s.type)).toEqual(["geo"]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/excalidraw-shapes.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement `elementsToShapes` for these types**

Rules to follow (from the spec): `color` is the outline's nearest color, except a non-white colored background supplies it; `fill` is none for transparent, solid for a solid or white background, pattern for hatched; `dash` is dashed or dotted as set, else `draw` when roughness is above 0 and `solid` otherwise; size by stroke width (below 1.5 s, below 2.5 m, below 3.5 l, else xl); font 3 is mono, 1 and 5 are draw, others sans; text size is the nearest of font sizes 16, 20, 28, 36 (s, m, l, xl) with scale `fontSize / that`, rounded to two decimals; opacity steps as tldraw's own importer (below 0.2 is 0.1, below 0.4 is 0.25, below 0.6 is 0.5, below 0.8 is 0.75, else 1). Text bound inside a shape is found from the text element's `containerId`. Numbers are finite and clamped to ±1,000,000 (non-finite is 0). Reuse the picture converter's reading of legacy names (`draw`, `strokeSharpness`).

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/domain/excalidraw-shapes.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain/excalidraw-shapes.ts tests/domain/excalidraw-shapes.test.ts
git commit -m "feat: describe Excalidraw shapes, text, freehand and lines as tldraw shapes"
```

---

### Task 4: Arrows, attachments and groups

**Files:**
- Modify: `src/domain/excalidraw-shapes.ts`
- Test: `tests/domain/excalidraw-shapes.test.ts`

**Interfaces:**
- Consumes: Task 3's module. `elementsToShapes`'s signature does not change.
- Produces: `arrow` specs with props `{kind: "arc" | "elbow", start: {x, y}, end: {x, y}, bend, color, dash, size, arrowheadStart, arrowheadEnd, text}`; `group` specs (props `{}`, at 0,0); `BindingSpec`s.

- [ ] **Step 1: Write the failing tests** (add to the same file)

```ts
const arrow = (over = {}) => ({ ...rect(), id: "a", type: "arrow", points: [[0, 0], [100, 50]], startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: "arrow", ...over });
const bound = (id: string) => ({ elementId: id, focus: 0, gap: 1 });

describe("elementsToShapes: arrows, attachments and groups", () => {
  it("maps an arrow's end points, arrowheads and style", () => {
    expect(shapes(arrow())[0]).toMatchObject({ type: "arrow", x: 0, y: 0, props: { kind: "arc", start: { x: 0, y: 0 }, end: { x: 100, y: 50 }, bend: 0, arrowheadStart: "none", arrowheadEnd: "arrow", color: "red", dash: "solid", size: "m" } });
    const heads = ["arrow", "triangle", "bar", "dot", "diamond", null].map((endArrowhead) => shapes(arrow({ endArrowhead }))[0].props.arrowheadEnd);
    expect(heads).toEqual(["arrow", "triangle", "pipe", "dot", "none", "none"]);
  });
  it("makes an elbow arrow when asked, and bends a curved one", () => {
    expect(shapes(arrow({ elbowed: true }))[0].props.kind).toBe("elbow");
    const curved = shapes(arrow({ points: [[0, 0], [50, 30], [100, 0]], roundness: { type: 2 } }))[0];
    expect(Math.abs(curved.props.bend as number)).toBeCloseTo(30);
  });
  it("attaches an end to a shape in the same item, and leaves every other end free", () => {
    const result = elementsToShapes([rect({ id: "r1" }), rect({ id: "r2" }), arrow({ startBinding: bound("r1"), endBinding: bound("r2") })])!;
    const [a, b, c] = result.shapes;
    expect(result.bindings).toEqual([{ arrowKey: c.key, targetKey: a.key, terminal: "start" }, { arrowKey: c.key, targetKey: b.key, terminal: "end" }]);
    const gone = elementsToShapes([rect({ id: "r1", isDeleted: true }), rect({ id: "r2", type: "image" }), rect({ id: "c", boundElements: [{ type: "text", id: "x" }] }), text({ id: "x", containerId: "c" }), arrow({ startBinding: bound("r1"), endBinding: bound("r2") }), arrow({ id: "b", startBinding: bound("x"), endBinding: bound("nope") })])!;
    expect(gone.bindings).toEqual([]);
  });
  it("labels an arrow from its bound text", () => {
    const result = shapes(arrow({ boundElements: [{ type: "text", id: "t" }] }), text({ containerId: "a", text: "Yes" }));
    expect(result).toHaveLength(1);
    expect(result[0].props.text).toBe("Yes");
  });
  it("groups shapes that share a group, except a group that holds the whole item", () => {
    const result = shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "b", groupIds: ["g"] }), rect({ id: "c" }));
    const group = result.find((s) => s.type === "group")!;
    expect(result.filter((s) => s.parentKey === group.key)).toHaveLength(2);
    expect(result.find((s) => s.type === "geo" && s.parentKey === null)).toBeDefined();
    expect(shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "b", groupIds: ["g"] })).some((s) => s.type === "group")).toBe(false);
    expect(shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "c" })).some((s) => s.type === "group")).toBe(false);
  });
  it("gives every shape a unique key", () => {
    const keys = shapes(rect({ id: "a" }), rect({ id: "b" }), arrow()).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/excalidraw-shapes.test.ts`
Expected: the new tests FAIL; Task 3's still pass.

- [ ] **Step 3: Implement**

Arrow start and end are the first and last points; `bend` follows tldraw's own `getBend` in `putExcalidrawContent` (the middle point's distance from the chord's midpoint, signed). Arrowheads: arrow to arrow, triangle to triangle, bar to pipe, dot to dot, anything else none. An end is attached only when its `elementId` names another shape that was emitted (not deleted, not skipped, not text bound into another shape). Groups use each element's first `groupIds` entry; a group needs two or more members and must not contain every emitted shape.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/domain/excalidraw-shapes.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain/excalidraw-shapes.ts tests/domain/excalidraw-shapes.test.ts
git commit -m "feat: describe Excalidraw arrows, attachments and groups as tldraw shapes"
```

---

### Task 5: Library assembly and the import suggestion

**Files:**
- Modify: `src/domain/excalidraw-shapes.ts`
- Test: `tests/domain/excalidraw-shapes.test.ts`

**Interfaces:**
- Consumes: `readLibraryItems`, `convertExcalidrawLibrary` with `snapColors` (Task 2), `elementsToShapes` (Tasks 3, 4), `base64Utf8` from `src/domain/encoding.ts`
- Produces:

```ts
export interface EditableItem { name: string; spec: ShapesSpec; thumbnail: string; width: number; height: number }
/** Throws like convertExcalidrawLibrary: "Not an Excalidraw library", "too large", "nothing that can be drawn". */
export function convertLibraryToShapes(text: string, limits?: LibraryLimits): { items: EditableItem[]; skipped: number };
export function suggestImportMode(text: string, limits?: LibraryLimits): { mode: "pictures" | "shapes"; reason: string };
```

- [ ] **Step 1: Write the failing tests**

```ts
const lib = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 1, library: items });

describe("convertLibraryToShapes", () => {
  it("gives each drawable item its shapes and a thumbnail drawn in tldraw's colors", () => {
    const diamond = rect({ type: "diamond", strokeColor: "#c92a2a" });
    const { items, skipped } = convertLibraryToShapes(lib([diamond, text()], [{ ...rect(), type: "image" }]));
    expect(skipped).toBe(1);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "Item 1" });
    expect(items[0].spec.shapes.length).toBeGreaterThan(0);
    expect(items[0].width).toBeGreaterThan(0);
    expect(items[0].thumbnail).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob(items[0].thumbnail.split(",")[1])).toContain("#e03131"); // the snapped red
  });
  it("refuses a library with nothing drawable, and what is not a library", () => {
    expect(() => convertLibraryToShapes(lib([{ ...rect(), type: "image" }]))).toThrow("nothing that can be drawn");
    expect(() => convertLibraryToShapes("nope")).toThrow("Not an Excalidraw library");
  });
});
describe("suggestImportMode", () => {
  it("suggests editable shapes for a library of mostly diagram shapes, pictures for line art", () => {
    expect(suggestImportMode(lib([rect(), text(), arrow(), rect({ type: "diamond" })])).mode).toBe("shapes");
    const line = { ...rect(), type: "line", points: [[0, 0], [10, 10]] };
    expect(suggestImportMode(lib([line, line, line, rect()])).mode).toBe("pictures");
    expect(suggestImportMode(lib([rect(), line])).mode).toBe("pictures"); // exactly half is not more than half
  });
  it("explains itself, and ignores deleted shapes", () => {
    expect(suggestImportMode(lib([rect()])).reason).toContain("diagram shapes");
    expect(suggestImportMode(lib([{ ...rect(), type: "line", points: [[0, 0], [1, 1]] }])).reason).toContain("line art");
    expect(suggestImportMode(lib([rect({ isDeleted: true }), rect(), text()])).mode).toBe("shapes");
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/excalidraw-shapes.test.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

`convertLibraryToShapes` takes `readLibraryItems`, draws each item as a snapped picture (for the thumbnail and size) and maps it with `elementsToShapes`; an item missing either is skipped and counted; none left throws. The thumbnail is `data:image/svg+xml;base64,` plus `base64Utf8(svg)`. `suggestImportMode` counts live shapes: rectangles, diamonds, ellipses, text and arrows against the rest, and suggests shapes only when they are more than half. Reasons: "Mostly diagram shapes, so editable shapes are suggested." and "Mostly line art, so pictures are suggested."

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/domain && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain/excalidraw-shapes.ts tests/domain/excalidraw-shapes.test.ts
git commit -m "feat: assemble editable library items and suggest an import mode"
```

---

### Task 6: Building saved-shapes content in the editor

**Files:**
- Modify: `src/ui/sketches/react/mountSketch.tsx`
- Test: `tests/ui/sketches/mount-sketch.test.ts`

**Interfaces:**
- Consumes: `ShapesSpec` (Task 3); `isValidStencilContent` from `src/domain/stencils.ts`
- Produces, on `SketchIsland`:

```ts
/** Completes shape descriptions with tldraw's defaults into saved-shapes content, or null before the editor is ready or when it cannot. Nothing is placed on the canvas. */
buildStencilContent(spec: ShapesSpec): unknown | null;
```
- The content has `shapes`, `bindings`, `rootShapeIds` (the shapes with no parent), `assets: []` and `schema: editor.store.schema.serialize()`, and passes `isValidStencilContent`.

- [ ] **Step 1: Write the failing tests** (extend the stand-in `editor` with `getShapeUtil: () => ({ getDefaultProps: () => ({ keep: "default" }) })`, `getCurrentPageId: () => "page:p"`, and `store.schema.serialize: () => ({ schemaVersion: 2, sequences: {} })`; extend the `tldraw` mock with `createBindingId`, `getIndices`/`ZERO_INDEX_KEY`/`getIndexAbove` as the implementation needs, and `b64Vecs: { encodePoints: () => "encoded" }`; keep `toRichText: (s) => s`)

```ts
const spec = {
  shapes: [
    { key: "s0", type: "geo", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null, props: { geo: "diamond", w: 100, h: 60, text: "Condition", color: "red" } },
    { key: "s1", type: "arrow", x: 10, y: 10, rotation: 0, opacity: 1, parentKey: null, props: { kind: "arc", start: { x: 0, y: 0 }, end: { x: 50, y: 0 }, bend: 0, text: "" } },
    { key: "s2", type: "group", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null, props: {} },
    { key: "s3", type: "text", x: 5, y: 5, rotation: 0, opacity: 1, parentKey: "s2", props: { text: "Yes", size: "m" } },
    { key: "s4", type: "draw", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: "s2", props: { points: [{ x: 0, y: 0 }, { x: 5, y: 5 }], isClosed: false } },
  ],
  bindings: [{ arrowKey: "s1", targetKey: "s0", terminal: "end" }],
};

it("completes descriptions into valid saved-shapes content, placing nothing", async () => {
  const island = await ready();
  const content = island.buildStencilContent(spec) as any;
  expect(isValidStencilContent(content)).toBe(true);
  expect(content.shapes).toHaveLength(5);
  const ids = content.shapes.map((s: any) => s.id);
  expect(new Set(ids).size).toBe(5);
  expect(content.shapes[0].props).toMatchObject({ keep: "default", geo: "diamond", richText: "Condition", color: "red" }); // defaults, then ours, text as rich text
  expect(content.shapes[0].props).not.toHaveProperty("text");
  expect(content.shapes.every((s: any) => s.parentId === "page:p" || ids.includes(s.parentId))).toBe(true);
  expect(content.shapes[3].parentId).toBe(ids[2]);
  expect(content.rootShapeIds).toEqual([ids[0], ids[1], ids[2]]);
  expect(content.bindings).toHaveLength(1);
  expect(content.bindings[0]).toMatchObject({ typeName: "binding", type: "arrow", fromId: ids[1], toId: ids[0], props: { terminal: "end", isPrecise: false, isExact: false } });
  expect(content.assets).toEqual([]);
  expect(content.schema).toEqual({ schemaVersion: 2, sequences: {} });
  expect(editor.createShape).not.toHaveBeenCalled();
  island.unmount();
});
it("gives null before the editor is ready, and when a shape type is unknown", async () => {
  const early = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
  expect(early.buildStencilContent(spec)).toBeNull();
  const island = await ready();
  expect(island.buildStencilContent({ shapes: [{ ...spec.shapes[0], type: "nope" as never }], bindings: [] })).toBeNull();
  island.unmount();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/sketches/mount-sketch.test.ts`
Expected: FAIL, `buildStencilContent` does not exist.

- [ ] **Step 3: Implement `buildStencilContent`**

Follow tldraw's own `putExcalidrawContent` for the record shapes: each shape is `{ id: createShapeId(), typeName: "shape", type, x, y, rotation, isLocked: false, opacity, parentId: page id or the group's id, index, meta: {}, props: { ...editor.getShapeUtil(type).getDefaultProps(), ...props } }`, with fractional indices in order; `text` becomes `richText: toRichText(text)`; line `points` become tldraw's indexed point record; draw `points` become a single free segment encoded with `b64Vecs.encodePoints`; bindings are `{ id: createBindingId(), typeName: "binding", type: "arrow", fromId, toId, props: { terminal, snap: "none", normalizedAnchor: { x: 0.5, y: 0.5 }, isPrecise: false, isExact: false }, meta: {} }`. Return null if the editor is not ready, a type is unknown, or building throws. Check the group invariant (children at absolute coordinates under a group at 0,0) against tldraw's `groupShapes` and note the result in the ledger.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run tests/ui/sketches && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: If tldraw can be bundled standalone, check it for real**

In the session scratchpad, bundle `mountSketch.tsx` with esbuild (reusing the repo's `esbuild.config.mjs` plugins for tldraw's assets and CSS), mount it in headless Microsoft Edge with a temporary profile, build content from Task 5's output for the Decision flow control library, call `placeShapes`, and read the editor: shape count, arrow bindings, and that retyping a label and moving a shape works. If bundling proves too heavy, record that in the ledger and leave it to the manual check.

- [ ] **Step 6: Commit**

```bash
git add src/ui/sketches/react/mountSketch.tsx tests/ui/sketches/mount-sketch.test.ts
git commit -m "feat: build saved-shapes content from shape descriptions in the editor"
```

---

### Task 7: The Import as choice

**Files:**
- Create: `src/ui/sketches/ImportModeModal.ts`
- Modify: `src/services/stencil-import.ts`, `src/ui/sketches/StencilPanel.svelte`
- Test: `tests/services/stencil-import.test.ts`, `tests/ui/sketches/ImportModeModal.test.ts`, `tests/ui/sketches/StencilPanel.test.ts`

**Interfaces:**
- Consumes: `suggestImportMode`, `convertLibraryToShapes` (Task 5), `convertExcalidrawLibrary` (Task 2), `SketchIsland.buildStencilContent` (Task 6), `isValidStencilContent`, `overBytes`, `MAX_SHAPES_STENCIL_BYTES`, `NewStencil`
- Produces (`src/services/stencil-import.ts`):

```ts
export type NewShapes = NewStencil & { kind: "shapes" };
export async function readLibraryFile(file: File): Promise<string>;   // size check, then the text
export function importLibraryText(text: string): { items: NewPicture[]; skipped: number };   // pictures
export function importLibraryShapes(text: string, island: Pick<SketchIsland, "buildStencilContent">): { items: NewShapes[]; skipped: number };
// importLibraryFile(file) stays: importLibraryText(await readLibraryFile(file))
```
- `importLibraryShapes` builds each item's content through the island and skips, and counts, an item whose content is null, not valid, or over 2 MB; it throws "nothing that can be drawn" when none are left.
- Produces (`ImportModeModal.ts`):

```ts
export function chooseImportMode(app: App, options: { suggestion: { mode: "pictures" | "shapes"; reason: string }; shapesAvailable: boolean }): Promise<"pictures" | "shapes" | null>;
```
A dialog titled "Import library" with an **Import as** dropdown (`pictures`: "Pictures (exact look)", `shapes`: "Editable shapes"), preselected to the suggestion, the reason shown under it, and an **Import** button. When `shapesAvailable` is false only Pictures is offered, with the note "Editable shapes need the sketch editor to be ready." Closing the dialog resolves null.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/services/stencil-import.test.ts  (use a library text built from a diamond, a label and an image-only item)
it("reads a library file, refusing an oversized one", async () => { /* readLibraryFile resolves the text; a file with size LIBRARY_LIMITS.fileBytes + 1 rejects "too large" */ });
it("imports pictures from library text", () => { expect(importLibraryText(text).items.map((i) => i.kind)).toEqual(["picture"]); });
it("imports editable shapes through the editor, skipping and counting what it cannot build", () => {
  const island = { buildStencilContent: vi.fn(() => validContent) };
  const { items, skipped } = importLibraryShapes(textWithTwoDrawableItemsAndAnImage, island);
  expect(items.map((i) => [i.kind, i.name])).toEqual([["shapes", "Item 1"], ["shapes", "Item 2"]]);
  expect(items[0]).toMatchObject({ content: validContent, width: expect.any(Number) });
  expect(items[0].thumbnail).toMatch(/^data:image\/svg\+xml;base64,/);
  expect(skipped).toBe(1);
  island.buildStencilContent.mockReturnValueOnce(null).mockReturnValueOnce({ nope: true });
  expect(() => importLibraryShapes(textWithTwoDrawableItemsAndAnImage, island)).toThrow("nothing that can be drawn");
  island.buildStencilContent.mockReturnValue({ ...validContent, pad: "x".repeat(2 * 1024 * 1024 + 1) });
  expect(() => importLibraryShapes(textWithTwoDrawableItemsAndAnImage, island)).toThrow("nothing that can be drawn");
});
```

```ts
// tests/ui/sketches/ImportModeModal.test.ts
it("offers both modes, preselects the suggestion and shows the reason", async () => {
  const choosing = chooseImportMode(app, { suggestion: { mode: "shapes", reason: "Mostly diagram shapes, so editable shapes are suggested." }, shapesAvailable: true });
  expect([...settingNamed("Import as").dropdowns[0].options]).toEqual([["pictures", "Pictures (exact look)"], ["shapes", "Editable shapes"]]);
  expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("shapes");
  expect(modals.at(-1)!.contentEl.textContent).toContain("Mostly diagram shapes");
  await settingNamed("Import").buttons[0].click();
  expect(await choosing).toBe("shapes");
});
it("resolves the changed choice, and null when closed without importing", async () => { /* change("pictures") then Import -> "pictures"; a second dialog closed with modal.close() -> null */ });
it("offers only pictures, with a note, when the editor is not ready", async () => {
  const choosing = chooseImportMode(app, { suggestion: { mode: "shapes", reason: "x" }, shapesAvailable: false });
  expect([...settingNamed("Import as").dropdowns[0].options].map(([value]) => value)).toEqual(["pictures"]);
  expect(modals.at(-1)!.contentEl.textContent).toContain("Editable shapes need the sketch editor to be ready.");
  await settingNamed("Import").buttons[0].click();
  expect(await choosing).toBe("pictures");
});
```

`StencilPanel.test.ts` changes: the stand-in island gains `buildStencilContent: vi.fn(() => shapesContent)`; the existing library-import tests now meet the dialog after the picker, so add a helper `importAs(mode)` that waits for the dialog, changes **Import as** to `mode` and clicks **Import`, and call it with `"pictures"` in the existing picture tests (their expectations are unchanged). Add:

```ts
it("imports a diagram library as editable shapes, as saved-shapes stencils with thumbnails", async () => {
  const { target, store } = await setup({ groups: {} });
  picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]); // a diamond with a label, and an arrow attached to an ellipse
  click(button(target, ".ac-stencil-import"));
  await vi.waitFor(() => expect(modals).toHaveLength(1));
  expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("shapes"); // suggested
  await settingNamed("Import").buttons[0].click();
  await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control"));
  expect((await store.groups())[0].items[0]).toMatchObject({ kind: "shapes", name: "Item 1" });
});
it("stops without writing when the dialog is closed, and offers only pictures without an editor", async () => { /* close -> no notice, no file; island: null -> options are ["pictures"] */ });
it("refuses editable shapes from a library with nothing drawable, writing nothing", async () => { /* all-image library, importAs("shapes") -> notice "nothing that can be drawn", no files */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/services/stencil-import.test.ts tests/ui/sketches`
Expected: the new and changed tests FAIL.

- [ ] **Step 3: Implement**

Split `importLibraryFile` as above. In `StencilPanel.svelte`'s `importLibrary`: pick the file, `readLibraryFile`, `suggestImportMode`, `chooseImportMode` (stop on null), then build items with `importLibraryText` or `importLibraryShapes(text, island)`, then the existing replace confirmation, `store.importGroup`, refresh and notice. The group name, notices and replace behavior are unchanged. If the editor is gone when shapes are built, `buildStencilContent` returns null for every item and the import ends with the "nothing that can be drawn" notice, writing nothing.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors (the whole suite, since the import tests changed).

- [ ] **Step 5: Commit**

```bash
git add src/services/stencil-import.ts src/ui/sketches tests/services/stencil-import.test.ts tests/ui/sketches
git commit -m "feat: choose between pictures and editable shapes when importing a library"
```

---

### Task 8: Threat model, docs and version

**Files:**
- Modify: `docs/security/threat-model.md`, `README.md`, `docs/testing/stencils-manual-checks.md`
- Modify (version): `package.json`, `package-lock.json`, `manifest.json`, `versions.json` if the script changes it

- [ ] **Step 1: Update the threat model**

Extend **C-18** with a bullet: the converter has a second output; it reads fixed fields and emits only finite, clamped numbers, tldraw's fixed names (13 colors and the other enums) and plain label text; the editor completes the descriptions with its defaults into saved-shapes content, validated by `isValidStencilContent`, an item over 2 MB, invalid or not buildable is skipped, and the content is placed through the same sanitised paste path. Add the matching invariant rows (test names from Tasks 3, 4, 6 and 7) and a section 11 review-log row dated today: no new capability; a second parser over untrusted library JSON.

- [ ] **Step 2: Update the README and manual checks**

- README: in the **Stencils** paragraph, describe **Import as**: pictures keep Excalidraw's exact look; editable shapes become real tldraw shapes you can retype and re-attach, with each color mapped to the nearest of tldraw's 13; the suggestion; that an imported group is one or the other, and that re-importing replaces it.
- `docs/testing/stencils-manual-checks.md`, add checks: (12) With the Decision flow control library, **Import library…** suggests **Editable shapes**; import it. Place a diamond: retype "Condition", drag an arrow's end (it stays attached to what it was attached to), move a shape and watch attached arrows follow, change a color, then **Save selection** the result. (13) The thumbnails match the colors of what is placed. (14) Import a cloud icon library as **Pictures** and confirm it behaves exactly as before. (15) With the sketch editor not yet ready, only **Pictures** is offered.

- [ ] **Step 3: Run everything**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add docs README.md
git commit -m "docs: record editable stencil import in the threat model, README and manual checks"
```

- [ ] **Step 5: Bump the version**

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.25.0"
```

Expected: `manifest.json` and `package.json` both read `0.25.0`.
