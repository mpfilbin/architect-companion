// @vitest-environment jsdom
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { diagramCompletions } from "../../../src/ui/diagrams/completions";

/** Asks for completions at the end of `text`, or at the `|` in it. */
function complete(type: string, text: string, explicit = false): CompletionResult | null {
  const pos = text.includes("|") ? text.indexOf("|") : text.length;
  const doc = text.replace("|", "");
  const source = diagramCompletions(type)!;
  return source(new CompletionContext(EditorState.create({ doc }), pos, explicit)) as CompletionResult | null;
}
const labels = (result: CompletionResult | null, kind?: string) => (result?.options ?? []).filter((option) => !kind || option.type === kind).map((option) => option.label);

describe("diagramCompletions", () => {
  it("offers the names the source already uses, first, then the type's keywords, from the start of the word", () => {
    const text = "flowchart LR\n  api --> db\n  apiGateway --> api\n  ap";
    const result = complete("mermaid", text);
    expect(result?.from).toBe(text.length - 2);
    expect(labels(result, "variable").sort()).toEqual(["api", "apiGateway", "db"]);
    expect(labels(result, "keyword")).toEqual(expect.arrayContaining(["flowchart", "subgraph", "classDef", "LR"]));
    expect(result?.options.find((option) => option.label === "api")?.boost).toBe(1);
  });

  it("does not offer the word being typed, one-letter names, or keywords as names", () => {
    const result = complete("mermaid", "graph TD\n  A --> Bx\n  newNode");
    // TD and graph are Mermaid keywords: offered as keywords, not as names.
    expect(labels(result, "variable")).toEqual(["Bx"]);
  });

  it("leaves out words in comments and quoted labels", () => {
    const result = complete("mermaid", 'graph TD\n  %% secretword\n  node1["labelword here"] --> node2\n  no');
    expect(labels(result, "variable").sort()).toEqual(["node1", "node2"]);
  });

  it("offers nothing while typing in a comment or a string", () => {
    expect(complete("mermaid", "graph TD\n  %% ap")).toBeNull();
    expect(complete("mermaid", 'graph TD\n  A["ap')).toBeNull();
    expect(complete("plantuml", "@startuml\n' parti")).toBeNull();
  });

  it("waits for two characters, unless completion is asked for", () => {
    expect(complete("mermaid", "graph TD\n  a")).toBeNull();
    expect(complete("mermaid", "graph TD\n  ")).toBeNull();
    const asked = complete("mermaid", "graph TD\n  ", true);
    expect(asked?.from).toBe("graph TD\n  ".length);
    expect(labels(asked, "keyword")).toContain("subgraph");
  });

  it("uses each type's own keywords", () => {
    expect(labels(complete("plantuml", "@startuml\npart"), "keyword")).toContain("participant");
    expect(labels(complete("c4plantuml", "@startuml\nCont"), "keyword")).toEqual(expect.arrayContaining(["Container", "Rel_D"]));
    expect(labels(complete("graphviz", "digraph {\n  sub"), "keyword")).toContain("subgraph");
  });

  it("has nothing for types without keywords of their own", () => {
    for (const type of ["ditaa", "bpmn", "excalidraw", "unknown"]) expect(diagramCompletions(type), type).toBeNull();
  });
});
