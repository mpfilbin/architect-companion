// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { diagramExport } from "../../src/services/diagram-export";
import { KrokiClient } from "../../src/services/kroki";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

describe("diagramExport", () => {
  it("renders Mermaid SVG locally and other types through Kroki", async () => {
    const request = vi.fn(async () => ({ status: 200, text: "<svg k/>", arrayBuffer: enc("<svg k/>") }));
    const kroki = new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request);
    expect(await diagramExport(kroki, "mermaid", "graph TD", "svg")).toMatch(/^<svg/);
    expect(request).not.toHaveBeenCalled();
    expect(await diagramExport(kroki, "plantuml", "@startuml\n@enduml", "svg")).toBe("<svg k/>");
    const png = await diagramExport(kroki, "plantuml", "@startuml\n@enduml", "png");
    // Not toBeInstanceOf: jsdom swaps the global ArrayBuffer, so the cross-realm check fails.
    expect(Object.prototype.toString.call(png)).toBe("[object ArrayBuffer]");
  });

  it("refuses non-Mermaid export while Kroki is off", async () => {
    const kroki = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
    await expect(diagramExport(kroki, "d2", "a", "svg")).rejects.toThrow("Kroki is off.");
  });
});
