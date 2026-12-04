import { describe, expect, it } from "vitest";
import { LIBRARY_LIMITS } from "../../src/domain/excalidraw-library";
import { elementsToShapes } from "../../src/domain/excalidraw-shapes";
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
