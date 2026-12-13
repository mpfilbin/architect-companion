import { StringStream } from "@codemirror/language";
import { describe, expect, it } from "vitest";
import { DIAGRAM_TYPES } from "../../../src/domain/catalog";
import { diagramSyntax } from "../../../src/infrastructure/codemirror/syntax";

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

describe("Highlighting diagram source", () => {
  describe("in Mermaid", () => {
    const t = () => tokens("mermaid", 'flowchart LR\n  %% a note\n  A["Web app"] -->|calls| B --> C');

    it("highlights keywords", () => {
      expect(styled(t(), "keyword")).toEqual(["flowchart", "LR"]);
    });

    it("highlights comments", () => {
      expect(styled(t(), "comment")).toEqual(["%% a note"]);
    });

    it("highlights strings", () => {
      expect(styled(t(), "string")).toEqual(['"Web app"']);
    });

    it("highlights arrows", () => {
      expect(styled(t(), "operator")).toEqual(["-->", "-->"]);
    });

    it("leaves names plain", () => {
      expect(t()).toContainEqual(["A", null]);
    });

    describe("with words and arrows that look alike", () => {
      const like = () => tokens("mermaid", "x-axis Low --> High\nA o--o B --x C");

      it("keeps a word like x-axis whole", () => {
        expect(like()[0]).toEqual(["x-axis", null]);
      });

      it("reads o-- and --x as arrows", () => {
        expect(styled(like(), "operator")).toEqual(["-->", "o--o", "--x"]);
      });
    });
  });

  describe("in PlantUML", () => {
    const t = () => tokens("plantuml", "@startuml\n' line\n/' block\nstill '/\nactor User\nUser -> API : \"calls\"\n!include x\n@enduml");

    it("highlights directives", () => {
      expect(styled(t(), "meta")).toEqual(["@startuml", "!include", "@enduml"]);
    });

    it("highlights both comment forms", () => {
      expect(styled(t(), "comment")).toEqual(["' line", "/' block", "still '/"]);
    });

    it("highlights keywords", () => {
      expect(styled(t(), "keyword")).toEqual(["actor"]);
    });

    it("highlights arrows", () => {
      expect(styled(t(), "operator")).toEqual(["->"]);
    });

    it("highlights strings", () => {
      expect(styled(t(), "string")).toEqual(['"calls"']);
    });
  });

  describe("in C4 PlantUML", () => {
    it("knows C4 macros", () => {
      expect(styled(tokens("c4plantuml", 'Person(user, "User")\nRel_D(user, web, "Uses")'), "keyword")).toEqual(["Person", "Rel_D"]);
    });
  });

  describe("in Graphviz", () => {
    const t = () => tokens("graphviz", "DiGraph G { a -> b; // edge\n}");

    it("treats keywords case-insensitively", () => {
      expect(styled(t(), "keyword")).toEqual(["DiGraph"]);
    });

    it("highlights comments", () => {
      expect(styled(t(), "comment")).toEqual(["// edge"]);
    });

    it("highlights brackets", () => {
      expect(styled(t(), "bracket")).toEqual(["{", "}"]);
    });
  });

  describe("in D2", () => {
    const t = () => tokens("d2", "my-service -> db: {shape: cylinder}");

    it("does not treat a hyphen inside a word as an arrow", () => {
      expect(t()[0]).toEqual(["my-service", null]);
    });

    it("highlights the real arrow", () => {
      expect(styled(t(), "operator")).toEqual(["->"]);
    });

    it("highlights keywords", () => {
      expect(styled(t(), "keyword")).toEqual(["shape"]);
    });
  });

  describe("in BPMN, as XML", () => {
    const t = () => tokens("bpmn", '<bpmn:task id="t1">Work</bpmn:task><!-- note -->');

    it("highlights tag names", () => {
      expect(styled(t(), "tagName")).toEqual(["<bpmn:task", ">", "</bpmn:task", ">"]);
    });

    it("highlights attribute names", () => {
      expect(styled(t(), "attributeName")).toEqual(["id"]);
    });

    it("highlights attribute values", () => {
      expect(styled(t(), "string")).toEqual(['"t1"']);
    });

    it("highlights comments", () => {
      expect(styled(t(), "comment")).toEqual(["<!--", " note -->"]);
    });
  });

  describe("in Excalidraw, as JSON", () => {
    const t = () => tokens("excalidraw", '{"type": "excalidraw", "version": 2, "x": true}');

    it("highlights property names", () => {
      expect(styled(t(), "propertyName")).toEqual(['"type"', '"version"', '"x"']);
    });

    it("highlights strings", () => {
      expect(styled(t(), "string")).toEqual(['"excalidraw"']);
    });

    it("highlights numbers", () => {
      expect(styled(t(), "number")).toEqual(["2"]);
    });

    it("highlights literals", () => {
      expect(styled(t(), "keyword")).toEqual(["true"]);
    });
  });

  describe("in ditaa", () => {
    it("leaves the source plain", () => {
      expect(diagramSyntax("ditaa")).toBeNull();
    });
  });

  describe("in every other diagram type", () => {
    it.each(DIAGRAM_TYPES.filter((t) => t.id !== "ditaa").map((t) => t.id))("has a syntax for %s", (id) => {
      expect(diagramSyntax(id)).not.toBeNull();
    });
  });
});
