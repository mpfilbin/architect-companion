// @vitest-environment jsdom
import { mermaidStub } from "obsidian";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObsidianDiagramTools } from "../../../src/infrastructure/obsidian/ObsidianDiagramTools";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import { formatSource, validateDiagram } from "../../../src/ui/diagrams/validate-format";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
function kroki(status = 200, text = "", enabled = true) {
  const request = vi.fn(async () => ({ status, text, arrayBuffer: enc("<svg/>") }));
  return { client: new ObsidianDiagramTools(new KrokiClient(() => ({ enabled, url: "https://kroki.io" }), request)), request };
}

describe("Validating a diagram", () => {
  describe("when Kroki accepts the source", () => {
    it("says it is valid, and never changes it", async () => {
      const source = "digraph {\na\n}\n";
      expect(await validateDiagram(kroki().client, "graphviz", source)).toEqual({ tone: "green", message: "Valid.", text: source });
    });
  });

  describe("when Kroki rejects the source", () => {
    const rejected = () => validateDiagram(kroki(400, "syntax error in line 2").client, "graphviz", "digraph {\na\n");

    it("returns it as it was, in red", async () => {
      expect(await rejected()).toMatchObject({ tone: "red", text: "digraph {\na\n" });
    });

    it("gives Kroki's error", async () => {
      expect((await rejected()).message).toContain("syntax error in line 2");
    });

    it("says it is not valid", async () => {
      expect((await rejected()).message.startsWith("Not valid:")).toBe(true);
    });
  });

  describe("when the server fails", () => {
    it("does not call the source invalid", async () => {
      expect(await validateDiagram(kroki(503, "unavailable").client, "graphviz", "digraph {\na\n}\n")).toEqual({ tone: "orange", message: "Not validated: unavailable", text: "digraph {\na\n}\n" });
    });
  });

  describe("when Kroki is off", () => {
    const validated = async () => {
      const off = kroki(200, "", false);
      return { result: await validateDiagram(off.client, "plantuml", "@startuml\n@enduml\n"), request: off.request };
    };

    it("warns in orange", async () => {
      expect((await validated()).result.tone).toBe("orange");
    });

    it("says Kroki is off", async () => {
      expect((await validated()).result.message).toContain("Kroki is off");
    });

    it("sends nothing", async () => {
      expect((await validated()).request).not.toHaveBeenCalled();
    });
  });

  describe("when the diagram is Mermaid", () => {
    afterEach(() => vi.restoreAllMocks());

    it("parses it locally, and finds it valid", async () => {
      expect((await validateDiagram(kroki(200, "", false).client, "mermaid", "graph TD\nA-->B\n")).tone).toBe("green");
    });

    describe("and the parser rejects it", () => {
      const rejected = async () => {
        vi.spyOn(mermaidStub, "parse").mockRejectedValue(new Error("Parse error on line 2"));
        const off = kroki(200, "", false);
        return { result: await validateDiagram(off.client, "mermaid", "graph TD\nA--\n"), request: off.request };
      };

      it("gives the parser's error", async () => {
        expect((await rejected()).result.message).toContain("Parse error on line 2");
      });

      it("sends nothing to Kroki", async () => {
        expect((await rejected()).request).not.toHaveBeenCalled();
      });
    });
  });

  describe("when the diagram is JSON or XML", () => {
    it.each([["excalidraw", "{"], ["bpmn", "<a><b></a>"]])("checks %s's structure without Kroki", async (type, source) => {
      expect((await validateDiagram(kroki(200, "", false).client, type, source)).tone).toBe("red");
    });
  });

  describe("when the source is empty", () => {
    it("rejects it", async () => {
      expect((await validateDiagram(kroki().client, "d2", "  \n")).message).toContain("empty");
    });
  });
});

describe("Formatting diagram source", () => {
  /** Kroki off: nothing can be checked, so layout is applied as it comes. */
  const offline = () => kroki(200, "", false).client;

  describe("when the source is not laid out", () => {
    it("lays it out, and says so", async () => {
      expect(await formatSource(offline(), "graphviz", "digraph {\na\n}\n")).toEqual({ tone: "green", message: "Source formatted.", text: "digraph {\n  a\n}\n" });
    });
  });

  describe("when there is nothing to change", () => {
    it("says so", async () => {
      expect(await formatSource(offline(), "graphviz", "digraph {\n  a\n}\n")).toEqual({ tone: "green", message: "Already formatted.", text: "digraph {\n  a\n}\n" });
    });
  });

  describe("when the type is a drawing in characters", () => {
    it("says it is not reformatted, and leaves it alone", async () => {
      expect(await formatSource(offline(), "ditaa", "+--+\n|  |\n+--+\n")).toEqual({ tone: "orange", message: "This diagram type is not reformatted.", text: "+--+\n|  |\n+--+\n" });
    });
  });

  describe("when the source is not valid", () => {
    const formatted = () => formatSource(offline(), "graphviz", "digraph {\na\n");

    it("formats it anyway, since it needs no check", async () => {
      expect((await formatted()).tone).toBe("green");
    });

    it("lays it out", async () => {
      expect((await formatted()).text.startsWith("digraph {")).toBe(true);
    });
  });

  describe("when the source is JSON", () => {
    it("re-serializes it", async () => {
      expect((await formatSource(offline(), "excalidraw", '{"a":1}')).text).toBe('{\n  "a": 1\n}\n');
    });

    it("leaves JSON that cannot be read as it was", async () => {
      expect(await formatSource(offline(), "excalidraw", "{")).toMatchObject({ message: "Already formatted.", text: "{" });
    });
  });

  describe("with Kroki on", () => {
    const messy = "digraph {\na\n}\n";
    const neat = "digraph {\n  a\n}\n";

    /** Kroki that accepts the source it is asked about, except the ones in `rejects`. */
    function picky(rejects: string[]) {
      const request = vi.fn(async (req: { body?: string }) => {
        const bad = rejects.includes(String(req.body));
        return { status: bad ? 400 : 200, text: bad ? "syntax error" : "", arrayBuffer: enc("<svg/>") };
      });
      return { client: new ObsidianDiagramTools(new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request as never)), request };
    }

    describe("and the source is valid and its layout too", () => {
      it("lays it out", async () => {
        expect(await formatSource(picky([]).client, "graphviz", messy)).toEqual({ tone: "green", message: "Source formatted.", text: neat });
      });

      it("checks both the source and the layout", async () => {
        const { client, request } = picky([]);
        await formatSource(client, "graphviz", messy);
        expect(request).toHaveBeenCalledTimes(2);
      });
    });

    describe("and the layout would break valid source", () => {
      it("keeps the source as it was, and says why", async () => {
        expect(await formatSource(picky([neat]).client, "graphviz", messy)).toEqual({
          tone: "orange",
          message: "Formatting was skipped because it would have broken the source.",
          text: messy,
        });
      });
    });

    describe("and the source was not valid to begin with", () => {
      it("still formats it", async () => {
        expect(await formatSource(picky([messy, neat]).client, "graphviz", messy)).toMatchObject({ tone: "green", message: "Source formatted.", text: neat });
      });
    });

    describe("and nothing changes", () => {
      it("says it is already formatted", async () => {
        expect(await formatSource(picky([]).client, "graphviz", neat)).toMatchObject({ message: "Already formatted." });
      });

      it("does not ask Kroki", async () => {
        const { client, request } = picky([]);
        await formatSource(client, "graphviz", neat);
        expect(request).not.toHaveBeenCalled();
      });
    });

    describe("and the type is not reformatted", () => {
      it("warns in orange", async () => {
        expect(await formatSource(picky([]).client, "ditaa", "+--+\n")).toMatchObject({ tone: "orange" });
      });

      it("does not ask Kroki", async () => {
        const { client, request } = picky([]);
        await formatSource(client, "ditaa", "+--+\n");
        expect(request).not.toHaveBeenCalled();
      });
    });

    describe("and the server cannot be reached", () => {
      it("formats, as it cannot say the layout breaks anything", async () => {
        expect(await formatSource(kroki(503, "unavailable").client, "graphviz", messy)).toMatchObject({ tone: "green", message: "Source formatted.", text: neat });
      });
    });
  });
});
