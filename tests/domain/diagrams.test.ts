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
    expect(diagramTitle("context.v2.puml")).toBe("Context.v2");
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
  });

  it("offers the UML and data diagram kinds in PlantUML and Mermaid", () => {
    const labels = (type: string) => startersFor(type).map((s) => s.label);
    expect(labels("plantuml")).toEqual([
      "Logical / component", "Physical / deployment", "Class", "Object", "Entity-relationship", "Use case",
      "Activity", "State", "Sequence", "Timing", "Blank",
    ]);
    expect(labels("mermaid")).toEqual(["Sequence", "Flowchart", "Class", "Entity-relationship", "State", "Blank"]);
  });

  it("gives every starter a unique id, and PlantUML starters their wrapper", () => {
    const ids = DIAGRAM_STARTERS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain(BLANK_STARTER_ID);
    for (const starter of DIAGRAM_STARTERS.filter((s) => s.type === "plantuml")) {
      expect(starter.source, starter.id).toMatch(/^@startuml\n/);
      expect(starter.source.trimEnd(), starter.id).toMatch(/@enduml$/);
    }
    const mermaid = Object.fromEntries(startersFor("mermaid").map((s) => [s.label, s.source.split("\n")[0]]));
    expect(mermaid).toMatchObject({ Class: "classDiagram", "Entity-relationship": "erDiagram", State: "stateDiagram-v2" });
  });

  it("offers a starter for each C4 view, each with its view's include", () => {
    const c4 = startersFor("c4plantuml").filter((s) => s.id !== BLANK_STARTER_ID);
    expect(c4.map((s) => [s.id, s.label])).toEqual([
      ["c4", "System context"],
      ["c4-container", "Container"],
      ["c4-component", "Component"],
      ["c4-dynamic", "Dynamic"],
      ["c4-deployment", "Deployment"],
    ]);
    const includes = ["C4_Context", "C4_Container", "C4_Component", "C4_Dynamic", "C4_Deployment"];
    c4.forEach((starter, i) => {
      expect(starter.source, starter.id).toMatch(/^@startuml\n/);
      expect(starter.source, starter.id).toContain(`!include <C4/${includes[i]}>`);
      expect(starter.source.trimEnd(), starter.id).toMatch(/@enduml$/);
    });
  });

  it("gives Blank the smallest skeleton that still renders", () => {
    const blank = (type: string) => startersFor(type).at(-1)!.source;
    expect(blank("plantuml")).toBe("@startuml\ntitle Diagram\n@enduml\n");
    expect(blank("c4plantuml")).toBe("@startuml\n!include <C4/C4_Context>\n\n@enduml\n");
    expect(blank("mermaid")).toBe("flowchart LR\n");
    expect(blank("graphviz")).toBe("digraph G {\n}\n");
    expect(blank("blockdiag")).toBe("blockdiag {\n}\n");
    // Kroki rejects an empty body. ERD renders a comment alone; D2 returns an empty SVG for one, and ditaa has no
    // comments, so both start with a single shape. Structurizr needs a view, and so a system to show.
    expect(blank("erd")).toBe("# Start here\n");
    expect(blank("d2")).toBe("Start here\n");
    expect(blank("ditaa")).toContain("| Start here |");
    expect(blank("structurizr")).toContain('softwareSystem "System"');
    expect(blank("structurizr")).toContain("systemContext system");
    for (const { id } of DIAGRAM_SYNTAXES) expect(blank(id).trim(), id).not.toBe("");
  });

  it("gives every BPMN source the layout section bpmn-js needs to draw it", () => {
    for (const starter of startersFor("bpmn")) {
      expect(starter.source, starter.id).toContain("<bpmndi:BPMNDiagram");
      expect(starter.source, starter.id).toContain('xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"');
    }
  });

  it("offers nothing for a type the dialog does not offer", () => {
    expect(startersFor("excalidraw")).toEqual([]);
    expect(startersFor("svg")).toEqual([]);
  });
});
