import { describe, expect, it } from "vitest";
import { clampView, containedSize, fitScale, panBy, zoomAt } from "../../../src/ui/diagrams/pan-zoom";

const box = { width: 500, height: 400 };
const wide = { width: 1000, height: 500 };
const small = { width: 100, height: 50 };
const fitted = { scale: 0.5, x: 0, y: 0 };

describe("pan and zoom", () => {
  it("fits to the width without enlarging, and survives a missing size", () => {
    expect(fitScale(wide, box)).toBe(0.5);
    expect(fitScale(small, box)).toBe(1);
    expect(fitScale({ width: 0, height: 0 }, box)).toBe(1);
  });

  it("zooms about a point", () => {
    expect(zoomAt(fitted, 2, { x: 250, y: 100 }, wide, box)).toEqual({ scale: 1, x: -250, y: -100 });
  });

  it("stops at 3x natural, and returns to fitted at the bottom", () => {
    expect(zoomAt(fitted, 100, { x: 0, y: 0 }, wide, box)!.scale).toBe(3);
    expect(zoomAt({ scale: 1, x: -250, y: -100 }, 0.25, { x: 0, y: 0 }, wide, box)).toBeNull();
    expect(zoomAt(fitted, 0.5, { x: 0, y: 0 }, wide, box)).toBeNull();
  });

  it("does nothing for an image with no natural size", () => {
    expect(zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 0, y: 0 }, { width: 0, height: 0 }, box)).toBeNull();
  });

  it("keeps a large image covering the view", () => {
    const view = { scale: 1, x: 0, y: 0 };
    expect(panBy(view, -9999, -9999, wide, box)).toEqual({ scale: 1, x: -500, y: -100 });
    expect(panBy(view, 50, 50, wide, box)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("keeps a small image inside the view", () => {
    const view = { scale: 2, x: 0, y: 0 };
    expect(panBy(view, 50, 20, small, box)).toEqual({ scale: 2, x: 50, y: 20 });
    expect(panBy(view, 9999, 9999, small, box)).toEqual({ scale: 2, x: 300, y: 300 });
    expect(clampView({ scale: 2, x: -50, y: -50 }, small, box)).toEqual({ scale: 2, x: 0, y: 0 });
  });
});

describe("containedSize", () => {
  const box = { width: 500, height: 400 };
  it("fills the width when the image is wider than the view's shape, and the height when it is taller", () => {
    expect(containedSize(2, box)).toEqual({ width: 500, height: 250 });
    expect(containedSize(0.25, box)).toEqual({ width: 100, height: 400 });
  });
  it("enlarges a small image to fill, which is the point", () => {
    expect(containedSize(2, { width: 2000, height: 2000 })).toEqual({ width: 2000, height: 1000 });
  });
  it("fills exactly when the shapes match", () => {
    expect(containedSize(1.25, box)).toEqual({ width: 500, height: 400 });
  });
  it("gives the view's own size when the image has no usable shape or the view has no size", () => {
    expect(containedSize(0, box)).toEqual(box);
    expect(containedSize(NaN, box)).toEqual(box);
    expect(containedSize(2, { width: 0, height: 0 })).toEqual({ width: 0, height: 0 });
  });
});
