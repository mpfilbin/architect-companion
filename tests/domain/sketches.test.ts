import { describe, expect, it } from "vitest";
import { SKETCH_EXTENSION, isValidSketchFileName, parseSketch, sanitizeSketchRecord, sanitizeSketchSnapshot, serializeSketch, sketchFileName, sketchTitle } from "../../src/domain/sketches";

describe("Naming sketch files", () => {
  it("uses the .tldr extension", () => {
    expect(SKETCH_EXTENSION).toBe(".tldr");
  });

  describe("when validating a file name", () => {
    it("accepts a name with the extension", () => {
      expect(isValidSketchFileName("context-sketch.tldr")).toBe(true);
    });

    it.each([".tldr", ".x.tldr", "a/b.tldr", "a\\b.tldr", "a.json", ""])("rejects %j", (name) => {
      expect(isValidSketchFileName(name)).toBe(false);
    });
  });

  describe("when titling a file", () => {
    it("capitalizes the words of the name", () => {
      expect(sketchTitle("context-sketch.tldr")).toBe("Context Sketch");
    });
  });

  describe("when building a file name", () => {
    it("adds the next free number when the name is taken", () => {
      expect(sketchFileName("Context sketch", (n) => n === "context-sketch.tldr")).toBe("context-sketch-2.tldr");
    });

    it("asks for a name when the title is blank", () => {
      expect(() => sketchFileName("   ", () => false)).toThrow("Sketch name is required");
    });
  });
});

describe("Writing a sketch", () => {
  it("uses two-space JSON and a trailing newline", () => {
    expect(serializeSketch({ a: 1 })).toBe('{\n  "a": 1\n}\n');
  });
});

describe("Reading a sketch", () => {
  describe("when the file holds the app's snapshot", () => {
    it("returns it as it is", () => {
      const app = { document: { store: {}, schema: {} }, session: {} };
      expect(parseSketch(JSON.stringify(app))).toEqual({ snapshot: app });
    });
  });

  describe("when the file holds a tldraw store snapshot", () => {
    it("returns it as it is", () => {
      const store = { store: {}, schema: { schemaVersion: 2 } };
      expect(parseSketch(JSON.stringify(store))).toEqual({ snapshot: store });
    });
  });

  describe("when the file is in the .tldr file format", () => {
    it("turns its records into a store snapshot", () => {
      const file = { tldrawFileFormatVersion: 1, schema: { schemaVersion: 2 }, records: [{ id: "page:a", typeName: "page" }] };
      expect(parseSketch(JSON.stringify(file))).toEqual({
        snapshot: { schema: { schemaVersion: 2 }, store: { "page:a": { id: "page:a", typeName: "page" } } },
      });
    });
  });

  describe("when the file is an empty object", () => {
    it("is a blank canvas", () => {
      expect(parseSketch("{}\n")).toEqual({ snapshot: null });
    });
  });

  describe("when the file is not valid JSON", () => {
    it("reports that", () => {
      expect(parseSketch("{nope")).toEqual({ snapshot: null, problem: "not valid JSON" });
    });
  });

  describe("when the JSON is not a tldraw sketch", () => {
    it.each(["[]", '{"x":1}'])("reports that %s is not a tldraw sketch", (text) => {
      expect(parseSketch(text)).toEqual({ snapshot: null, problem: "not a tldraw sketch" });
    });
  });
});

describe("Sanitizing a sketch snapshot (C-15: no network)", () => {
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

  describe("when the snapshot is in the app's document format", () => {
    const input = () => ({ document: { store: records(), schema: { schemaVersion: 2 } }, session: { version: 0 } });

    it("neutralises remote media, bookmark images and embeds, keeping the rest", () => {
      expect(sanitizeSketchSnapshot(input())).toEqual({
        document: { store: expected(), schema: { schemaVersion: 2 } },
        session: { version: 0 },
      });
    });

    it("does not change the input", () => {
      const snapshot = input();
      const before = JSON.stringify(snapshot);
      sanitizeSketchSnapshot(snapshot);
      expect(JSON.stringify(snapshot)).toBe(before);
    });
  });

  describe("when the snapshot is in tldraw's {store, schema} format", () => {
    it("neutralises the same things", () => {
      expect(sanitizeSketchSnapshot({ store: records(), schema: { schemaVersion: 2 } })).toEqual({
        store: expected(),
        schema: { schemaVersion: 2 },
      });
    });
  });

  describe("when a record has nothing to neutralise", () => {
    const clean = records();

    it("keeps an image with a data: URL intact", () => {
      expect(sanitizeSketchRecord(clean["asset:inline"])).toBe(clean["asset:inline"]);
    });

    it("keeps a bookmark with a data: URL image intact", () => {
      expect(sanitizeSketchRecord(clean["asset:bookmark-inline"])).toBe(clean["asset:bookmark-inline"]);
    });

    it("keeps an unrelated shape intact", () => {
      expect(sanitizeSketchRecord(clean["shape:geo"])).toBe(clean["shape:geo"]);
    });

    it("keeps a page intact", () => {
      expect(sanitizeSketchRecord(clean["page:p"])).toBe(clean["page:p"]);
    });

    it("keeps an embed with an empty URL intact", () => {
      const blank = { ...clean["shape:embed"], props: { ...clean["shape:embed"].props, url: "" } };
      expect(sanitizeSketchRecord(blank)).toBe(blank);
    });
  });

  describe("when the value is not a snapshot", () => {
    it.each([null, 1, "x", [], {}, { document: {} }, { store: null }])("passes %j through", (value) => {
      expect(sanitizeSketchSnapshot(value)).toEqual(value);
    });
  });
});

describe("Titling a sketch in a folder", () => {
  describe("when the sketch is in a folder", () => {
    it("takes the title from its file name alone", () => {
      expect(sketchTitle("a/context-map.tldr")).toBe("Context Map");
    });
  });
});
