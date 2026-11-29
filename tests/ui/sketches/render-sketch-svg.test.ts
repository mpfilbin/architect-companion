// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const island = { whenReady: vi.fn(), exportSvg: vi.fn(), unmount: vi.fn(), update: vi.fn(), exportPng: vi.fn() };
let loadError = false;
let mounts = 0;
let lastProps: Record<string, unknown> = {};
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, props: { onLoadError(): void }) => {
    mounts += 1;
    lastProps = props as unknown as Record<string, unknown>;
    if (loadError) props.onLoadError();
    return island;
  },
}));

import { renderSketchSvg } from "../../../src/ui/sketches/react/render-sketch-svg";

beforeEach(() => {
  loadError = false;
  mounts = 0;
  island.whenReady.mockReset().mockResolvedValue(undefined);
  island.exportSvg.mockReset().mockResolvedValue("<svg/>");
  island.unmount.mockReset();
  document.body.innerHTML = "";
});

describe("renderSketchSvg", () => {
  it("mounts off-screen, exports, and tears down", async () => {
    expect(await renderSketchSvg({ document: {} })).toBe("<svg/>");
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("renders light without touching tldraw's shared colour-scheme preference", async () => {
    await renderSketchSvg({ document: {} });
    expect(lastProps).not.toHaveProperty("colorScheme");
    expect(island.exportSvg).toHaveBeenCalledWith({ darkMode: false });
  });

  it("returns null on a load error or an empty canvas, still tearing down", async () => {
    loadError = true;
    expect(await renderSketchSvg({})).toBeNull();
    loadError = false;
    island.exportSvg.mockResolvedValue(null);
    expect(await renderSketchSvg({})).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(2);
  });

  it("returns null at once for an empty or unparseable sketch, mounting nothing", async () => {
    island.whenReady.mockReturnValue(new Promise(() => {}));
    expect(await renderSketchSvg(null)).toBeNull();
    expect(mounts).toBe(0);
    expect(island.unmount).not.toHaveBeenCalled();
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("times out when the editor never becomes ready", async () => {
    island.whenReady.mockReturnValue(new Promise(() => {}));
    expect(await renderSketchSvg({}, 20)).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("times out when the export itself never settles, and later exports still run", async () => {
    island.exportSvg.mockReturnValue(new Promise(() => {}));
    expect(await renderSketchSvg({}, 20)).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
    island.exportSvg.mockResolvedValue("<svg/>");
    expect(await renderSketchSvg({})).toBe("<svg/>");
  });

  it("runs exports one at a time", async () => {
    let active = 0;
    let peak = 0;
    island.exportSvg.mockImplementation(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return "<svg/>";
    });
    await Promise.all([renderSketchSvg({}), renderSketchSvg({}), renderSketchSvg({})]);
    expect(peak).toBe(1);
  });
});
