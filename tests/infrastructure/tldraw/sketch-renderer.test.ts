import { describe, expect, it, vi } from "vitest";
import { tldrawSketchRenderer } from "../../../src/infrastructure/tldraw/sketch-renderer";
import { renderSketchPng, renderSketchSvg } from "../../../src/infrastructure/tldraw/render-sketch-svg";

vi.mock("../../../src/infrastructure/tldraw/render-sketch-svg", () => ({ renderSketchSvg: vi.fn(async () => "<svg/>"), renderSketchPng: vi.fn(async () => null) }));

describe("Drawing a sketch without showing it", () => {
  describe("when asked for an SVG", () => {
    it("renders it with the license key", async () => {
      await tldrawSketchRenderer("key").svg({ document: {} });
      expect(renderSketchSvg).toHaveBeenCalledWith({ document: {} }, undefined, "key");
    });
  });

  describe("when asked for a PNG", () => {
    it("renders it with the license key", async () => {
      await tldrawSketchRenderer("key").png({ document: {} });
      expect(renderSketchPng).toHaveBeenCalledWith({ document: {} }, undefined, "key");
    });
  });
});
