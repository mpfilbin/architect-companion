import { describe, expect, it } from "vitest";
import { DIAGRAM_TYPE_EXTENSIONS, diagramExtension, diagramFileName, diagramTitle, diagramTypeForFile, isDiagramType, isValidDiagramFileName, withTrailingNewline, isValidDiagramPath } from "../../src/domain/diagrams";
import { BLANK_STARTER_ID, DIAGRAM_STARTERS, DIAGRAM_SYNTAXES, DIAGRAM_TYPES, startersFor } from "../../src/domain/catalog";

describe("Mapping diagram types to extensions", () => {
  it("gives every catalog diagram type the app's extension", () => {
    expect(DIAGRAM_TYPE_EXTENSIONS).toEqual({
      plantuml: ".puml", c4plantuml: ".c4", mermaid: ".mmd", graphviz: ".dot", d2: ".d2", structurizr: ".dsl",
      bpmn: ".bpmn", excalidraw: ".excalidraw", ditaa: ".ditaa", blockdiag: ".diag", erd: ".erd",
    });
  });

  it.each(DIAGRAM_TYPES.map((type) => type.id))("recognizes %s as a diagram type", (id) => {
    expect(isDiagramType(id)).toBe(true);
  });

  it("does not recognize svg as a diagram type", () => {
    expect(isDiagramType("svg")).toBe(false);
  });

  describe("when finding the type of a file", () => {
    it("finds Mermaid from .mmd", () => {
      expect(diagramTypeForFile("checkout-flow.mmd")).toBe("mermaid");
    });

    it("finds C4 PlantUML from .c4", () => {
      expect(diagramTypeForFile("context.c4")).toBe("c4plantuml");
    });

    it("finds nothing for another extension", () => {
      expect(diagramTypeForFile("notes.txt")).toBeNull();
    });
  });

  describe("when finding the extension of a type", () => {
    it("finds .dot for Graphviz", () => {
      expect(diagramExtension("graphviz")).toBe(".dot");
    });

    it("asks for a supported type when it is unknown", () => {
      expect(() => diagramExtension("nope")).toThrow("Choose a supported diagram type");
    });
  });
});

describe("Titling a diagram file", () => {
  it("capitalizes the words of the name", () => {
    expect(diagramTitle("checkout-flow.mmd")).toBe("Checkout Flow");
  });

  it("keeps a dot inside the name", () => {
    expect(diagramTitle("context.v2.puml")).toBe("Context.v2");
  });

  it("keeps a trailing number as a word", () => {
    expect(diagramTitle("context-2.puml")).toBe("Context 2");
  });
});

describe("Validating a diagram file name", () => {
  it("accepts a name with a diagram extension", () => {
    expect(isValidDiagramFileName("a.puml")).toBe(true);
  });

  it.each(["a.txt", ".puml", ".hidden.puml", "x/a.puml", "x\\a.puml", ""])("rejects %j", (name) => {
    expect(isValidDiagramFileName(name)).toBe(false);
  });
});

describe("Building a diagram file name", () => {
  const taken = (names: string[]) => (name: string) => names.includes(name);

  describe("when the name is taken", () => {
    it("adds the next free number", () => {
      expect(diagramFileName("Checkout flow", "mermaid", taken(["checkout-flow.mmd", "checkout-flow-2.mmd"]))).toBe("checkout-flow-3.mmd");
    });
  });

  describe("when the name is free for this type", () => {
    it("uses it as it is", () => {
      expect(diagramFileName("Checkout flow", "plantuml", taken(["checkout-flow.mmd", "checkout-flow-2.mmd"]))).toBe("checkout-flow.puml");
    });
  });

  describe("when the title is blank", () => {
    it("asks for a name", () => {
      expect(() => diagramFileName("  ", "mermaid", () => false)).toThrow("Diagram name is required");
    });
  });
});

describe("Ending a source with a newline", () => {
  it("adds one when missing", () => {
    expect(withTrailingNewline("a")).toBe("a\n");
  });

  it("keeps one that is there", () => {
    expect(withTrailingNewline("a\n")).toBe("a\n");
  });

  it("makes an empty source a newline", () => {
    expect(withTrailingNewline("")).toBe("\n");
  });
});

describe("Offering diagram syntaxes", () => {
  it("offers every diagram type except Excalidraw, in catalog order", () => {
    expect(DIAGRAM_SYNTAXES.map((t) => t.id)).toEqual(DIAGRAM_TYPES.map((t) => t.id).filter((id) => id !== "excalidraw"));
  });
});

describe("Offering starters for a syntax", () => {
  describe.each(DIAGRAM_SYNTAXES.map((t) => t.id))("for %s", (id) => {
    it("offers the syntax's own starters first", () => {
      expect(startersFor(id).slice(0, -1)).toEqual(DIAGRAM_STARTERS.filter((s) => s.type === id));
    });

    it("offers Blank last", () => {
      expect(startersFor(id).at(-1)).toMatchObject({ id: BLANK_STARTER_ID, label: "Blank", type: id });
    });

    it("gives Blank a skeleton that is not empty", () => {
      expect(startersFor(id).at(-1)!.source.trim()).not.toBe("");
    });
  });

  describe("for PlantUML", () => {
    it("offers the UML and data diagram kinds", () => {
      expect(startersFor("plantuml").map((s) => s.label)).toEqual([
        "Logical / component", "Physical / deployment", "Class", "Object", "Entity-relationship", "Use case",
        "Activity", "State", "Sequence", "Timing", "Blank",
      ]);
    });

    it.each(DIAGRAM_STARTERS.filter((s) => s.type === "plantuml").map((s) => [s.id, s.source] as const))("wraps the %s starter in @startuml and @enduml", (_id, source) => {
      expect(source).toMatch(/^@startuml\n[\s\S]*@enduml\n?$/);
    });
  });

  describe("for Mermaid", () => {
    const first = (label: string) => startersFor("mermaid").find((s) => s.label === label)!.source.split("\n")[0];

    it("offers the UML and data diagram kinds", () => {
      expect(startersFor("mermaid").map((s) => s.label)).toEqual(["Sequence", "Flowchart", "Class", "Entity-relationship", "State", "Blank"]);
    });

    it.each([["Class", "classDiagram"], ["Entity-relationship", "erDiagram"], ["State", "stateDiagram-v2"]])("starts the %s starter with %s", (label, line) => {
      expect(first(label)).toBe(line);
    });
  });

  describe("for C4 PlantUML", () => {
    const c4 = () => startersFor("c4plantuml").filter((s) => s.id !== BLANK_STARTER_ID);

    it("offers a starter for each C4 view", () => {
      expect(c4().map((s) => [s.id, s.label])).toEqual([
        ["c4", "System context"],
        ["c4-container", "Container"],
        ["c4-component", "Component"],
        ["c4-dynamic", "Dynamic"],
        ["c4-deployment", "Deployment"],
      ]);
    });

    it.each([
      ["c4", "C4_Context"],
      ["c4-container", "C4_Container"],
      ["c4-component", "C4_Component"],
      ["c4-dynamic", "C4_Dynamic"],
      ["c4-deployment", "C4_Deployment"],
    ])("includes the view's library in the %s starter: %s", (id, include) => {
      expect(c4().find((s) => s.id === id)!.source).toContain(`!include <C4/${include}>`);
    });

    it.each(["c4", "c4-container", "c4-component", "c4-dynamic", "c4-deployment"])("wraps the %s starter in @startuml and @enduml", (id) => {
      expect(c4().find((s) => s.id === id)!.source).toMatch(/^@startuml\n[\s\S]*@enduml\n?$/);
    });
  });

  describe("for BPMN", () => {
    it.each(startersFor("bpmn").map((s) => [s.id, s.source] as const))("gives the %s source the layout section bpmn-js needs", (_id, source) => {
      expect(source).toContain("<bpmndi:BPMNDiagram");
    });

    it.each(startersFor("bpmn").map((s) => [s.id, s.source] as const))("declares the diagram interchange namespace in the %s source", (_id, source) => {
      expect(source).toContain('xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"');
    });
  });

  describe("for a type the dialog does not offer", () => {
    it.each(["excalidraw", "svg"])("offers nothing for %s", (type) => {
      expect(startersFor(type)).toEqual([]);
    });
  });
});

describe("Choosing starter ids", () => {
  it("gives every starter a unique id", () => {
    const ids = DIAGRAM_STARTERS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps the blank id for the Blank starters", () => {
    expect(DIAGRAM_STARTERS.map((s) => s.id)).not.toContain(BLANK_STARTER_ID);
  });
});

describe("Giving Blank the smallest skeleton that still renders", () => {
  const blank = (type: string) => startersFor(type).at(-1)!.source;

  it.each([
    ["plantuml", "@startuml\ntitle Diagram\n@enduml\n"],
    ["c4plantuml", "@startuml\n!include <C4/C4_Context>\n\n@enduml\n"],
    ["mermaid", "flowchart LR\n"],
    ["graphviz", "digraph G {\n}\n"],
    ["blockdiag", "blockdiag {\n}\n"],
    // Kroki rejects an empty body. ERD renders a comment alone, and D2 returns an empty SVG for one.
    ["erd", "# Start here\n"],
    ["d2", "Start here\n"],
  ])("is exact for %s", (type, source) => {
    expect(blank(type)).toBe(source);
  });

  it("starts ditaa with a single shape, since it has no comments", () => {
    expect(blank("ditaa")).toContain("| Start here |");
  });

  it("starts Structurizr with a system, since it needs a view", () => {
    expect(blank("structurizr")).toContain('softwareSystem "System"');
  });

  it("shows that system in a system context view", () => {
    expect(blank("structurizr")).toContain("systemContext system");
  });
});

describe("Validating a diagram path", () => {
  it("accepts a file in a folder", () => {
    expect(isValidDiagramPath("Payments/context.puml")).toBe(true);
  });

  it("rejects a file in the top-level exports folder", () => {
    expect(isValidDiagramPath("exports/context.puml")).toBe(false);
  });

  it("rejects a path that leaves the project", () => {
    expect(isValidDiagramPath("../context.puml")).toBe(false);
  });
});
