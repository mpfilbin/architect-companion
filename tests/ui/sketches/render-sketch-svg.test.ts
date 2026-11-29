// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const island = { whenReady: vi.fn(), exportSvg: vi.fn(), unmount: vi.fn(), update: vi.fn(), exportPng: vi.fn() };
let loadError = false;
let mounts = 0;
let lastProps: Record<string, unknown> = {};
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, props: { onLoadError(): void }) => {
    mounts += 1;
    lastProps = props as unknown as Record<string, unknown>;
    if (loadError) props.onLoadError();
    return island;
  },
}));

import { renderSketchPng, renderSketchSvg } from "../../../src/ui/sketches/react/render-sketch-svg";

beforeEach(() => {
  loadError = false;
  mounts = 0;
  island.whenReady.mockReset().mockResolvedValue(undefined);
  island.exportSvg.mockReset().mockResolvedValue("<svg/>");
  island.exportPng.mockReset().mockResolvedValue(PNG);
  island.unmount.mockReset();
  document.body.innerHTML = "";
});

describe("license key", () => {
  it("is passed to the hidden editor for both the SVG and the PNG export", async () => {
    await renderSketchSvg({ document: {} }, undefined, "tldraw-key");
    expect(lastProps).toHaveProperty("licenseKey", "tldraw-key");
    await renderSketchPng({ document: {} }, undefined, "other-key");
    expect(lastProps).toHaveProperty("licenseKey", "other-key");
  });

  it("is left out when none is given", async () => {
    await renderSketchSvg({ document: {} });
    expect(lastProps.licenseKey).toBeUndefined();
  });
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

describe("renderSketchPng", () => {
  it("mounts off-screen, exports a light opaque PNG at scale 1 and pixel ratio 2, and tears down", async () => {
    expect(await renderSketchPng({ document: {} })).toBe(PNG);
    expect(lastProps).not.toHaveProperty("colorScheme");
    expect(island.exportPng).toHaveBeenCalledWith(false, { darkMode: false, scale: 1, pixelRatio: 2 });
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("returns null on a load error or an empty canvas, still tearing down", async () => {
    loadError = true;
    expect(await renderSketchPng({})).toBeNull();
    expect(island.exportPng).not.toHaveBeenCalled();
    loadError = false;
    island.exportPng.mockResolvedValue(null);
    expect(await renderSketchPng({})).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(2);
  });

  it("returns null at once for an empty or unparseable sketch, mounting nothing", async () => {
    expect(await renderSketchPng(null)).toBeNull();
    expect(mounts).toBe(0);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("times out when the export itself never settles, and later exports still run", async () => {
    island.exportPng.mockReturnValue(new Promise(() => {}));
    expect(await renderSketchPng({}, 20)).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
    island.exportPng.mockResolvedValue(PNG);
    expect(await renderSketchPng({})).toBe(PNG);
  });

  it("shares one queue with renderSketchSvg", async () => {
    let active = 0;
    let peak = 0;
    const busy = async <T>(value: T) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return value;
    };
    island.exportSvg.mockImplementation(() => busy("<svg/>"));
    island.exportPng.mockImplementation(() => busy(PNG));
    await Promise.all([renderSketchSvg({}), renderSketchPng({}), renderSketchSvg({}), renderSketchPng({})]);
    expect(peak).toBe(1);
  });
});
