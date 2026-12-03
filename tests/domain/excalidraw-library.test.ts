import { describe, expect, it } from "vitest";
import { LIBRARY_LIMITS, convertExcalidrawLibrary } from "../../src/domain/excalidraw-library";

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
