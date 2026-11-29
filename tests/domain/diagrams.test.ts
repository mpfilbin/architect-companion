import { describe, expect, it } from "vitest";
import {
  DIAGRAM_TYPE_EXTENSIONS, diagramExtension, diagramFileName, diagramTitle, diagramTypeForFile, isDiagramType,
  isValidDiagramFileName, withTrailingNewline,
} from "../../src/domain/diagrams";
import { DIAGRAM_TYPES } from "../../src/domain/catalog";

describe("diagram rules", () => {
  it("maps every catalog diagram type to the app's extension", () => {
    expect(DIAGRAM_TYPE_EXTENSIONS).toEqual({
      plantuml: ".puml", c4plantuml: ".c4", mermaid: ".mmd", graphviz: ".dot", d2: ".d2", structurizr: ".dsl",
      bpmn: ".bpmn", excalidraw: ".excalidraw", ditaa: ".ditaa", blockdiag: ".diag", erd: ".erd",
    });
    for (const type of DIAGRAM_TYPES) expect(isDiagramType(type.id), type.id).toBe(true);
    expect(isDiagramType("svg")).toBe(false);
  });

  it("derives type and extension both ways", () => {
    expect(diagramTypeForFile("checkout-flow.mmd")).toBe("mermaid");
    expect(diagramTypeForFile("context.c4")).toBe("c4plantuml");
    expect(diagramTypeForFile("notes.txt")).toBeNull();
    expect(diagramExtension("graphviz")).toBe(".dot");
    expect(() => diagramExtension("nope")).toThrow("Choose a supported diagram type");
  });

  it("titles files like the app", () => {
    expect(diagramTitle("checkout-flow.mmd")).toBe("Checkout Flow");
    expect(diagramTitle("context-2.puml")).toBe("Context 2");
  });

  it("validates file names", () => {
    expect(isValidDiagramFileName("a.puml")).toBe(true);
    for (const bad of ["a.txt", ".puml", ".hidden.puml", "x/a.puml", "x\\a.puml", ""]) {
      expect(isValidDiagramFileName(bad), bad).toBe(false);
    }
  });

  it("builds a file name with collision suffixing", () => {
    const taken = new Set(["checkout-flow.mmd", "checkout-flow-2.mmd"]);
    expect(diagramFileName("Checkout flow", "mermaid", (n) => taken.has(n))).toBe("checkout-flow-3.mmd");
    expect(diagramFileName("Checkout flow", "plantuml", (n) => taken.has(n))).toBe("checkout-flow.puml");
    expect(() => diagramFileName("  ", "mermaid", () => false)).toThrow("Diagram name is required");
  });

  it("ensures a trailing newline", () => {
    expect(withTrailingNewline("a")).toBe("a\n");
    expect(withTrailingNewline("a\n")).toBe("a\n");
    expect(withTrailingNewline("")).toBe("\n");
  });
});
