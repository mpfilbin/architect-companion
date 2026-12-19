// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { svgSize, svgToPng } from "../../../src/infrastructure/obsidian/rasterize";
import { stubCanvas } from "../../support/canvas";

describe("Rasterizing SVG", () => {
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
      it("returns 800 by 600", () => {
        expect(svgSize("<svg></svg>")).toEqual({ width: 800, height: 600 });
      });
    });

    describe("when the size is not a finite number", () => {
      it("returns 800 by 600", () => {
        expect(svgSize('<svg viewBox="0 0 1e999 10"></svg>')).toEqual({ width: 800, height: 600 });
      });
    });
  });

  describe("Drawing an SVG to a PNG", () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    describe("when a background is given", () => {
      let calls: unknown[][];

      beforeEach(async () => {
        calls = stubCanvas();
        await svgToPng('<svg viewBox="0 0 100.3 50"></svg>', "#ffffff");
      });

      it("paints it across the whole canvas, then draws the diagram over it", () => {
        expect(calls).toEqual([["fillRect", "#ffffff", 0, 0, 201, 100], ["drawImage", 0, 0, 201, 100]]);
      });
    });

    describe("when no background is given", () => {
      let calls: unknown[][];

      beforeEach(async () => {
        calls = stubCanvas();
        await svgToPng('<svg width="120" height="40"></svg>');
      });

      it("only draws the diagram, at twice its size", () => {
        expect(calls).toEqual([["drawImage", 0, 0, 240, 80]]);
      });
    });

    describe("when the canvas cannot encode a PNG", () => {
      beforeEach(() => {
        stubCanvas(null);
      });

      it("rejects with a PNG export failure", async () => {
        await expect(svgToPng("<svg></svg>", "#ffffff")).rejects.toThrow("PNG export failed");
      });
    });
  });
});
