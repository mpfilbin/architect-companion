// @vitest-environment jsdom
import { mermaidStub } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KrokiClient } from "../../../src/services/kroki";
import { validateAndFormat } from "../../../src/ui/diagrams/validate-format";

afterEach(() => vi.restoreAllMocks());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
function kroki(status = 200, text = "", enabled = true) {
  const request = vi.fn(async () => ({ status, text, arrayBuffer: enc("<svg/>") }));
  return { client: new KrokiClient(() => ({ enabled, url: "https://kroki.io" }), request), request };
}

describe("validateAndFormat", () => {
  it("formats valid source", async () => {
    const result = await validateAndFormat(kroki().client, "graphviz", "digraph {\na\n}\n");
    expect(result).toEqual({ tone: "green", message: "Valid. Source formatted.", text: "digraph {\n  a\n}\n" });
  });

  it("leaves source Kroki rejects as it was, with the error", async () => {
    const result = await validateAndFormat(kroki(400, "syntax error in line 2").client, "graphviz", "digraph {\na\n");
    expect(result).toMatchObject({ tone: "red", text: "digraph {\na\n" });
    expect(result.message).toContain("syntax error in line 2");
  });

  it("formats but does not call the source invalid when the server fails", async () => {
    const result = await validateAndFormat(kroki(503, "unavailable").client, "graphviz", "digraph {\na\n}\n");
    expect(result).toMatchObject({ tone: "orange", message: "Source formatted. Not validated: unavailable", text: "digraph {\n  a\n}\n" });
  });

  it("sends nothing while Kroki is off", async () => {
    const off = kroki(200, "", false);
    const result = await validateAndFormat(off.client, "plantuml", "@startuml\n@enduml\n");
    expect(result.tone).toBe("orange");
    expect(result.message).toContain("Kroki is off");
    expect(off.request).not.toHaveBeenCalled();
  });

  it("parses Mermaid locally", async () => {
    const off = kroki(200, "", false);
    expect((await validateAndFormat(off.client, "mermaid", "graph TD\nA-->B\n")).tone).toBe("green");
    vi.spyOn(mermaidStub, "parse").mockRejectedValue(new Error("Parse error on line 2"));
    expect((await validateAndFormat(off.client, "mermaid", "graph TD\nA--\n")).message).toContain("Parse error on line 2");
    expect(off.request).not.toHaveBeenCalled();
  });

  it("checks JSON and XML structure without Kroki", async () => {
    const { client } = kroki(200, "", false);
    expect((await validateAndFormat(client, "excalidraw", "{")).tone).toBe("red");
    expect((await validateAndFormat(client, "bpmn", "<a><b></a>")).tone).toBe("red");
  });

  it("discards formatting that no longer validates", async () => {
    vi.spyOn(mermaidStub, "parse").mockImplementation(async (source) => {
      if (source.includes("  A")) throw new Error("bad");
    });
    const result = await validateAndFormat(kroki().client, "mermaid", "graph TD\nA-->B\n");
    expect(result).toMatchObject({ tone: "orange", text: "graph TD\nA-->B\n" });
  });

  it("rejects empty source", async () => {
    expect((await validateAndFormat(kroki().client, "d2", "  \n")).message).toContain("empty");
  });
});
