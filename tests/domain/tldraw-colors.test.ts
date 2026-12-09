import { describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "@tldraw/editor";
import { TLDRAW_COLOR_HEX, TLDRAW_COLOR_NAMES, TLDRAW_PAGE_HEX, nearestTldrawColor, tldrawStyle } from "../../src/domain/tldraw-colors";

describe("The tldraw colors", () => {
  it("are tldraw's 13", () => {
    expect(TLDRAW_COLOR_NAMES).toHaveLength(13);
  });

  it.each(TLDRAW_COLOR_NAMES)("hold tldraw's own light-theme value for %s", (name) => {
    expect(TLDRAW_COLOR_HEX[name].toLowerCase()).toBe(DEFAULT_THEME.colors.light[name].solid.toLowerCase());
  });

  it("pin the page color tldraw paints its semi fill with", () => {
    expect(TLDRAW_PAGE_HEX.toLowerCase()).toBe(DEFAULT_THEME.colors.light.solid.toLowerCase());
  });
});

describe("Finding the nearest tldraw color", () => {
  describe("when the value is a library color", () => {
    it.each([
      ["#5c940d", "light-green"], ["#c92a2a", "red"], ["#495057", "black"], ["#fff", "white"], ["#ffff", "white"],
      ["#228be6", "light-blue"], ["#326ce5", "blue"], ["#912626", "red"], ["#40c057", "light-green"], ["#fd7e14", "orange"],
      ["#868e96", "grey"], ["#000000", "black"], ["#9c36b5", "violet"], ["#12b886", "green"],
    ])("maps %s to %s", (hex, name) => {
      expect(nearestTldrawColor(hex)).toBe(name);
    });
  });

  describe("when the value is one of tldraw's own colors", () => {
    it.each(TLDRAW_COLOR_NAMES)("returns %s for its own value", (name) => {
      expect(nearestTldrawColor(TLDRAW_COLOR_HEX[name])).toBe(name);
    });
  });

  describe("when the value has an alpha", () => {
    it("ignores a partial alpha", () => {
      expect(nearestTldrawColor("#c92a2a80")).toBe("red");
    });

    it("treats the faintest non-zero alpha as the color", () => {
      expect(nearestTldrawColor("#c92a2a01")).toBe("red");
    });

    it.each(["#c92a2a00", "#f000"])("treats the zero alpha in %s as painting nothing", (hex) => {
      expect(nearestTldrawColor(hex)).toBe("none");
    });
  });

  describe("when the value is transparent", () => {
    it("is none", () => {
      expect(nearestTldrawColor("transparent")).toBe("none");
    });
  });

  describe("when the value is not a color", () => {
    it.each(["red", 'red" onload="x', "url(#a)", "#12", "", 5, null, undefined, {}])("is black for %s", (junk) => {
      expect(nearestTldrawColor(junk)).toBe("black");
    });
  });
});

describe("Choosing a shape's color and fill the way tldraw paints them", () => {
  describe("when the box is white with a colored outline", () => {
    it("uses the outline's color with tldraw's semi fill, for #fff", () => {
      expect(tldrawStyle("#c92a2a", "#fff", "solid")).toEqual({ color: "red", fill: "semi" });
    });

    it("uses the outline's color with tldraw's semi fill, for #ffffff hachured", () => {
      expect(tldrawStyle("#c92a2a", "#ffffff", "hachure")).toEqual({ color: "red", fill: "semi" });
    });
  });

  describe("when the box has a colored background", () => {
    it("uses that color, filled with it, when solid", () => {
      expect(tldrawStyle("#000000", "#5c940d", "solid")).toEqual({ color: "light-green", fill: "fill" });
    });

    it("uses that color with a pattern when hachured", () => {
      expect(tldrawStyle("#000000", "#5c940d", "hachure")).toEqual({ color: "light-green", fill: "pattern" });
    });

    it("uses that color with a pattern when cross-hatched", () => {
      expect(tldrawStyle("#000000", "#5c940d", "cross-hatch")).toEqual({ color: "light-green", fill: "pattern" });
    });

    it("fills it when the style is not given", () => {
      expect(tldrawStyle("nonsense", "#5c940d", undefined)).toEqual({ color: "light-green", fill: "fill" });
    });
  });

  describe("when the box has no background", () => {
    it("uses the outline's color with no fill", () => {
      expect(tldrawStyle("#c92a2a", "transparent", "solid")).toEqual({ color: "red", fill: "none" });
    });

    it("is black with no fill when the outline is not a color either", () => {
      expect(tldrawStyle("transparent", "transparent", "solid")).toEqual({ color: "black", fill: "none" });
    });
  });
});
