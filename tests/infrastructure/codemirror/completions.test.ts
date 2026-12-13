// @vitest-environment jsdom
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { diagramCompletions } from "../../../src/infrastructure/codemirror/completions";

/** Asks for completions at the end of `text`, where the cursor is as it is typed. */
function complete(type: string, text: string, explicit = false): CompletionResult | null {
  const source = diagramCompletions(type)!;
  return source(new CompletionContext(EditorState.create({ doc: text }), text.length, explicit)) as CompletionResult | null;
}
const labels = (result: CompletionResult | null, kind?: string) => (result?.options ?? []).filter((option) => !kind || option.type === kind).map((option) => option.label);

describe("Completing diagram source", () => {
  describe("when the source already uses some names", () => {
    const text = "flowchart LR\n  api --> db\n  apiGateway --> api\n  ap";
    const result = () => complete("mermaid", text);

    it("completes from the start of the word", () => {
      expect(result()?.from).toBe(text.length - 2);
    });

    it("offers the names the source already uses", () => {
      expect(labels(result(), "variable").sort()).toEqual(["api", "apiGateway", "db"]);
    });

    it("offers the type's keywords", () => {
      expect(labels(result(), "keyword")).toEqual(expect.arrayContaining(["flowchart", "subgraph", "classDef", "LR"]));
    });

    it("ranks the names first", () => {
      expect(result()?.options.find((option) => option.label === "api")?.boost).toBe(1);
    });
  });

  describe("when a name would complete to itself or a keyword", () => {
    it("does not offer the word being typed, one-letter names, or keywords as names", () => {
      // TD and graph are Mermaid keywords: offered as keywords, not as names.
      expect(labels(complete("mermaid", "graph TD\n  A --> Bx\n  newNode"), "variable")).toEqual(["Bx"]);
    });
  });

  describe("when comments and quoted labels hold words", () => {
    it("leaves them out", () => {
      expect(labels(complete("mermaid", 'graph TD\n  %% secretword\n  node1["labelword here"] --> node2\n  no'), "variable").sort()).toEqual(["node1", "node2"]);
    });
  });

  describe("when typing in a comment or a string", () => {
    it.each([
      ["mermaid", "graph TD\n  %% ap", "a Mermaid comment"],
      ["mermaid", 'graph TD\n  A["ap', "a Mermaid label"],
      ["plantuml", "@startuml\n' parti", "a PlantUML comment"],
    ])("offers nothing in %s (%j): %s", (type, text) => {
      expect(complete(type, text)).toBeNull();
    });
  });

  describe("when little has been typed", () => {
    it("waits for two characters", () => {
      expect(complete("mermaid", "graph TD\n  a")).toBeNull();
    });

    it("offers nothing on an empty word", () => {
      expect(complete("mermaid", "graph TD\n  ")).toBeNull();
    });

    describe("and completion is asked for", () => {
      it("completes from the cursor", () => {
        expect(complete("mermaid", "graph TD\n  ", true)?.from).toBe("graph TD\n  ".length);
      });

      it("offers keywords", () => {
        expect(labels(complete("mermaid", "graph TD\n  ", true), "keyword")).toContain("subgraph");
      });
    });
  });

  describe("when the type has keywords of its own", () => {
    it.each([
      ["plantuml", "@startuml\npart", ["participant"]],
      ["c4plantuml", "@startuml\nCont", ["Container", "Rel_D"]],
      ["graphviz", "digraph {\n  sub", ["subgraph"]],
    ])("offers %s's own", (type, text, expected) => {
      expect(labels(complete(type, text), "keyword")).toEqual(expect.arrayContaining(expected));
    });
  });

  describe("when the type has no keywords of its own", () => {
    it.each(["ditaa", "bpmn", "excalidraw", "unknown"])("has nothing for %s", (type) => {
      expect(diagramCompletions(type)).toBeNull();
    });
  });
});
