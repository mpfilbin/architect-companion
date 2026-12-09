// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyDiagram } from "../../src/services/diagram-copy";
import { KrokiClient } from "../../src/services/kroki";
import { stubCanvas } from "../support/canvas";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

class FakeClipboardItem {
  constructor(public items: Record<string, Blob>) {}
}

function clipboard() {
  return { write: vi.fn(async (_items: ClipboardItem[]) => {}), writeText: vi.fn(async (_text: string) => {}) };
}

beforeEach(() => vi.stubGlobal("ClipboardItem", FakeClipboardItem));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("copyDiagram", () => {
  it("copies a Kroki diagram's SVG as text, and as a PNG drawn on white from that SVG, with no PNG request to Kroki", async () => {
    const calls = stubCanvas();
    const request = vi.fn(async () => ({ status: 200, text: "<svg k/>", arrayBuffer: enc('<svg width="10" height="5"/>') }));
    const kroki = new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request);
    const board = clipboard();
    await copyDiagram(kroki, "d2", "a -> b", "svg", board);
    expect(board.writeText).toHaveBeenCalledWith('<svg width="10" height="5"/>');
    await copyDiagram(kroki, "d2", "a -> b", "png", board);
    const item = board.write.mock.calls[0][0][0] as unknown as FakeClipboardItem;
    expect(Object.keys(item.items)).toEqual(["image/png"]);
    expect(item.items["image/png"].type).toBe("image/png");
    expect(calls[0]).toEqual(["fillRect", "#ffffff", 0, 0, 20, 10]);
    // Every call asked for SVG: the PNG is drawn here, so it works for types Kroki cannot export as PNG.
    expect((request.mock.calls as unknown as { url: string }[][]).every(([init]) => init.url.includes("/svg"))).toBe(true);
  });

  it("draws a Mermaid diagram locally, with Kroki off", async () => {
    stubCanvas();
    const kroki = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
    const board = clipboard();
    await copyDiagram(kroki, "mermaid", "graph TD\nA-->B", "svg", board);
    expect(board.writeText.mock.calls[0][0]).toMatch(/^<svg/);
    await copyDiagram(kroki, "mermaid", "graph TD\nA-->B", "png", board);
    expect(board.write).toHaveBeenCalledTimes(1);
  });

  it("says why it could not copy: Kroki off for other types, or no image clipboard", async () => {
    const off = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
    await expect(copyDiagram(off, "plantuml", "@startuml\n@enduml", "png", clipboard())).rejects.toThrow("Kroki is off.");
    vi.stubGlobal("ClipboardItem", undefined);
    await expect(copyDiagram(off, "mermaid", "graph TD", "png", clipboard())).rejects.toThrow("This device cannot copy images");
  });
});
