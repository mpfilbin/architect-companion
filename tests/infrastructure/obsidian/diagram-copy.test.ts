// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { copyDiagram } from "../../../src/infrastructure/obsidian/diagram-copy";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import { stubCanvas } from "../../support/canvas";

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

class FakeClipboardItem {
  constructor(public items: Record<string, Blob>) {}
}

function clipboard() {
  return { write: vi.fn(async (_items: ClipboardItem[]) => {}), writeText: vi.fn(async (_text: string) => {}) };
}

describe("Copying a diagram", () => {
  beforeEach(() => vi.stubGlobal("ClipboardItem", FakeClipboardItem));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("when the diagram is a Kroki type", () => {
    const setup = () => {
      const canvasCalls = stubCanvas();
      const request = vi.fn(async () => ({ status: 200, text: "<svg k/>", arrayBuffer: enc('<svg width="10" height="5"/>') }));
      const kroki = new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request);
      return { canvasCalls, request, kroki, board: clipboard() };
    };

    it("copies the SVG as text", async () => {
      const { kroki, board } = setup();
      await copyDiagram(kroki, "d2", "a -> b", "svg", board);
      expect(board.writeText).toHaveBeenCalledWith('<svg width="10" height="5"/>');
    });

    it("copies the PNG as an image/png clipboard item", async () => {
      const { kroki, board } = setup();
      await copyDiagram(kroki, "d2", "a -> b", "png", board);
      const item = board.write.mock.calls[0][0][0] as unknown as FakeClipboardItem;
      expect(Object.keys(item.items)).toEqual(["image/png"]);
    });

    it("gives the clipboard item the PNG type", async () => {
      const { kroki, board } = setup();
      await copyDiagram(kroki, "d2", "a -> b", "png", board);
      const item = board.write.mock.calls[0][0][0] as unknown as FakeClipboardItem;
      expect(item.items["image/png"].type).toBe("image/png");
    });

    it("draws the PNG on white", async () => {
      const { canvasCalls, kroki, board } = setup();
      await copyDiagram(kroki, "d2", "a -> b", "png", board);
      expect(canvasCalls[0]).toEqual(["fillRect", "#ffffff", 0, 0, 20, 10]);
    });

    it("asks Kroki only for SVG, drawing the PNG here so it works for types Kroki cannot export as PNG", async () => {
      const { request, kroki, board } = setup();
      await copyDiagram(kroki, "d2", "a -> b", "png", board);
      expect((request.mock.calls as unknown as { url: string }[][]).every(([init]) => init.url.includes("/svg"))).toBe(true);
    });
  });

  describe("when the diagram is Mermaid and Kroki is off", () => {
    const setup = () => {
      stubCanvas();
      return { kroki: new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn()), board: clipboard() };
    };

    it("copies the SVG as text, drawn locally", async () => {
      const { kroki, board } = setup();
      await copyDiagram(kroki, "mermaid", "graph TD\nA-->B", "svg", board);
      expect(board.writeText.mock.calls[0][0]).toMatch(/^<svg/);
    });

    it("copies the PNG as an image", async () => {
      const { kroki, board } = setup();
      await copyDiagram(kroki, "mermaid", "graph TD\nA-->B", "png", board);
      expect(board.write).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the diagram is another type and Kroki is off", () => {
    it("says Kroki is off", async () => {
      const off = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
      await expect(copyDiagram(off, "plantuml", "@startuml\n@enduml", "png", clipboard())).rejects.toThrow("Kroki is off.");
    });
  });

  describe("when the device has no image clipboard", () => {
    it("says it cannot copy images", async () => {
      vi.stubGlobal("ClipboardItem", undefined);
      const off = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
      await expect(copyDiagram(off, "mermaid", "graph TD", "png", clipboard())).rejects.toThrow("This device cannot copy images");
    });
  });
});
