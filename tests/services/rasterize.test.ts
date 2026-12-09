// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { svgSize, svgToPng } from "../../src/services/rasterize";
import { stubCanvas } from "../support/canvas";

describe("Reading an SVG's size", () => {
  describe("when it has a width and height", () => {
    it("reads them, ignoring units", () => {
      expect(svgSize('<svg width="120" height="40px"></svg>')).toEqual({ width: 120, height: 40 });
    });
  });

  describe("when it has only a viewBox", () => {
    it("reads the size from it", () => {
      expect(svgSize('<svg viewBox="0 0 300 150"></svg>')).toEqual({ width: 300, height: 150 });
    });
  });

  describe("when it has no size", () => {
    it("is 800 by 600", () => {
      expect(svgSize("<svg></svg>")).toEqual({ width: 800, height: 600 });
    });
  });

  describe("when the size is not a finite number", () => {
    it("is 800 by 600", () => {
      expect(svgSize('<svg viewBox="0 0 1e999 10"></svg>')).toEqual({ width: 800, height: 600 });
    });
  });
});

describe("Rasterizing an SVG to a PNG", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("when a background is given", () => {
    it("paints it across the whole canvas, then draws the diagram over it", async () => {
      const calls = stubCanvas();
      await svgToPng('<svg viewBox="0 0 100.3 50"></svg>', "#ffffff");
      expect(calls).toEqual([["fillRect", "#ffffff", 0, 0, 201, 100], ["drawImage", 0, 0, 201, 100]]);
    });
  });

  describe("when no background is given", () => {
    it("only draws the diagram, at twice its size", async () => {
      const calls = stubCanvas();
      await svgToPng('<svg width="120" height="40"></svg>');
      expect(calls).toEqual([["drawImage", 0, 0, 240, 80]]);
    });
  });

  describe("when the canvas cannot encode a PNG", () => {
    it("reports that the export failed", async () => {
      stubCanvas(null);
      await expect(svgToPng("<svg></svg>", "#ffffff")).rejects.toThrow("PNG export failed");
    });
  });
});
