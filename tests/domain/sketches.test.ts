import { describe, expect, it } from "vitest";
import {
  SKETCH_EXTENSION, isAnySketchName, isExcalidrawSketchName, isValidSketchFileName, parseSketch, sanitizeSketchRecord,
  sanitizeSketchSnapshot, serializeSketch, sketchEngine, sketchFileName, sketchTitle, uniqueSketchBase,
} from "../../src/domain/sketches";

describe("sketch rules", () => {
  it("validates file names", () => {
    expect(SKETCH_EXTENSION).toBe(".tldr");
    expect(isValidSketchFileName("context-sketch.tldr")).toBe(true);
    for (const bad of [".tldr", ".x.tldr", "a/b.tldr", "a\\b.tldr", "a.json", ""]) {
      expect(isValidSketchFileName(bad), bad).toBe(false);
    }
  });

  it("titles and names files like diagrams", () => {
    expect(sketchTitle("context-sketch.tldr")).toBe("Context Sketch");
    const taken = new Set(["context-sketch.tldr"]);
    expect(sketchFileName("Context sketch", (n) => taken.has(n))).toBe("context-sketch-2.tldr");
    expect(() => sketchFileName("   ", () => false)).toThrow("Sketch name is required");
  });

  it("serializes with two-space JSON and a trailing newline", () => {
    expect(serializeSketch({ a: 1 })).toBe('{\n  "a": 1\n}\n');
  });

  it("parses the app's snapshot, tldraw store snapshots and the .tldr file format", () => {
    const app = { document: { store: {}, schema: {} }, session: {} };
    expect(parseSketch(JSON.stringify(app))).toEqual({ snapshot: app });
    const store = { store: {}, schema: { schemaVersion: 2 } };
    expect(parseSketch(JSON.stringify(store))).toEqual({ snapshot: store });
    const file = { tldrawFileFormatVersion: 1, schema: { schemaVersion: 2 }, records: [{ id: "page:a", typeName: "page" }] };
    expect(parseSketch(JSON.stringify(file))).toEqual({
      snapshot: { schema: { schemaVersion: 2 }, store: { "page:a": { id: "page:a", typeName: "page" } } },
    });
  });

  it("treats {} as a blank canvas and reports unreadable files", () => {
    expect(parseSketch("{}\n")).toEqual({ snapshot: null });
    expect(parseSketch("{nope")).toEqual({ snapshot: null, problem: "not valid JSON" });
    expect(parseSketch("[]")).toEqual({ snapshot: null, problem: "not a tldraw sketch" });
    expect(parseSketch('{"x":1}')).toEqual({ snapshot: null, problem: "not a tldraw sketch" });
  });
});

describe("sketch snapshot sanitiser (C-15: no network)", () => {
  const PNG = "data:image/png;base64,iVBORw0KGgo=";
  const records = () => ({
    "asset:remote": { id: "asset:remote", typeName: "asset", type: "image", props: { src: "https://example.invalid/a.png", w: 1, h: 1 }, meta: {} },
    "asset:inline": { id: "asset:inline", typeName: "asset", type: "image", props: { src: PNG, w: 1, h: 1 }, meta: {} },
    "asset:video": { id: "asset:video", typeName: "asset", type: "video", props: { src: "asset:abc", w: 1, h: 1 }, meta: {} },
    "asset:bookmark": {
      id: "asset:bookmark", typeName: "asset", type: "bookmark",
      props: { src: "https://example.invalid/", title: "T", description: "D", image: "https://example.invalid/og.png", favicon: "//example.invalid/f.ico" },
      meta: {},
    },
    "asset:bookmark-inline": {
      id: "asset:bookmark-inline", typeName: "asset", type: "bookmark",
      props: { src: null, title: "", description: "", image: PNG, favicon: "" }, meta: {},
    },
    "shape:embed": { id: "shape:embed", typeName: "shape", type: "embed", x: 5, props: { url: "https://www.youtube.com/watch?v=x", w: 9, h: 9 }, meta: {} },
    "shape:geo": { id: "shape:geo", typeName: "shape", type: "geo", x: 1, props: { w: 2, h: 3, url: "https://example.invalid/" }, meta: {} },
    "page:p": { id: "page:p", typeName: "page", name: "Page 1" },
  });

  const expected = () => {
    const r = records();
    r["asset:remote"].props.src = null as unknown as string;
    r["asset:video"].props.src = null as unknown as string;
    r["asset:bookmark"].props.image = "";
    r["asset:bookmark"].props.favicon = "";
    r["shape:embed"].props.url = "";
    return r;
  };

  it("neutralises remote media, bookmark images and embeds in the app's document format", () => {
    const input = { document: { store: records(), schema: { schemaVersion: 2 } }, session: { version: 0 } };
    const before = JSON.stringify(input);
    expect(sanitizeSketchSnapshot(input)).toEqual({
      document: { store: expected(), schema: { schemaVersion: 2 } },
      session: { version: 0 },
    });
    expect(JSON.stringify(input)).toBe(before); // the input is not mutated
  });

  it("does the same for tldraw's {store, schema} format", () => {
    expect(sanitizeSketchSnapshot({ store: records(), schema: { schemaVersion: 2 } })).toEqual({
      store: expected(),
      schema: { schemaVersion: 2 },
    });
  });

  it("keeps data: URLs, empty values and unrelated records intact", () => {
    const clean = records();
    expect(sanitizeSketchRecord(clean["asset:inline"])).toBe(clean["asset:inline"]);
    expect(sanitizeSketchRecord(clean["asset:bookmark-inline"])).toBe(clean["asset:bookmark-inline"]);
    expect(sanitizeSketchRecord(clean["shape:geo"])).toBe(clean["shape:geo"]);
    expect(sanitizeSketchRecord(clean["page:p"])).toBe(clean["page:p"]);
    const blank = { ...clean["shape:embed"], props: { ...clean["shape:embed"].props, url: "" } };
    expect(sanitizeSketchRecord(blank)).toBe(blank);
  });

  it("passes through values that are not snapshots", () => {
    for (const value of [null, 1, "x", [], {}, { document: {} }, { store: null }]) {
      expect(sanitizeSketchSnapshot(value)).toEqual(value);
    }
  });
});

describe("sketch engines", () => {
  it("recognises Excalidraw drawings by name, safely", () => {
    expect(isExcalidrawSketchName("map.excalidraw.md")).toBe(true);
    expect(isExcalidrawSketchName("map.excalidraw")).toBe(true);
    expect(isExcalidrawSketchName(".excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName(".hidden.excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName("a/b.excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName("notes.md")).toBe(false);
    expect(isExcalidrawSketchName("board.tldr")).toBe(false);
  });

  it("accepts either engine and reports which", () => {
    expect(isAnySketchName("board.tldr")).toBe(true);
    expect(isAnySketchName("map.excalidraw.md")).toBe(true);
    expect(isAnySketchName("readme.md")).toBe(false);
    expect(sketchEngine("board.tldr")).toBe("tldraw");
    expect(sketchEngine("map.excalidraw.md")).toBe("excalidraw");
    expect(sketchEngine("map.excalidraw")).toBe("excalidraw");
  });

  it("titles Excalidraw drawings without their extension", () => {
    expect(sketchTitle("context-map.excalidraw.md")).toBe("Context Map");
    expect(sketchTitle("context-map.excalidraw")).toBe("Context Map");
    expect(sketchTitle("Drawing 2026-11-29 10.15.excalidraw.md")).toBe("Drawing 2026-11-29 10.15");
    expect(sketchTitle("new-board.tldr")).toBe("New Board");
  });

  it("picks a base name free across every sketch extension", () => {
    const files = new Set(["context-map.tldr", "context-map-2.excalidraw.md", "context-map-3.excalidraw"]);
    expect(uniqueSketchBase("Context map", (name) => files.has(name))).toBe("context-map-4");
    expect(uniqueSketchBase("Fresh", () => false)).toBe("fresh");
    expect(() => uniqueSketchBase("   ", () => false)).toThrow("Sketch name is required");
  });
});
