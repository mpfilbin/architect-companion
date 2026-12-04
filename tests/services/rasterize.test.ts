// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { svgSize, svgToPng } from "../../src/services/rasterize";
import { stubCanvas } from "../support/canvas";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("svgSize", () => {
  it("reads width/height, then the viewBox, else a default", () => {
    expect(svgSize('<svg width="120" height="40px"></svg>')).toEqual({ width: 120, height: 40 });
    expect(svgSize('<svg viewBox="0 0 300 150"></svg>')).toEqual({ width: 300, height: 150 });
    expect(svgSize("<svg></svg>")).toEqual({ width: 800, height: 600 });
    expect(svgSize('<svg viewBox="0 0 1e999 10"></svg>')).toEqual({ width: 800, height: 600 });
  });
});

describe("svgToPng", () => {
  it("paints the background across the whole canvas, under the diagram", async () => {
    const calls = stubCanvas();
    await svgToPng('<svg viewBox="0 0 100.3 50"></svg>', "#ffffff");
    expect(calls).toEqual([["fillRect", "#ffffff", 0, 0, 201, 100], ["drawImage", 0, 0, 201, 100]]);
  });

  it("paints nothing under a transparent export", async () => {
    const calls = stubCanvas();
    await svgToPng('<svg width="120" height="40"></svg>');
    expect(calls).toEqual([["drawImage", 0, 0, 240, 80]]);
  });

  it("reports a failed encode", async () => {
    stubCanvas(null);
    await expect(svgToPng("<svg></svg>", "#ffffff")).rejects.toThrow("PNG export failed");
  });
});
