// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { makeApp } from "../../support/vault";

const island = { update: vi.fn(), unmount: vi.fn(), exportSvg: vi.fn() };
const mountSketch = vi.fn((..._args: unknown[]) => island);
vi.mock("../../../src/infrastructure/tldraw/mountSketch", () => ({ mountSketch: (...args: unknown[]) => mountSketch(...args) }));

const { TldrawSketchCanvases } = await import("../../../src/infrastructure/tldraw/TldrawSketchCanvases");

const callbacks = { onChange: vi.fn(), onLoadError: vi.fn() };

function mount(extra: Record<string, unknown> = {}) {
  const env = makeApp();
  const el = document.createElement("div");
  const mounted = new TldrawSketchCanvases(env.app).mount(el, { snapshot: null, ...callbacks, ...extra });
  return { env, el, mounted };
}

describe("The tldraw sketch canvases", () => {
  beforeEach(() => {
    resetObsidianStandIn();
    vi.clearAllMocks();
    document.body.classList.remove("theme-dark");
  });

  describe("when a canvas is mounted", () => {
    it("mounts tldraw in the element, with what it was given", () => {
      const { el } = mount({ snapshot: { document: {} }, licenseKey: "key" });
      expect(mountSketch.mock.calls[0]).toEqual([el, expect.objectContaining({ snapshot: { document: {} }, licenseKey: "key" })]);
    });

    it("starts in the light theme", () => {
      mount();
      expect(mountSketch.mock.calls[0]![1]).toMatchObject({ colorScheme: "light" });
    });

    it("starts in the dark theme when the app is dark", () => {
      document.body.classList.add("theme-dark");
      mount();
      expect(mountSketch.mock.calls[0]![1]).toMatchObject({ colorScheme: "dark" });
    });

    it("hands back the island's own operations", async () => {
      const { mounted } = mount();
      await mounted.exportSvg();
      expect(island.exportSvg).toHaveBeenCalledTimes(1);
    });

    it("follows css-change to the dark theme", () => {
      const { env } = mount();
      document.body.classList.add("theme-dark");
      env.workspace.trigger("css-change");
      expect(island.update).toHaveBeenCalledWith({ colorScheme: "dark" });
    });
  });

  describe("when the canvas is unmounted", () => {
    it("unmounts the island", () => {
      mount().mounted.unmount();
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });

    it("stops following css-change", () => {
      const { env, mounted } = mount();
      mounted.unmount();
      env.workspace.trigger("css-change");
      expect(island.update).not.toHaveBeenCalled();
    });
  });
});
