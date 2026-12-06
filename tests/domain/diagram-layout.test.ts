import { describe, expect, it } from "vitest";
import { DEFAULT_SHARE, KEY_STEP, MAX_SHARE, MIN_SHARE, clampShare, shareAfterKey, shareAtPointer } from "../../src/domain/diagram-layout";

describe("clampShare", () => {
  it("keeps a share within its limits, and gives half for anything that is not a number", () => {
    expect(clampShare(0.4)).toBe(0.4);
    expect(clampShare(0)).toBe(MIN_SHARE);
    expect(clampShare(-3)).toBe(MIN_SHARE);
    expect(clampShare(1)).toBe(MAX_SHARE);
    expect(clampShare(40)).toBe(MAX_SHARE);
    for (const bad of [NaN, Infinity, -Infinity, "0.4", null, undefined, {}, [0.4]]) expect(clampShare(bad), String(bad)).toBe(DEFAULT_SHARE);
  });
});

describe("shareAtPointer", () => {
  const box = { left: 100, top: 50, width: 800, height: 400 };
  it("beside, is how far across the area the pointer is", () => {
    expect(shareAtPointer("beside", { x: 500, y: 0 }, box)).toBe(0.5);
    expect(shareAtPointer("beside", { x: 260, y: 999 }, box)).toBeCloseTo(0.2);
  });
  it("below, is how far up from the bottom the pointer is, since the source is at the bottom", () => {
    expect(shareAtPointer("below", { x: 0, y: 250 }, box)).toBe(0.5);
    expect(shareAtPointer("below", { x: 999, y: 370 }, box)).toBeCloseTo(0.2);
    expect(shareAtPointer("below", { x: 0, y: 150 }, box)).toBeCloseTo(0.75);
  });
  it("stops at the limits, wherever the pointer goes", () => {
    expect(shareAtPointer("beside", { x: -500, y: 0 }, box)).toBe(MIN_SHARE);
    expect(shareAtPointer("beside", { x: 5000, y: 0 }, box)).toBe(MAX_SHARE);
    expect(shareAtPointer("below", { x: 0, y: -5000 }, box)).toBe(MAX_SHARE);
    expect(shareAtPointer("below", { x: 0, y: 5000 }, box)).toBe(MIN_SHARE);
  });
  it("gives half for an area with no size", () => {
    expect(shareAtPointer("beside", { x: 10, y: 10 }, { left: 0, top: 0, width: 0, height: 0 })).toBe(DEFAULT_SHARE);
  });
});

describe("shareAfterKey", () => {
  it("moves the divider the way the arrow points: left and right beside", () => {
    expect(shareAfterKey("beside", 0.5, "ArrowRight")).toBeCloseTo(0.5 + KEY_STEP);
    expect(shareAfterKey("beside", 0.5, "ArrowLeft")).toBeCloseTo(0.5 - KEY_STEP);
    expect(shareAfterKey("beside", 0.5, "ArrowUp")).toBeNull();
    expect(shareAfterKey("beside", 0.5, "ArrowDown")).toBeNull();
  });
  it("moves it up and down below, where up gives the source (at the bottom) more", () => {
    expect(shareAfterKey("below", 0.5, "ArrowUp")).toBeCloseTo(0.5 + KEY_STEP);
    expect(shareAfterKey("below", 0.5, "ArrowDown")).toBeCloseTo(0.5 - KEY_STEP);
    expect(shareAfterKey("below", 0.5, "ArrowLeft")).toBeNull();
    expect(shareAfterKey("below", 0.5, "ArrowRight")).toBeNull();
  });
  it("gives the least or the most with Home and End, and stops at the limits", () => {
    for (const layout of ["beside", "below"] as const) {
      expect(shareAfterKey(layout, 0.5, "Home")).toBe(MIN_SHARE);
      expect(shareAfterKey(layout, 0.5, "End")).toBe(MAX_SHARE);
    }
    expect(shareAfterKey("beside", MAX_SHARE, "ArrowRight")).toBe(MAX_SHARE);
    expect(shareAfterKey("beside", MIN_SHARE, "ArrowLeft")).toBe(MIN_SHARE);
  });
  it("ignores other keys", () => {
    expect(shareAfterKey("beside", 0.5, "a")).toBeNull();
    expect(shareAfterKey("below", 0.5, "Tab")).toBeNull();
  });
});
