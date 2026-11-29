import { describe, expect, it } from "vitest";
import {
  SKETCH_EXTENSION, isValidSketchFileName, parseSketch, serializeSketch, sketchFileName, sketchTitle,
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
