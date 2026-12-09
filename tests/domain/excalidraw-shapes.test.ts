import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, readLibraryItems } from "../../src/domain/excalidraw-library";
import { convertLibraryToShapes, elementsToShapes, suggestImportMode } from "../../src/domain/excalidraw-shapes";
import { TLDRAW_COLOR_NAMES } from "../../src/domain/tldraw-colors";

const rect = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: "#c92a2a", backgroundColor: "transparent", fillStyle: "solid",
  strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, roundness: null, groupIds: [], boundElements: null, isDeleted: false, ...over });
const text = (over = {}) => ({ ...rect(), id: "t", type: "text", text: "Yes", fontSize: 20, fontFamily: 2, textAlign: "left", containerId: null, ...over });
const arrow = (over = {}) => ({ ...rect(), id: "a", type: "arrow", points: [[0, 0], [100, 50]], startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: "arrow", ...over });
const bound = (id: string) => ({ elementId: id, focus: 0, gap: 1 });
const image = () => ({ ...rect(), type: "image" });
const shapes = (...els: unknown[]) => elementsToShapes(els)!.shapes;
const lib = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 1, library: items });
const names = new Set(TLDRAW_COLOR_NAMES as readonly string[]);

describe("Converting a rectangle, ellipse or diamond", () => {
  it("maps a rectangle to a geo shape with tldraw's values", () => {
    expect(shapes(rect())[0]).toMatchObject({ type: "geo", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null,
      props: { geo: "rectangle", w: 100, h: 50, color: "red", fill: "none", dash: "solid", size: "m" } });
  });

  it.each(["ellipse", "diamond"])("maps a %s to that geo", (type) => {
    expect(shapes(rect({ type }))[0].props.geo).toBe(type);
  });
});

describe("Choosing a shape's color and fill", () => {
  it("keeps the outline's color for a white background", () => {
    expect(shapes(rect({ backgroundColor: "#fff" }))[0].props).toMatchObject({ color: "red", fill: "semi" });
  });

  it("takes a colored background's color", () => {
    expect(shapes(rect({ strokeColor: "#000000", backgroundColor: "#5c940d" }))[0].props).toMatchObject({ color: "light-green", fill: "fill" });
  });

  it("patterns a hachured colored background", () => {
    expect(shapes(rect({ backgroundColor: "#5c940d", fillStyle: "hachure" }))[0].props.fill).toBe("pattern");
  });
});

describe("Choosing a shape's dash and size", () => {
  it.each([["dashed", "dashed"], ["dotted", "dotted"]])("maps a %s stroke to %s", (strokeStyle, dash) => {
    expect(shapes(rect({ strokeStyle }))[0].props.dash).toBe(dash);
  });

  it("maps roughness to the draw dash", () => {
    expect(shapes(rect({ roughness: 1 }))[0].props.dash).toBe("draw");
  });

  it.each([[1, "s"], [2, "m"], [3, "l"], [4, "xl"], [9, "xl"]])("maps a stroke width of %i to size %s", (strokeWidth, size) => {
    expect(shapes(rect({ strokeWidth }))[0].props.size).toBe(size);
  });
});

describe("Converting text", () => {
  it("maps its font, size, alignment and color", () => {
    expect(shapes(text({ fontSize: 28, fontFamily: 3, textAlign: "center", strokeColor: "#495057" }))[0]).toMatchObject({ type: "text", props: { text: "Yes", font: "mono", size: "l", scale: 1, textAlign: "middle", color: "black" } });
  });

  it("scales text between sizes", () => {
    expect(shapes(text({ fontSize: 13.344, fontFamily: 1 }))[0].props).toMatchObject({ font: "draw", size: "s", scale: 0.83 });
  });

  it.each([[2, "sans"], [5, "draw"], [99, "sans"]])("maps font family %i to %s", (fontFamily, font) => {
    expect(shapes(text({ fontFamily }))[0].props.font).toBe(font);
  });

  describe("when the text is bound inside a shape", () => {
    const result = () => shapes(rect({ boundElements: [{ type: "text", id: "t" }] }), text({ containerId: "r" }));

    it("puts it on the shape as its label, so there is one shape", () => {
      expect(result()).toHaveLength(1);
    });

    it("gives the shape the text", () => {
      expect(result()[0].props.text).toBe("Yes");
    });
  });
});

describe("Converting opacity and rotation", () => {
  it.each([[5, 0.1], [30, 0.25], [55, 0.5], [70, 0.75], [100, 1]])("maps an opacity of %i to tldraw's %d", (opacity, step) => {
    expect(shapes(rect({ opacity }))[0].opacity).toBe(step);
  });

  it("keeps the rotation", () => {
    expect(shapes(rect({ angle: 1.5 }))[0].rotation).toBe(1.5);
  });
});

describe("Converting freehand strokes", () => {
  it.each(["freedraw", "draw"])("maps the %s type to a draw shape with its points", (type) => {
    expect(shapes({ ...rect(), type, points: [[0, 0], [10, 5], [20, 0]] })[0]).toMatchObject({ type: "draw", props: { points: [{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 20, y: 0 }], isClosed: false } });
  });
});

describe("Converting lines", () => {
  const line = { ...rect(), type: "line", points: [[0, 0], [100, 0], [100, 50], [0, 0]] };
  const open = line.points.slice(0, 3);

  it("maps an open line to a straight line shape", () => {
    expect(shapes({ ...line, points: open })[0]).toMatchObject({ type: "line", props: { spline: "line" } });
  });

  it("curves a rounded open line", () => {
    expect(shapes({ ...line, points: open, roundness: { type: 2 } })[0].props.spline).toBe("cubic");
  });

  it("maps a closed filled line to a filled freehand shape", () => {
    expect(shapes({ ...line, backgroundColor: "#5c940d" })[0]).toMatchObject({ type: "draw", props: { isClosed: true, fill: "fill", color: "light-green" } });
  });
});

describe("Skipping what cannot be mapped", () => {
  it("gives null when nothing is left", () => {
    expect(elementsToShapes([image(), rect({ isDeleted: true })])).toBeNull();
  });

  it("skips a frame and keeps the rest", () => {
    expect(shapes(rect(), { ...rect(), type: "frame" })).toHaveLength(1);
  });

  describe("when a shape has too many points", () => {
    it("drops it and keeps the others", () => {
      const points = Array.from({ length: 5 }, (_, i) => [i, i]);
      expect(elementsToShapes([{ ...rect(), type: "freedraw", points }, rect()], { ...LIBRARY_LIMITS, pointsPerShape: 4 })!.shapes.map((s) => s.type)).toEqual(["geo"]);
    });
  });
});

describe("Converting hostile input", () => {
  const result = () => elementsToShapes([
    rect({ x: Number.POSITIVE_INFINITY, width: 1e300, strokeColor: 'red" onload="x', backgroundColor: "url(#a)" }),
    text({ text: "<script>x</script>", fontSize: Number.NaN }),
  ])!;

  it("emits only finite numbers", () => {
    const nonFinite: unknown[] = [];
    const walk = (value: unknown): void => {
      if (typeof value === "number") { if (!Number.isFinite(value)) nonFinite.push(value); }
      else if (value && typeof value === "object") Object.values(value).forEach(walk);
    };
    walk(result());
    expect(nonFinite).toEqual([]);
  });

  it("emits only the 13 color names", () => {
    expect(result().shapes.filter((shape) => "color" in shape.props && !names.has(shape.props.color as string))).toEqual([]);
  });

  it("keeps text as plain text, which tldraw's rich text escapes", () => {
    expect(result().shapes[1].props.text).toBe("<script>x</script>");
  });
});

describe("Converting arrows", () => {
  it("maps an arrow's end points and style", () => {
    expect(shapes(arrow())[0]).toMatchObject({ type: "arrow", x: 0, y: 0, props: { kind: "arc", start: { x: 0, y: 0 }, end: { x: 100, y: 50 }, bend: 0, arrowheadStart: "none", arrowheadEnd: "arrow", color: "red", dash: "solid", size: "m" } });
  });

  it.each([["arrow", "arrow"], ["triangle", "triangle"], ["bar", "pipe"], ["dot", "dot"], ["diamond", "none"], [null, "none"]])("maps the arrowhead %s to %s", (endArrowhead, head) => {
    expect(shapes(arrow({ endArrowhead }))[0].props.arrowheadEnd).toBe(head);
  });

  it("makes an elbow arrow when asked", () => {
    expect(shapes(arrow({ elbowed: true }))[0].props.kind).toBe("elbow");
  });

  it("bends a curved arrow", () => {
    const curved = shapes(arrow({ points: [[0, 0], [50, 30], [100, 0]], roundness: { type: 2 } }))[0];
    expect(Math.abs(curved.props.bend as number)).toBeCloseTo(30);
  });

  describe("when an arrow's bound text labels it", () => {
    const result = () => shapes(arrow({ boundElements: [{ type: "text", id: "t" }] }), text({ containerId: "a", text: "Yes" }));

    it("labels the arrow, so there is one shape", () => {
      expect(result()).toHaveLength(1);
    });

    it("gives the arrow the text", () => {
      expect(result()[0].props.text).toBe("Yes");
    });
  });
});

describe("Attaching arrow ends to shapes", () => {
  describe("when both ends are bound to shapes in the same item", () => {
    it("attaches the start and the end", () => {
      const result = elementsToShapes([rect({ id: "r1" }), rect({ id: "r2" }), arrow({ startBinding: bound("r1"), endBinding: bound("r2") })])!;
      const [a, b, c] = result.shapes;
      expect(result.bindings).toEqual([{ arrowKey: c.key, targetKey: a.key, terminal: "start" }, { arrowKey: c.key, targetKey: b.key, terminal: "end" }]);
    });
  });

  describe("when the bound shapes are deleted, unmappable, text or missing", () => {
    it("leaves every end free", () => {
      const result = elementsToShapes([rect({ id: "r1", isDeleted: true }), rect({ id: "r2", type: "image" }), rect({ id: "c", boundElements: [{ type: "text", id: "x" }] }), text({ id: "x", containerId: "c" }), arrow({ startBinding: bound("r1"), endBinding: bound("r2") }), arrow({ id: "b", startBinding: bound("x"), endBinding: bound("nope") })])!;
      expect(result.bindings).toEqual([]);
    });
  });
});

describe("Grouping shapes", () => {
  describe("when some shapes share a group and others do not", () => {
    const result = () => shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "b", groupIds: ["g"] }), rect({ id: "c" }));

    it("makes a group shape", () => {
      expect(result().some((s) => s.type === "group")).toBe(true);
    });

    it("puts the grouped shapes in it", () => {
      const group = result().find((s) => s.type === "group")!;
      expect(result().filter((s) => s.parentKey === group.key)).toHaveLength(2);
    });

    it("leaves the others at the top", () => {
      expect(result().find((s) => s.type === "geo" && s.parentKey === null)).toBeDefined();
    });
  });

  describe("when a group holds the whole item", () => {
    it("makes no group shape", () => {
      expect(shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "b", groupIds: ["g"] })).some((s) => s.type === "group")).toBe(false);
    });
  });

  describe("when a group has only one shape", () => {
    it("makes no group shape", () => {
      expect(shapes(rect({ id: "a", groupIds: ["g"] }), rect({ id: "c" })).some((s) => s.type === "group")).toBe(false);
    });
  });
});

describe("Keying shapes", () => {
  it("gives every shape a unique key", () => {
    const keys = shapes(rect({ id: "a" }), rect({ id: "b" }), arrow()).map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("Placing rotated shapes", () => {
  describe("when a rectangle is rotated a quarter turn", () => {
    const shape = () => shapes(rect({ x: 100, y: 0, width: 200, height: 100, angle: Math.PI / 2 }))[0];

    it("keeps the rotation", () => {
      expect(shape().rotation).toBeCloseTo(Math.PI / 2);
    });

    it("turns about its center, as Excalidraw does, so x moves", () => {
      expect(shape().x).toBeCloseTo(250);
    });

    it("turns about its center, as Excalidraw does, so y moves", () => {
      expect(shape().y).toBeCloseTo(-50);
    });
  });

  describe("when a shape is not rotated", () => {
    it("stays where it is", () => {
      expect(shapes(rect({ x: 7, y: 9, angle: 0 }))[0]).toMatchObject({ x: 7, y: 9, rotation: 0 });
    });
  });

  describe("when an arrow is rotated a quarter turn", () => {
    const shape = () => shapes(arrow({ points: [[0, 0], [200, 0]], angle: Math.PI / 2 }))[0];

    it("turns about the center of its points, so x moves", () => {
      expect(shape().x).toBeCloseTo(100);
    });

    it("turns about the center of its points, so y moves", () => {
      expect(shape().y).toBeCloseTo(-100);
    });
  });

  describe("when text is rotated a half turn", () => {
    // A half turn about (70, 60) sends (50, 50) to (90, 70).
    const shape = () => shapes(text({ x: 50, y: 50, width: 40, height: 20, angle: Math.PI }))[0];

    it("moves to the opposite side of its center in x", () => {
      expect(shape().x).toBeCloseTo(90);
    });

    it("moves to the opposite side of its center in y", () => {
      expect(shape().y).toBeCloseTo(70);
    });
  });
});

describe("Sizing shapes", () => {
  it("gives a shape with no size at least 1 unit of width and height, which tldraw requires", () => {
    expect(shapes(rect({ width: 0, height: 0 }))[0].props).toMatchObject({ w: 1, h: 1 });
  });

  it("uses the absolute size of a shape with a negative width", () => {
    expect(shapes(rect({ width: -40, height: 20 }))[0].props).toMatchObject({ w: 40, h: 20 });
  });
});

describe("Converting a library to shapes", () => {
  describe("when an item is drawable and another is not", () => {
    const converted = () => convertLibraryToShapes(lib([rect({ type: "diamond", strokeColor: "#c92a2a" }), text()], [image()]));

    it("counts the other as skipped", () => {
      expect(converted().skipped).toBe(1);
    });

    it("keeps one item, named by its position", () => {
      expect(converted().items.map((i) => i.name)).toEqual(["Item 1"]);
    });

    it("gives it shapes", () => {
      expect(converted().items[0].spec.shapes.length).toBeGreaterThan(0);
    });

    it("gives it a width", () => {
      expect(converted().items[0].width).toBeGreaterThan(0);
    });

    it("gives it an SVG thumbnail as a data URL", () => {
      expect(converted().items[0].thumbnail).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("draws the thumbnail in tldraw's snapped red", () => {
      expect(atob(converted().items[0].thumbnail.split(",")[1])).toContain("#e03131");
    });
  });

  describe("when nothing can be drawn", () => {
    it("says so", () => {
      expect(() => convertLibraryToShapes(lib([image()]))).toThrow("nothing that can be drawn");
    });
  });

  describe("when the text is not a library", () => {
    it("refuses it", () => {
      expect(() => convertLibraryToShapes("nope")).toThrow("Not an Excalidraw library");
    });
  });

  describe("when items are skipped", () => {
    it("keeps each remaining item's position in the library", () => {
      expect(convertLibraryToShapes(lib([rect()], [image()], [rect({ type: "diamond" })])).items.map((i) => [i.name, i.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
    });
  });
});

describe("Suggesting an import mode", () => {
  const line = { ...rect(), type: "line", points: [[0, 0], [10, 10]] };

  describe("when most shapes are diagram shapes", () => {
    it("suggests editable shapes", () => {
      expect(suggestImportMode(lib([rect(), text(), arrow(), rect({ type: "diamond" })])).mode).toBe("shapes");
    });

    it("explains that they are diagram shapes", () => {
      expect(suggestImportMode(lib([rect()])).reason).toContain("diagram shapes");
    });
  });

  describe("when most shapes are line art", () => {
    it("suggests pictures", () => {
      expect(suggestImportMode(lib([line, line, line, rect()])).mode).toBe("pictures");
    });

    it("explains that it is line art", () => {
      expect(suggestImportMode(lib([line])).reason).toContain("line art");
    });
  });

  describe("when exactly half are line art", () => {
    it("suggests pictures, since half is not more than half", () => {
      expect(suggestImportMode(lib([rect(), line])).mode).toBe("pictures");
    });
  });

  describe("when a deleted shape is in the library", () => {
    it("ignores it", () => {
      expect(suggestImportMode(lib([rect({ isDeleted: true }), rect(), text()])).mode).toBe("shapes");
    });
  });
});

describe("Reading a library once", () => {
  const source = () => lib([rect()], [rect({ type: "diamond" })]);
  let parse: MockInstance<typeof JSON.parse>;

  describe("when the library has been read already", () => {
    beforeEach(() => {
      parse = vi.spyOn(JSON, "parse");
    });

    afterEach(() => {
      parse.mockRestore();
    });

    it("is returned as it is when read again", () => {
      const read = readLibraryItems(source());
      expect(readLibraryItems(read)).toBe(read);
    });

    it("is not parsed again to suggest an import mode", () => {
      const read = readLibraryItems(source());
      parse.mockClear();
      suggestImportMode(read);
      expect(parse).not.toHaveBeenCalled();
    });

    it("is not parsed again to convert it to shapes", () => {
      const read = readLibraryItems(source());
      parse.mockClear();
      convertLibraryToShapes(read);
      expect(parse).not.toHaveBeenCalled();
    });

    it("is not parsed again to convert it to pictures", () => {
      const read = readLibraryItems(source());
      parse.mockClear();
      convertExcalidrawLibrary(read);
      expect(parse).not.toHaveBeenCalled();
    });
  });

  describe("when it is converted from an already-read library", () => {
    it("gives the same pictures as converting the text", () => {
      expect(convertExcalidrawLibrary(readLibraryItems(source())).pictures).toEqual(convertExcalidrawLibrary(source()).pictures);
    });
  });
});
