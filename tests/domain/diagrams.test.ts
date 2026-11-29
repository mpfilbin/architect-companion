import { describe, expect, it } from "vitest";
import {
  DIAGRAM_TYPE_EXTENSIONS, diagramExtension, diagramFileName, diagramTitle, diagramTypeForFile, isDiagramType,
  isValidDiagramFileName, withTrailingNewline,
} from "../../src/domain/diagrams";
import { BLANK_STARTER_ID, DIAGRAM_STARTERS, DIAGRAM_SYNTAXES, DIAGRAM_TYPES, startersFor } from "../../src/domain/catalog";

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

describe("diagram syntaxes and starters", () => {
  it("offers every diagram type except Excalidraw, in catalog order", () => {
    expect(DIAGRAM_SYNTAXES.map((t) => t.id)).toEqual(DIAGRAM_TYPES.map((t) => t.id).filter((id) => id !== "excalidraw"));
  });

  it("offers each syntax's own starters first, then Blank", () => {
    for (const { id } of DIAGRAM_SYNTAXES) {
      const starters = startersFor(id);
      const own = DIAGRAM_STARTERS.filter((s) => s.type === id);
      expect(starters.slice(0, -1), id).toEqual(own);
      expect(starters.at(-1), id).toMatchObject({ id: BLANK_STARTER_ID, label: "Blank", type: id });
    }
    expect(startersFor("plantuml").map((s) => s.id)).toEqual(["logical", "deployment", BLANK_STARTER_ID]);
    expect(startersFor("mermaid").map((s) => s.id)).toEqual(["sequence", "mermaid", BLANK_STARTER_ID]);
  });

  it("gives Blank the smallest skeleton each syntax needs", () => {
    const blank = (type: string) => startersFor(type).at(-1)!.source;
    expect(blank("plantuml")).toBe("@startuml\n\n@enduml\n");
    expect(blank("c4plantuml")).toBe("@startuml\n!include <C4/C4_Context>\n\n@enduml\n");
    expect(blank("mermaid")).toBe("flowchart LR\n");
    expect(blank("graphviz")).toBe("digraph G {\n}\n");
    expect(blank("structurizr")).toBe("workspace {\n  model {\n  }\n  views {\n  }\n}\n");
    expect(blank("blockdiag")).toBe("blockdiag {\n}\n");
    expect(blank("bpmn")).toContain("<definitions");
    for (const type of ["d2", "ditaa", "erd"]) expect(blank(type), type).toBe("");
  });

  it("offers nothing for a type the dialog does not offer", () => {
    expect(startersFor("excalidraw")).toEqual([]);
    expect(startersFor("svg")).toEqual([]);
  });
});
