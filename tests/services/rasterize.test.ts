// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { svgSize } from "../../src/services/rasterize";

describe("svgSize", () => {
  it("reads width/height, then the viewBox, else a default", () => {
    expect(svgSize('<svg width="120" height="40px"></svg>')).toEqual({ width: 120, height: 40 });
    expect(svgSize('<svg viewBox="0 0 300 150"></svg>')).toEqual({ width: 300, height: 150 });
    expect(svgSize("<svg></svg>")).toEqual({ width: 800, height: 600 });
  });
});
