import { describe, expect, it } from "vitest";
import { DEFAULT_SHARE, KEY_STEP, MAX_SHARE, MIN_SHARE, clampShare, shareAfterKey, shareAtPointer } from "../../src/domain/diagram-layout";

describe("Clamping a share of the diagram area", () => {
  describe("when the share is within its limits", () => {
    it("keeps it", () => {
      expect(clampShare(0.4)).toBe(0.4);
    });
  });

  describe("when the share is below the minimum", () => {
    it.each([0, -3])("raises %s to the minimum", (share) => {
      expect(clampShare(share)).toBe(MIN_SHARE);
    });
  });

  describe("when the share is above the maximum", () => {
    it.each([1, 40])("lowers %s to the maximum", (share) => {
      expect(clampShare(share)).toBe(MAX_SHARE);
    });
  });

  describe("when the value is not a number", () => {
    it.each([NaN, Infinity, -Infinity, "0.4", null, undefined, {}, [0.4]])("gives half for %s", (bad) => {
      expect(clampShare(bad)).toBe(DEFAULT_SHARE);
    });
  });
});

describe("Reading the share from the pointer", () => {
  const box = { left: 100, top: 50, width: 800, height: 400 };

  describe("when the layout is beside", () => {
    it("is how far across the area the pointer is", () => {
      expect(shareAtPointer("beside", { x: 500, y: 0 }, box)).toBe(0.5);
    });

    it("ignores the vertical position", () => {
      expect(shareAtPointer("beside", { x: 260, y: 999 }, box)).toBeCloseTo(0.2);
    });

    it("stops at the minimum when the pointer is far to the left", () => {
      expect(shareAtPointer("beside", { x: -500, y: 0 }, box)).toBe(MIN_SHARE);
    });

    it("stops at the maximum when the pointer is far to the right", () => {
      expect(shareAtPointer("beside", { x: 5000, y: 0 }, box)).toBe(MAX_SHARE);
    });
  });

  describe("when the layout is below", () => {
    it("is how far up from the bottom the pointer is, since the source is at the bottom", () => {
      expect(shareAtPointer("below", { x: 0, y: 250 }, box)).toBe(0.5);
    });

    it("gives the source more as the pointer moves up", () => {
      expect(shareAtPointer("below", { x: 0, y: 150 }, box)).toBeCloseTo(0.75);
    });

    it("ignores the horizontal position", () => {
      expect(shareAtPointer("below", { x: 999, y: 370 }, box)).toBeCloseTo(0.2);
    });

    it("stops at the maximum when the pointer is far above", () => {
      expect(shareAtPointer("below", { x: 0, y: -5000 }, box)).toBe(MAX_SHARE);
    });

    it("stops at the minimum when the pointer is far below", () => {
      expect(shareAtPointer("below", { x: 0, y: 5000 }, box)).toBe(MIN_SHARE);
    });
  });

  describe("when the area has no size", () => {
    it("gives half", () => {
      expect(shareAtPointer("beside", { x: 10, y: 10 }, { left: 0, top: 0, width: 0, height: 0 })).toBe(DEFAULT_SHARE);
    });
  });
});

describe("Moving the divider with a key", () => {
  describe("when the layout is beside", () => {
    it("moves right with ArrowRight", () => {
      expect(shareAfterKey("beside", 0.5, "ArrowRight")).toBeCloseTo(0.5 + KEY_STEP);
    });

    it("moves left with ArrowLeft", () => {
      expect(shareAfterKey("beside", 0.5, "ArrowLeft")).toBeCloseTo(0.5 - KEY_STEP);
    });

    it.each(["ArrowUp", "ArrowDown"])("ignores %s", (key) => {
      expect(shareAfterKey("beside", 0.5, key)).toBeNull();
    });

    it("stops at the maximum", () => {
      expect(shareAfterKey("beside", MAX_SHARE, "ArrowRight")).toBe(MAX_SHARE);
    });

    it("stops at the minimum", () => {
      expect(shareAfterKey("beside", MIN_SHARE, "ArrowLeft")).toBe(MIN_SHARE);
    });
  });

  describe("when the layout is below", () => {
    it("gives the source (at the bottom) more with ArrowUp", () => {
      expect(shareAfterKey("below", 0.5, "ArrowUp")).toBeCloseTo(0.5 + KEY_STEP);
    });

    it("gives the source less with ArrowDown", () => {
      expect(shareAfterKey("below", 0.5, "ArrowDown")).toBeCloseTo(0.5 - KEY_STEP);
    });

    it.each(["ArrowLeft", "ArrowRight"])("ignores %s", (key) => {
      expect(shareAfterKey("below", 0.5, key)).toBeNull();
    });
  });

  describe.each(["beside", "below"] as const)("when the layout is %s", (layout) => {
    it("gives the least with Home", () => {
      expect(shareAfterKey(layout, 0.5, "Home")).toBe(MIN_SHARE);
    });

    it("gives the most with End", () => {
      expect(shareAfterKey(layout, 0.5, "End")).toBe(MAX_SHARE);
    });

    it.each(["a", "Tab"])("ignores %s", (key) => {
      expect(shareAfterKey(layout, 0.5, key)).toBeNull();
    });
  });
});
