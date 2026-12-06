import { describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "@tldraw/editor";
import { TLDRAW_COLOR_HEX, TLDRAW_COLOR_NAMES, TLDRAW_PAGE_HEX, nearestTldrawColor, tldrawStyle } from "../../src/domain/tldraw-colors";

it("holds tldraw's own light-theme value for each of its 13 colors", () => {
  expect(TLDRAW_COLOR_NAMES).toHaveLength(13);
  for (const name of TLDRAW_COLOR_NAMES) expect(TLDRAW_COLOR_HEX[name].toLowerCase(), name).toBe(DEFAULT_THEME.colors.light[name].solid.toLowerCase());
});
it("maps library colors to the nearest tldraw color", () => {
  const expected: Record<string, string> = {
    "#5c940d": "light-green", "#c92a2a": "red", "#495057": "black", "#fff": "white", "#ffff": "white", "#228be6": "light-blue", "#326ce5": "blue",
    "#912626": "red", "#40c057": "light-green", "#fd7e14": "orange", "#868e96": "grey", "#000000": "black", "#9c36b5": "violet", "#12b886": "green",
  };
  for (const [hex, name] of Object.entries(expected)) expect(nearestTldrawColor(hex), hex).toBe(name);
});
it("returns every color name for its own value, ignores alpha, and handles non-colors", () => {
  for (const name of TLDRAW_COLOR_NAMES) expect(nearestTldrawColor(TLDRAW_COLOR_HEX[name])).toBe(name);
  expect(nearestTldrawColor("#c92a2a80")).toBe("red");
  // Alpha 00 paints nothing; any other alpha is still the color.
  expect(nearestTldrawColor("#c92a2a00")).toBe("none");
  expect(nearestTldrawColor("#f000")).toBe("none");
  expect(nearestTldrawColor("#c92a2a01")).toBe("red");
  expect(nearestTldrawColor("transparent")).toBe("none");
  for (const junk of ["red", 'red" onload="x', "url(#a)", "#12", "", 5, null, undefined, {}]) expect(nearestTldrawColor(junk), String(junk)).toBe("black");
});

it("pins the page color tldraw paints its semi fill with", () => {
  expect(TLDRAW_PAGE_HEX.toLowerCase()).toBe(DEFAULT_THEME.colors.light.solid.toLowerCase());
});
it("chooses a shape's color and fill the way tldraw paints them", () => {
  // a white box with a colored outline: the outline's color, filled with tldraw's page color ("semi")
  expect(tldrawStyle("#c92a2a", "#fff", "solid")).toEqual({ color: "red", fill: "semi" });
  expect(tldrawStyle("#c92a2a", "#ffffff", "hachure")).toEqual({ color: "red", fill: "semi" });
  // a colored background: that color, filled with it ("fill"), or patterned when hatched
  expect(tldrawStyle("#000000", "#5c940d", "solid")).toEqual({ color: "light-green", fill: "fill" });
  expect(tldrawStyle("#000000", "#5c940d", "hachure")).toEqual({ color: "light-green", fill: "pattern" });
  expect(tldrawStyle("#000000", "#5c940d", "cross-hatch")).toEqual({ color: "light-green", fill: "pattern" });
  // no background: the outline's color, no fill; an outline that is not a color is black
  expect(tldrawStyle("#c92a2a", "transparent", "solid")).toEqual({ color: "red", fill: "none" });
  expect(tldrawStyle("transparent", "transparent", "solid")).toEqual({ color: "black", fill: "none" });
  expect(tldrawStyle("nonsense", "#5c940d", undefined)).toEqual({ color: "light-green", fill: "fill" });
});
