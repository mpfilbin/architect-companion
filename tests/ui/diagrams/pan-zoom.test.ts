import { describe, expect, it } from "vitest";
import { clampView, containedSize, fitScale, panBy, zoomAt } from "../../../src/ui/diagrams/pan-zoom";

const box = { width: 500, height: 400 };
const wide = { width: 1000, height: 500 };
const small = { width: 100, height: 50 };
const fitted = { scale: 0.5, x: 0, y: 0 };
const origin = { x: 0, y: 0 };

describe("Fitting an image to the view", () => {
  it("scales a large image down to the width", () => {
    expect(fitScale(wide, box)).toBe(0.5);
  });

  it("does not enlarge a small image", () => {
    expect(fitScale(small, box)).toBe(1);
  });

  it("survives a missing size", () => {
    expect(fitScale({ width: 0, height: 0 }, box)).toBe(1);
  });
});

describe("Zooming", () => {
  describe("when zooming about a point", () => {
    it("keeps the point in place", () => {
      expect(zoomAt(fitted, 2, { x: 250, y: 100 }, wide, box)).toEqual({ scale: 1, x: -250, y: -100 });
    });
  });

  describe("when zooming in a long way", () => {
    it("stops at 3x natural", () => {
      expect(zoomAt(fitted, 100, origin, wide, box)!.scale).toBe(3);
    });
  });

  describe("when zooming out to the fit", () => {
    it("returns to fitted, from zoomed in", () => {
      expect(zoomAt({ scale: 1, x: -250, y: -100 }, 0.25, origin, wide, box)).toBeNull();
    });

    it("returns to fitted, from fitted", () => {
      expect(zoomAt(fitted, 0.5, origin, wide, box)).toBeNull();
    });
  });

  describe("when the image has no natural size", () => {
    it("does nothing", () => {
      expect(zoomAt({ scale: 1, x: 0, y: 0 }, 2, origin, { width: 0, height: 0 }, box)).toBeNull();
    });
  });
});

describe("Panning", () => {
  describe("when the image is larger than the view", () => {
    const view = { scale: 1, x: 0, y: 0 };

    it("keeps it covering the view when panned far", () => {
      expect(panBy(view, -9999, -9999, wide, box)).toEqual({ scale: 1, x: -500, y: -100 });
    });

    it("keeps it from leaving a gap at the edge", () => {
      expect(panBy(view, 50, 50, wide, box)).toEqual({ scale: 1, x: 0, y: 0 });
    });
  });

  describe("when the image is smaller than the view", () => {
    const view = { scale: 2, x: 0, y: 0 };

    it("moves it freely inside the view", () => {
      expect(panBy(view, 50, 20, small, box)).toEqual({ scale: 2, x: 50, y: 20 });
    });

    it("keeps it inside the view when panned far", () => {
      expect(panBy(view, 9999, 9999, small, box)).toEqual({ scale: 2, x: 300, y: 300 });
    });

    it("clamps a view that has left it", () => {
      expect(clampView({ scale: 2, x: -50, y: -50 }, small, box)).toEqual({ scale: 2, x: 0, y: 0 });
    });
  });
});

describe("Sizing an image to fill the view", () => {
  it("fills the width when the image is wider than the view's shape", () => {
    expect(containedSize(2, box)).toEqual({ width: 500, height: 250 });
  });

  it("fills the height when it is taller", () => {
    expect(containedSize(0.25, box)).toEqual({ width: 100, height: 400 });
  });

  it("enlarges a small image to fill, which is the point", () => {
    expect(containedSize(2, { width: 2000, height: 2000 })).toEqual({ width: 2000, height: 1000 });
  });

  it("fills exactly when the shapes match", () => {
    expect(containedSize(1.25, box)).toEqual({ width: 500, height: 400 });
  });

  describe("when the image has no usable shape", () => {
    it.each([0, NaN])("gives the view's own size for a ratio of %s", (ratio) => {
      expect(containedSize(ratio, box)).toEqual(box);
    });
  });

  describe("when the view has no size", () => {
    it("gives none", () => {
      expect(containedSize(2, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 });
    });
  });
});
