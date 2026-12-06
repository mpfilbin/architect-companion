// @vitest-environment jsdom
import { mermaidStub } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KrokiClient } from "../../../src/services/kroki";
import { formatSource, validateDiagram } from "../../../src/ui/diagrams/validate-format";

afterEach(() => vi.restoreAllMocks());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
function kroki(status = 200, text = "", enabled = true) {
  const request = vi.fn(async () => ({ status, text, arrayBuffer: enc("<svg/>") }));
  return { client: new KrokiClient(() => ({ enabled, url: "https://kroki.io" }), request), request };
}

describe("validateDiagram", () => {
  it("says valid source is valid, and never changes it", async () => {
    const source = "digraph {\na\n}\n";
    expect(await validateDiagram(kroki().client, "graphviz", source)).toEqual({ tone: "green", message: "Valid.", text: source });
  });

  it("returns source Kroki rejects as it was, with the error", async () => {
    const result = await validateDiagram(kroki(400, "syntax error in line 2").client, "graphviz", "digraph {\na\n");
    expect(result).toMatchObject({ tone: "red", text: "digraph {\na\n" });
    expect(result.message).toContain("syntax error in line 2");
    expect(result.message.startsWith("Not valid:")).toBe(true);
  });

  it("does not call the source invalid when the server fails", async () => {
    const result = await validateDiagram(kroki(503, "unavailable").client, "graphviz", "digraph {\na\n}\n");
    expect(result).toEqual({ tone: "orange", message: "Not validated: unavailable", text: "digraph {\na\n}\n" });
  });

  it("sends nothing while Kroki is off", async () => {
    const off = kroki(200, "", false);
    const result = await validateDiagram(off.client, "plantuml", "@startuml\n@enduml\n");
    expect(result.tone).toBe("orange");
    expect(result.message).toContain("Kroki is off");
    expect(off.request).not.toHaveBeenCalled();
  });

  it("parses Mermaid locally", async () => {
    const off = kroki(200, "", false);
    expect((await validateDiagram(off.client, "mermaid", "graph TD\nA-->B\n")).tone).toBe("green");
    vi.spyOn(mermaidStub, "parse").mockRejectedValue(new Error("Parse error on line 2"));
    expect((await validateDiagram(off.client, "mermaid", "graph TD\nA--\n")).message).toContain("Parse error on line 2");
    expect(off.request).not.toHaveBeenCalled();
  });

  it("checks JSON and XML structure without Kroki", async () => {
    const { client } = kroki(200, "", false);
    expect((await validateDiagram(client, "excalidraw", "{")).tone).toBe("red");
    expect((await validateDiagram(client, "bpmn", "<a><b></a>")).tone).toBe("red");
  });

  it("rejects empty source", async () => {
    expect((await validateDiagram(kroki().client, "d2", "  \n")).message).toContain("empty");
  });
});

describe("formatSource", () => {
  it("lays the source out, and says so", () => {
    expect(formatSource("graphviz", "digraph {\na\n}\n")).toEqual({ tone: "green", message: "Source formatted.", text: "digraph {\n  a\n}\n" });
  });

  it("says when there is nothing to change", () => {
    expect(formatSource("graphviz", "digraph {\n  a\n}\n")).toEqual({ tone: "green", message: "Already formatted.", text: "digraph {\n  a\n}\n" });
  });

  it("says a type that is a drawing in characters is not reformatted, and leaves it alone", () => {
    expect(formatSource("ditaa", "+--+\n|  |\n+--+\n")).toEqual({ tone: "orange", message: "This diagram type is not reformatted.", text: "+--+\n|  |\n+--+\n" });
  });

  it("formats source that is not valid, since it needs no check", () => {
    const result = formatSource("graphviz", "digraph {\na\n");
    expect(result.tone).toBe("green");
    expect(result.text.startsWith("digraph {")).toBe(true);
  });

  it("leaves JSON that cannot be read as it was", () => {
    expect(formatSource("excalidraw", "{")).toMatchObject({ message: "Already formatted.", text: "{" });
  });

  it("re-serializes JSON", () => {
    expect(formatSource("excalidraw", '{"a":1}').text).toBe('{\n  "a": 1\n}\n');
  });
});
