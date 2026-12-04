import { describe, expect, it, vi } from "vitest";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, readLibraryItems } from "../../src/domain/excalidraw-library";
import { convertLibraryToShapes, elementsToShapes, suggestImportMode } from "../../src/domain/excalidraw-shapes";
import { TLDRAW_COLOR_NAMES } from "../../src/domain/tldraw-colors";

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
    expect(shapes(rect({ backgroundColor: "#fff" }))[0].props).toMatchObject({ color: "red", fill: "semi" });
    expect(shapes(rect({ strokeColor: "#000000", backgroundColor: "#5c940d" }))[0].props).toMatchObject({ color: "light-green", fill: "fill" });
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
    expect(shapes({ ...line, backgroundColor: "#5c940d" })[0]).toMatchObject({ type: "draw", props: { isClosed: true, fill: "fill", color: "light-green" } });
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

describe("elementsToShapes: rotation, size and colors for thumbnails", () => {
  it("places a rotated shape so it turns about its center, as Excalidraw does", () => {
    const [shape] = shapes(rect({ x: 100, y: 0, width: 200, height: 100, angle: Math.PI / 2 }));
    expect(shape.rotation).toBeCloseTo(Math.PI / 2);
    expect(shape.x).toBeCloseTo(250);
    expect(shape.y).toBeCloseTo(-50);
    expect(shapes(rect({ x: 7, y: 9, angle: 0 }))[0]).toMatchObject({ x: 7, y: 9, rotation: 0 });
  });
  it("does the same for a rotated arrow, about the center of its points", () => {
    const [shape] = shapes(arrow({ points: [[0, 0], [200, 0]], angle: Math.PI / 2 }));
    expect(shape.x).toBeCloseTo(100);
    expect(shape.y).toBeCloseTo(-100);
    const [text1] = shapes(text({ x: 50, y: 50, width: 40, height: 20, angle: Math.PI }));
    expect(text1.x).toBeCloseTo(90); // a half turn about (70, 60) sends (50, 50) to (90, 70)
    expect(text1.y).toBeCloseTo(70);
  });
  it("gives a shape at least 1 unit of width and height, which tldraw requires", () => {
    expect(shapes(rect({ width: 0, height: 0 }))[0].props).toMatchObject({ w: 1, h: 1 });
    expect(shapes(rect({ width: -40, height: 20 }))[0].props).toMatchObject({ w: 40, h: 20 });
  });
});

describe("reading a library once", () => {
  it("takes an already-read library, so one library is parsed once however it is used", () => {
    const text = lib([rect()], [rect({ type: "diamond" })]);
    const read = readLibraryItems(text);
    expect(readLibraryItems(read)).toBe(read);
    const parse = vi.spyOn(JSON, "parse");
    try {
      expect(suggestImportMode(read).mode).toBe("shapes");
      expect(convertLibraryToShapes(read).items).toHaveLength(2);
      expect(convertExcalidrawLibrary(read).pictures).toHaveLength(2);
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
    expect(convertExcalidrawLibrary(read).pictures).toEqual(convertExcalidrawLibrary(text).pictures);
  });
});

it("keeps each editable item's position in the library, through skips", () => {
  const text = lib([rect()], [{ ...rect(), type: "image" }], [rect({ type: "diamond" })]);
  expect(convertLibraryToShapes(text).items.map((i) => [i.name, i.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
});
