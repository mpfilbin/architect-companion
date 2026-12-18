// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { diagramExportPath } from "../../../src/domain/diagrams";
import { diagramExport } from "../../../src/infrastructure/obsidian/diagram-export";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import { stubCanvas } from "../../support/canvas";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const krokiOn = () => {
  const request = vi.fn(async () => ({ status: 200, text: "<svg k/>", arrayBuffer: enc("<svg k/>") }));
  return { request, kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request) };
};
const krokiOff = () => new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());

describe("Exporting a diagram", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("when the diagram is Mermaid", () => {
    it("renders the SVG locally", async () => {
      const { kroki } = krokiOn();
      expect(await diagramExport(kroki, "mermaid", "graph TD", "svg")).toMatch(/^<svg/);
    });

    it("does not ask Kroki", async () => {
      const { kroki, request } = krokiOn();
      await diagramExport(kroki, "mermaid", "graph TD", "svg");
      expect(request).not.toHaveBeenCalled();
    });

    it("works while Kroki is off", async () => {
      expect(await diagramExport(krokiOff(), "mermaid", "graph TD", "svg")).toMatch(/^<svg/);
    });

    it("paints a white background under the PNG", async () => {
      const calls = stubCanvas();
      await diagramExport(krokiOff(), "mermaid", "graph TD", "png");
      expect([calls.map((call) => call[0]), calls[0][1]]).toEqual([["fillRect", "drawImage"], "#ffffff"]);
    });

    it("paints nothing under the transparent PNG", async () => {
      const calls = stubCanvas();
      await diagramExport(krokiOff(), "mermaid", "graph TD", "png-transparent");
      expect(calls.map((call) => call[0])).toEqual(["drawImage"]);
    });
  });

  describe("when the diagram is another type and Kroki is on", () => {
    it("renders the SVG through Kroki", async () => {
      const { kroki } = krokiOn();
      expect(await diagramExport(kroki, "plantuml", "@startuml\n@enduml", "svg")).toBe("<svg k/>");
    });

    it("renders the PNG through Kroki as an ArrayBuffer", async () => {
      const { kroki } = krokiOn();
      const png = await diagramExport(kroki, "plantuml", "@startuml\n@enduml", "png");
      // Not toBeInstanceOf: jsdom swaps the global ArrayBuffer, so the cross-realm check fails.
      expect(Object.prototype.toString.call(png)).toBe("[object ArrayBuffer]");
    });
  });

  describe("when the diagram is another type and Kroki is off", () => {
    it("refuses, saying Kroki is off", async () => {
      await expect(diagramExport(krokiOff(), "d2", "a", "svg")).rejects.toThrow("Kroki is off.");
    });
  });
});

describe("Naming an export's file", () => {
  it.each([
    ["png", "diagrams/exports/flow.mmd.png"],
    ["png-transparent", "diagrams/exports/flow.mmd.transparent.png"],
    ["svg", "diagrams/exports/flow.mmd.svg"],
  ] as const)("names the %s export after the diagram file: %s", (format, path) => {
    expect(diagramExportPath("flow.mmd", format)).toBe(path);
  });
});
