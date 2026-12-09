import { describe, expect, it } from "vitest";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, readLibraryItems } from "../../src/domain/excalidraw-library";

const rect = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: "#ff9900", backgroundColor: "#ffd8a8", fillStyle: "solid",
  strokeWidth: 2, strokeStyle: "solid", roughness: 0, opacity: 100, roundness: null, groupIds: [], boundElements: null, isDeleted: false, ...over });
const v2 = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: items.map((elements, i) => ({ id: `i${i}`, status: "published", elements })) });
const text = (value: string, over = {}) => ({ ...rect(), id: "t", type: "text", text: value, fontSize: 20, fontFamily: 2, textAlign: "left", containerId: null, ...over });
const line = (over = {}) => ({ ...rect(), id: "l", type: "line", points: [[0, 0], [100, 0], [100, 50], [0, 0]], ...over });
const picture = (...els: unknown[]) => convertExcalidrawLibrary(v2(els)).pictures[0].svg;
const heads = (svg: string) => (svg.match(/<path/g) ?? []).length;

describe("Converting an Excalidraw library", () => {
  describe("when the library is version 2", () => {
    it("reads each item's name", () => {
      const named = JSON.parse(v2([rect()]));
      named.libraryItems[0].name = "Lambda";
      expect(convertExcalidrawLibrary(JSON.stringify(named)).pictures.map((p) => p.name)).toEqual(["Lambda"]);
    });
  });

  describe("when the library is version 1", () => {
    it("names the items Item N", () => {
      const v1 = JSON.stringify({ type: "excalidrawlib", version: 1, library: [[rect()], [rect()]] });
      expect(convertExcalidrawLibrary(v1).pictures.map((p) => p.name)).toEqual(["Item 1", "Item 2"]);
    });
  });

  describe("when the file is not a library", () => {
    it.each(["nope", "{}"])("refuses %j, saying it is not an Excalidraw library", (file) => {
      expect(() => convertExcalidrawLibrary(file)).toThrow("Not an Excalidraw library");
    });
  });

  describe("when the library has nothing that can be drawn", () => {
    it("says so", () => {
      expect(() => convertExcalidrawLibrary(v2(), LIBRARY_LIMITS)).toThrow("nothing that can be drawn");
    });
  });

  describe("when the file is over the size limit", () => {
    it("says it is too large", () => {
      expect(() => convertExcalidrawLibrary(v2([rect()]), { ...LIBRARY_LIMITS, fileBytes: 10 })).toThrow("too large");
    });
  });

  describe("when some items have nothing drawable", () => {
    const result = () => convertExcalidrawLibrary(v2([rect()], [{ ...rect(), type: "image" }], [rect({ isDeleted: true })]));

    it("keeps the item that can be drawn", () => {
      expect(result().pictures).toHaveLength(1);
    });

    it("counts the others as skipped", () => {
      expect(result().skipped).toBe(2);
    });
  });

  describe("when there are more items than the limit", () => {
    it("skips the extra ones and counts them", () => {
      expect(convertExcalidrawLibrary(v2([rect()], [rect()]), { ...LIBRARY_LIMITS, items: 1 })).toMatchObject({ skipped: 1 });
    });
  });

  describe("when an item has more shapes than the limit", () => {
    const crowded = () => convertExcalidrawLibrary(v2([rect(), rect(), rect()], [rect()]), { ...LIBRARY_LIMITS, shapesPerItem: 2 });

    it("keeps the other items", () => {
      expect(crowded().pictures).toHaveLength(1);
    });

    it("counts it as skipped", () => {
      expect(crowded().skipped).toBe(1);
    });
  });

  describe("when an item's picture would be over the picture limit", () => {
    const result = () => {
      const small = convertExcalidrawLibrary(v2([rect()])).pictures[0].svg.length;
      return convertExcalidrawLibrary(v2([rect()], Array.from({ length: 10 }, () => rect())), { ...LIBRARY_LIMITS, pictureBytes: small + 50 });
    };

    it("keeps the small one", () => {
      expect(result().pictures).toHaveLength(1);
    });

    it("skips the large one", () => {
      expect(result().skipped).toBe(1);
    });
  });

  describe("when text has characters of two bytes", () => {
    // Same number of characters, but 10 of them take two bytes: the picture is 10 bytes longer than the plain one.
    const result = () => {
      const plain = convertExcalidrawLibrary(v2([text("a".repeat(10))])).pictures[0].svg.length;
      return convertExcalidrawLibrary(v2([text("é".repeat(10))], [rect()]), { ...LIBRARY_LIMITS, pictureBytes: plain + 5 });
    };

    it("measures the picture limit in bytes, not characters, so the item is skipped", () => {
      expect(result().skipped).toBe(1);
    });

    it("keeps the item that fits", () => {
      expect(result().pictures).toHaveLength(1);
    });
  });
});

describe("Drawing a rectangle", () => {
  const drawn = () => convertExcalidrawLibrary(v2([rect({ roundness: { type: 3 } })])).pictures[0];

  it("is an SVG with a viewBox", () => {
    expect(drawn().svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="/);
  });

  it("uses its stroke color", () => {
    expect(drawn().svg).toContain('stroke="#ff9900"');
  });

  it("uses its fill color", () => {
    expect(drawn().svg).toContain('fill="#ffd8a8"');
  });

  it("rounds its corners when it is round", () => {
    expect(drawn().svg).toMatch(/rx="[1-9]/);
  });

  it("is sized to its bounds, widened a little by the stroke", () => {
    expect([drawn().width >= 100, drawn().width < 110]).toEqual([true, true]);
  });

  it("is as tall as its bounds, plus the stroke", () => {
    expect([drawn().height >= 50, drawn().height < 60]).toEqual([true, true]);
  });
});

describe("Drawing ellipses, diamonds and text", () => {
  const svg = () => picture(rect({ type: "ellipse", backgroundColor: "transparent" }), rect({ type: "diamond" }), text("Line one\nLine two"));

  it("draws an ellipse", () => {
    expect(svg()).toContain("<ellipse");
  });

  it("draws a diamond with its fill", () => {
    expect(svg()).toMatch(/<(polygon|path)[^>]*#ffd8a8/);
  });

  it("gives a transparent background no fill", () => {
    expect(svg()).toContain('fill="none"');
  });

  it("draws each line of text", () => {
    expect([svg().includes("Line one"), svg().includes("Line two")]).toEqual([true, true]);
  });

  it("uses a sans-serif font for font family 2", () => {
    expect(svg()).toContain("sans-serif");
  });
});

describe("Keeping hostile input out of the SVG", () => {
  const converted = () => {
    const hostile = rect({ strokeColor: 'red" onload="x', backgroundColor: "url(#a)" });
    const huge = v2([hostile, text("<script>alert(1)</script>", { fontFamily: 1 }), rect({ x: 0 })]).replace('"x":0', '"x":1e999');
    return convertExcalidrawLibrary(huge).pictures[0];
  };

  it("puts no attribute, URL, script or non-finite number from the file into the SVG", () => {
    expect(converted().svg).not.toMatch(/onload|url\(|<script|Infinity|NaN/);
  });

  it("escapes text", () => {
    expect(converted().svg).toContain("&lt;script&gt;");
  });

  it("gives the picture a finite size", () => {
    expect(Number.isFinite(converted().width) && Number.isFinite(converted().height)).toBe(true);
  });
});

describe("Drawing lines, arrows and freehand strokes", () => {
  describe("when a line is closed", () => {
    it("fills it", () => {
      expect(picture(line())).toMatch(/<path[^>]*d="[^"]*Z[^"]*"[^>]*fill="#ffd8a8"|<path[^>]*fill="#ffd8a8"[^>]*d="[^"]*Z/);
    });
  });

  describe("when a line is open", () => {
    it("leaves it unfilled", () => {
      expect(picture(line({ points: [[0, 0], [100, 0], [100, 50]] }))).toMatch(/<path[^>]*fill="none"/);
    });
  });

  describe("when an arrow asks for an arrowhead", () => {
    const arrow = { ...line({ points: [[0, 0], [100, 0]] }), type: "arrow", startArrowhead: null };

    it("draws more paths than the same arrow without one", () => {
      expect(heads(picture({ ...arrow, endArrowhead: "arrow" }))).toBeGreaterThan(heads(picture({ ...arrow, endArrowhead: null })));
    });
  });

  describe("when a stroke is freehand", () => {
    it("draws a path", () => {
      expect(picture({ ...rect(), type: "freedraw", points: [[0, 0], [10, 5], [20, 0]] })).toContain("<path");
    });
  });

  describe("when a shape has too many points", () => {
    const svg = () => convertExcalidrawLibrary(v2([line({ points: Array.from({ length: 5 }, (_, i) => [i, i]) }), rect()]), { ...LIBRARY_LIMITS, pointsPerShape: 4 }).pictures[0].svg;

    it("drops that shape", () => {
      expect(svg()).not.toContain("<path");
    });

    it("keeps the others", () => {
      expect(svg()).toContain("<rect");
    });
  });
});

describe("Styling a drawn shape", () => {
  it("dashes a dashed stroke", () => {
    expect(picture(rect({ strokeStyle: "dashed" }))).toContain("stroke-dasharray");
  });

  it("dashes a dotted stroke", () => {
    expect(picture(rect({ strokeStyle: "dotted" }))).toContain("stroke-dasharray");
  });

  it("does not dash a solid stroke", () => {
    expect(picture(rect())).not.toContain("stroke-dasharray");
  });

  it("applies opacity", () => {
    expect(picture(rect({ opacity: 50 }))).toMatch(/opacity="0\.5"/);
  });

  it("applies rotation about the center", () => {
    expect(picture(rect({ angle: Math.PI / 2 }))).toContain('transform="rotate(90 50 25)"');
  });

  it("draws a hatched fill as the same color at 0.35 fill opacity", () => {
    expect(picture(rect({ fillStyle: "hachure" }))).toMatch(/fill="#ffd8a8"[^>]*fill-opacity="0\.35"/);
  });

  it("draws a solid fill without fill opacity", () => {
    expect(picture(rect({ fillStyle: "solid" }))).not.toContain("fill-opacity");
  });

  it("accepts a 4-digit hex color", () => {
    expect(picture(rect({ backgroundColor: "#ffff" }))).toContain('fill="#ffff"');
  });
});

describe("Drawing text bound inside a shape", () => {
  const svg = () => picture(
    rect({ boundElements: [{ type: "text", id: "t" }] }),
    { ...text("API", { textAlign: "center", containerId: "r", x: 5, y: 5, width: 30, height: 25 }) },
  );

  it("draws it once", () => {
    expect(svg().match(/API/g)).toHaveLength(1);
  });

  it("centers it", () => {
    expect(svg()).toContain('text-anchor="middle"');
  });

  it("puts it at the middle of the shape", () => {
    expect(svg()).toMatch(/<text[^>]*x="50"/);
  });
});

describe("Reading the usable items of a library", () => {
  describe("when items are named, and one has too many shapes", () => {
    const read = () => {
      const named = JSON.parse(v2([rect()], [rect()], [rect(), rect(), rect()]));
      named.libraryItems[1].name = "Lambda";
      return readLibraryItems(JSON.stringify(named), { ...LIBRARY_LIMITS, shapesPerItem: 2 });
    };

    it("lists the usable items with their names", () => {
      expect(read().items.map((i) => i.name)).toEqual(["Item 1", "Lambda"]);
    });

    it("counts the item over the limit as skipped", () => {
      expect(read().skipped).toBe(1);
    });
  });

  describe("when the text is not a library", () => {
    it("refuses it", () => {
      expect(() => readLibraryItems("nope")).toThrow("Not an Excalidraw library");
    });
  });

  describe("when items are skipped", () => {
    const file = v2([rect()], [rect(), rect(), rect()], [rect()]);
    const limits = { ...LIBRARY_LIMITS, shapesPerItem: 2 };

    it("keeps each remaining item's position in the library", () => {
      expect(readLibraryItems(file, limits).items.map((i) => i.index)).toEqual([0, 2]);
    });

    it("keeps each picture's name and position", () => {
      expect(convertExcalidrawLibrary(file, limits).pictures.map((p) => [p.name, p.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
    });
  });
});

describe("Reading legacy fields", () => {
  it("draws the legacy freehand type", () => {
    expect(picture({ ...rect(), type: "draw", points: [[0, 0], [10, 5], [20, 0]] })).toContain("<path");
  });

  it("reads legacy rounded corners", () => {
    expect(picture(rect({ roundness: undefined, strokeSharpness: "round" }))).toMatch(/rx="[1-9]/);
  });

  it("reads legacy sharp corners", () => {
    expect(picture(rect({ roundness: undefined, strokeSharpness: "sharp" }))).not.toContain("rx=");
  });
});

describe("Drawing a thumbnail with the colors tldraw will paint", () => {
  const snapped = (...els: unknown[]) => convertExcalidrawLibrary(v2(els), LIBRARY_LIMITS, { snapColors: true }).pictures[0].svg;

  describe("when the shape has a colored background", () => {
    const svg = () => snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "#5c940d" }));

    it("uses that color for the outline", () => {
      expect(svg()).toContain('stroke="#4cb05e"');
    });

    it("uses that color for the fill", () => {
      expect(svg()).toContain('fill="#4cb05e"');
    });
  });

  describe("when the shape has a white background", () => {
    const svg = () => snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "#fff" }));

    it("uses the outline's color for the outline", () => {
      expect(svg()).toContain('stroke="#e03131"');
    });

    it("fills it with tldraw's page color", () => {
      expect(svg()).toContain('fill="#fcfffe"');
    });
  });

  describe("when the shape has no background", () => {
    const svg = () => snapped(rect({ strokeColor: "#c92a2a", backgroundColor: "transparent" }));

    it("uses the outline's color for the outline", () => {
      expect(svg()).toContain('stroke="#e03131"');
    });

    it("has no fill", () => {
      expect(svg()).toContain('fill="none"');
    });
  });
});
