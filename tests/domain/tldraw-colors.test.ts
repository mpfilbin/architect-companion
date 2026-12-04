import { describe, expect, it } from "vitest";
import { DefaultColorThemePalette } from "@tldraw/tlschema";
import { TLDRAW_COLOR_HEX, TLDRAW_COLOR_NAMES, nearestTldrawColor } from "../../src/domain/tldraw-colors";

it("holds tldraw's own light-theme value for each of its 13 colors", () => {
  expect(TLDRAW_COLOR_NAMES).toHaveLength(13);
  for (const name of TLDRAW_COLOR_NAMES) expect(TLDRAW_COLOR_HEX[name].toLowerCase(), name).toBe(DefaultColorThemePalette.lightMode[name].solid.toLowerCase());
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
  expect(nearestTldrawColor("transparent")).toBe("none");
  for (const junk of ["red", 'red" onload="x', "url(#a)", "#12", "", 5, null, undefined, {}]) expect(nearestTldrawColor(junk), String(junk)).toBe("black");
});
