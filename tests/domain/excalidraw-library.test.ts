import { describe, expect, it } from "vitest";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, readLibraryItems } from "../../src/domain/excalidraw-library";

const rect = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: "#ff9900", backgroundColor: "#ffd8a8", fillStyle: "solid",
  strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, roundness: null, groupIds: [], boundElements: null, isDeleted: false, ...over });
const v2 = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: items.map((elements, i) => ({ id: `i${i}`, status: "published", elements })) });

describe("convertExcalidrawLibrary", () => {
  it("reads version 2 items with their names, and version 1 items as Item N", () => {
    const named = JSON.parse(v2([rect()])); named.libraryItems[0].name = "Lambda";
    expect(convertExcalidrawLibrary(JSON.stringify(named)).pictures.map((p) => p.name)).toEqual(["Lambda"]);
    const v1 = JSON.stringify({ type: "excalidrawlib", version: 1, library: [[rect()], [rect()]] });
    expect(convertExcalidrawLibrary(v1).pictures.map((p) => p.name)).toEqual(["Item 1", "Item 2"]);
  });
  it("refuses anything that is not a library, with a reason", () => {
    expect(() => convertExcalidrawLibrary("nope")).toThrow("Not an Excalidraw library");
    expect(() => convertExcalidrawLibrary("{}")).toThrow("Not an Excalidraw library");
    expect(() => convertExcalidrawLibrary(v2(), LIBRARY_LIMITS)).toThrow("nothing that can be drawn");
    expect(() => convertExcalidrawLibrary(v2([rect()]), { ...LIBRARY_LIMITS, fileBytes: 10 })).toThrow("too large");
  });
  it("drops items with nothing drawable and counts them", () => {
    const image = { ...rect(), type: "image" };
    const result = convertExcalidrawLibrary(v2([rect()], [image], [rect({ isDeleted: true })]));
    expect(result.pictures).toHaveLength(1);
    expect(result.skipped).toBe(2);
  });
  it("skips items over the item and shape limits, and counts them", () => {
    expect(convertExcalidrawLibrary(v2([rect()], [rect()]), { ...LIBRARY_LIMITS, items: 1 })).toMatchObject({ skipped: 1 });
    const crowded = convertExcalidrawLibrary(v2([rect(), rect(), rect()], [rect()]), { ...LIBRARY_LIMITS, shapesPerItem: 2 });
    expect(crowded.pictures).toHaveLength(1);
    expect(crowded.skipped).toBe(1);
  });
  it("skips an item whose picture would be over the picture limit", () => {
    const small = convertExcalidrawLibrary(v2([rect()])).pictures[0].svg.length;
    const result = convertExcalidrawLibrary(v2([rect()], Array.from({ length: 10 }, () => rect())), { ...LIBRARY_LIMITS, pictureBytes: small + 50 });
    expect(result.pictures).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });
  it("measures the picture limit in bytes, not characters", () => {
    const label = (text: string) => ({ ...rect(), id: "t", type: "text", text, fontSize: 20, fontFamily: 2, textAlign: "left", containerId: null });
    const plain = convertExcalidrawLibrary(v2([label("a".repeat(10))])).pictures[0].svg.length;
    // Same number of characters, but 10 of them take two bytes: the picture is 10 bytes longer than `plain`.
    const result = convertExcalidrawLibrary(v2([label("é".repeat(10))], [rect()]), { ...LIBRARY_LIMITS, pictureBytes: plain + 5 });
    expect(result.pictures).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });
  it("draws a rectangle with its stroke and fill, sized to its bounds", () => {
    const { svg, width, height } = convertExcalidrawLibrary(v2([rect({ roundness: { type: 3 } })])).pictures[0];
    expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="/);
    expect(svg).toContain('stroke="#ff9900"');
    expect(svg).toContain('fill="#ffd8a8"');
    expect(svg).toMatch(/rx="[1-9]/);
    expect(width).toBeGreaterThanOrEqual(100); expect(width).toBeLessThan(110);
    expect(height).toBeGreaterThanOrEqual(50); expect(height).toBeLessThan(60);
  });
  it("draws ellipses, diamonds and text, with no fill for transparent", () => {
    const text = { ...rect(), id: "t", type: "text", text: "Line one\nLine two", fontSize: 20, fontFamily: 2, textAlign: "left", containerId: null };
    const { svg } = convertExcalidrawLibrary(v2([rect({ type: "ellipse", backgroundColor: "transparent" }), rect({ type: "diamond" }), text])).pictures[0];
    expect(svg).toContain("<ellipse");
    expect(svg).toMatch(/<(polygon|path)[^>]*#ffd8a8/);
    expect(svg).toContain('fill="none"');
    expect(svg).toContain("Line one");
    expect(svg).toContain("Line two");
    expect(svg).toContain("sans-serif");
  });
  it("puts nothing from the file into the SVG except escaped text and validated values", () => {
    const hostile = rect({ strokeColor: 'red" onload="x', backgroundColor: "url(#a)" });
    const text = { ...rect(), id: "t", type: "text", text: "<script>alert(1)</script>", fontSize: 20, fontFamily: 1, textAlign: "left", containerId: null };
    const huge = v2([hostile, text, rect({ x: 0 })]).replace('"x":0', '"x":1e999');
    const { svg, width, height } = convertExcalidrawLibrary(huge).pictures[0];
    expect(svg).not.toMatch(/onload|url\(|<script|Infinity|NaN/);
    expect(svg).toContain("&lt;script&gt;");
    expect(Number.isFinite(width) && Number.isFinite(height)).toBe(true);
  });
});

const line = (over = {}) => ({ ...rect(), id: "l", type: "line", points: [[0, 0], [100, 0], [100, 50], [0, 0]], ...over });
const picture = (...els: unknown[]) => convertExcalidrawLibrary(v2(els)).pictures[0].svg;

describe("lines, arrows, freehand and styling", () => {
  it("fills a closed line and leaves an open one unfilled", () => {
    expect(picture(line())).toMatch(/<path[^>]*d="[^"]*Z[^"]*"[^>]*fill="#ffd8a8"|<path[^>]*fill="#ffd8a8"[^>]*d="[^"]*Z/);
    expect(picture(line({ points: [[0, 0], [100, 0], [100, 50]] }))).toMatch(/<path[^>]*fill="none"/);
  });
  it("draws an arrowhead only when asked", () => {
    const arrow = { ...line({ points: [[0, 0], [100, 0]] }), type: "arrow", startArrowhead: null };
    const heads = (svg: string) => (svg.match(/<path/g) ?? []).length;
    expect(heads(picture({ ...arrow, endArrowhead: "arrow" }))).toBeGreaterThan(heads(picture({ ...arrow, endArrowhead: null })));
  });
  it("draws freehand strokes", () => {
    expect(picture({ ...rect(), type: "freedraw", points: [[0, 0], [10, 5], [20, 0]] })).toContain("<path");
  });
  it("applies dashes, opacity and rotation", () => {
    expect(picture(rect({ strokeStyle: "dashed" }))).toContain("stroke-dasharray");
    expect(picture(rect({ strokeStyle: "dotted" }))).toContain("stroke-dasharray");
    expect(picture(rect())).not.toContain("stroke-dasharray");
    expect(picture(rect({ opacity: 50 }))).toMatch(/opacity="0\.5"/);
    expect(picture(rect({ angle: Math.PI / 2 }))).toContain('transform="rotate(90 50 25)"');
  });
  it("draws hatched fills as the same color at 0.35 fill opacity", () => {
    expect(picture(rect({ fillStyle: "hachure" }))).toMatch(/fill="#ffd8a8"[^>]*fill-opacity="0\.35"/);
    expect(picture(rect({ fillStyle: "solid" }))).not.toContain("fill-opacity");
  });
  it("centers text bound inside a shape, once", () => {
    const box = rect({ boundElements: [{ type: "text", id: "t" }] });
    const label = { ...rect(), id: "t", type: "text", text: "API", fontSize: 20, fontFamily: 2, textAlign: "center", containerId: "r", x: 5, y: 5, width: 30, height: 25 };
    const svg = picture(box, label);
    expect(svg.match(/API/g)).toHaveLength(1);
    expect(svg).toContain('text-anchor="middle"');
    expect(svg).toMatch(/<text[^>]*x="50"/);
  });
  it("drops a shape with too many points", () => {
    const points = Array.from({ length: 5 }, (_, i) => [i, i]);
    const many = convertExcalidrawLibrary(v2([line({ points }), rect()]), { ...LIBRARY_LIMITS, pointsPerShape: 4 }).pictures[0].svg;
    expect(many).toContain("<rect");
    expect(many).not.toContain("<path");
  });
});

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
  it("can draw with the colors and fills tldraw will paint, for thumbnails", () => {
    const snapped = (...els: unknown[]) => convertExcalidrawLibrary(v2(els), LIBRARY_LIMITS, { snapColors: true }).pictures[0].svg;
    // a colored background: that color for outline and fill
    const colored = snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "#5c940d" }));
    expect(colored).toContain('stroke="#4cb05e"');
    expect(colored).toContain('fill="#4cb05e"');
    // a white background: the outline's color, and tldraw's page color inside
    const white = snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "#fff" }));
    expect(white).toContain('stroke="#e03131"');
    expect(white).toContain('fill="#fcfffe"');
    // no background: no fill
    const hollow = snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "transparent" }));
    expect(hollow).toContain('stroke="#e03131"');
    expect(hollow).toContain('fill="none"');
  });
});

it("keeps each item's position in the library, through skips", () => {
  const text = v2([rect()], [rect(), rect(), rect()], [rect()]);
  const limits = { ...LIBRARY_LIMITS, shapesPerItem: 2 };
  expect(readLibraryItems(text, limits).items.map((i) => i.index)).toEqual([0, 2]);
  expect(convertExcalidrawLibrary(text, limits).pictures.map((p) => [p.name, p.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
});
