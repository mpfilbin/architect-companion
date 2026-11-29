import { StringStream } from "@codemirror/language";
import { describe, expect, it } from "vitest";
import { DIAGRAM_TYPES } from "../../../src/domain/catalog";
import { diagramSyntax } from "../../../src/ui/diagrams/syntax";

/** Runs a parser over the lines and returns the non-blank [text, token] pairs. */
function tokens(type: string, source: string): [string, string | null][] {
  const parser = diagramSyntax(type)!;
  const state = parser.startState!(2);
  const out: [string, string | null][] = [];
  for (const line of source.split("\n")) {
    const stream = new StringStream(line, 2, 2);
    while (!stream.eol()) {
      const style = parser.token(stream, state);
      const text = stream.current();
      if (text.trim()) out.push([text, style]);
      stream.start = stream.pos;
    }
  }
  return out;
}

const styled = (pairs: [string, string | null][], style: string) => pairs.filter(([, s]) => s === style).map(([t]) => t);

describe("diagramSyntax", () => {
  it("highlights Mermaid keywords, arrows, strings and comments", () => {
    const t = tokens("mermaid", 'flowchart LR\n  %% a note\n  A["Web app"] -->|calls| B --> C');
    expect(styled(t, "keyword")).toEqual(["flowchart", "LR"]);
    expect(styled(t, "comment")).toEqual(["%% a note"]);
    expect(styled(t, "string")).toEqual(['"Web app"']);
    expect(styled(t, "operator")).toEqual(["-->", "-->"]);
    expect(t).toContainEqual(["A", null]);
  });

  it("highlights PlantUML directives, keywords and both comment forms", () => {
    const t = tokens("plantuml", "@startuml\n' line\n/' block\nstill '/\nactor User\nUser -> API : \"calls\"\n!include x\n@enduml");
    expect(styled(t, "meta")).toEqual(["@startuml", "!include", "@enduml"]);
    expect(styled(t, "comment")).toEqual(["' line", "/' block", "still '/"]);
    expect(styled(t, "keyword")).toEqual(["actor"]);
    expect(styled(t, "operator")).toEqual(["->"]);
    expect(styled(t, "string")).toEqual(['"calls"']);
  });

  it("knows C4 macros in C4 PlantUML", () => {
    const t = tokens("c4plantuml", 'Person(user, "User")\nRel_D(user, web, "Uses")');
    expect(styled(t, "keyword")).toEqual(["Person", "Rel_D"]);
  });

  it("treats Graphviz keywords case-insensitively", () => {
    const t = tokens("graphviz", "DiGraph G { a -> b; // edge\n}");
    expect(styled(t, "keyword")).toEqual(["DiGraph"]);
    expect(styled(t, "comment")).toEqual(["// edge"]);
    expect(styled(t, "bracket")).toEqual(["{", "}"]);
  });

  it("does not treat a hyphen inside a word as an arrow", () => {
    const t = tokens("d2", "my-service -> db: {shape: cylinder}");
    expect(t[0]).toEqual(["my-service", null]);
    expect(styled(t, "operator")).toEqual(["->"]);
    expect(styled(t, "keyword")).toEqual(["shape"]);
  });

  it("keeps words like x-axis whole but reads o-- and --x as arrows", () => {
    const t = tokens("mermaid", "x-axis Low --> High\nA o--o B --x C");
    expect(t[0]).toEqual(["x-axis", null]);
    expect(styled(t, "operator")).toEqual(["-->", "o--o", "--x"]);
  });

  it("highlights BPMN as XML and Excalidraw as JSON", () => {
    const xml = tokens("bpmn", '<bpmn:task id="t1">Work</bpmn:task><!-- note -->');
    expect(styled(xml, "tagName")).toEqual(["<bpmn:task", ">", "</bpmn:task", ">"]);
    expect(styled(xml, "attributeName")).toEqual(["id"]);
    expect(styled(xml, "string")).toEqual(['"t1"']);
    expect(styled(xml, "comment")).toEqual(["<!--", " note -->"]);
    const json = tokens("excalidraw", '{"type": "excalidraw", "version": 2, "x": true}');
    expect(styled(json, "propertyName")).toEqual(['"type"', '"version"', '"x"']);
    expect(styled(json, "string")).toEqual(['"excalidraw"']);
    expect(styled(json, "number")).toEqual(["2"]);
    expect(styled(json, "keyword")).toEqual(["true"]);
  });

  it("leaves ditaa plain and covers every other diagram type", () => {
    expect(diagramSyntax("ditaa")).toBeNull();
    for (const { id } of DIAGRAM_TYPES.filter((t) => t.id !== "ditaa")) expect(diagramSyntax(id), id).not.toBeNull();
  });
});
