/**
 * tldraw's fixed palette, and the nearest of its 13 colors to any library color. tldraw's default theme has only these
 * names for a shape's color, so editable imports map every color to one. Pure: no tldraw import.
 */

export const TLDRAW_COLOR_NAMES = [
  "black",
  "grey",
  "light-violet",
  "violet",
  "blue",
  "light-blue",
  "yellow",
  "orange",
  "green",
  "light-green",
  "light-red",
  "red",
  "white",
] as const;

export type TldrawColorName = (typeof TLDRAW_COLOR_NAMES)[number];

/** tldraw's light-theme value for each name (pinned against its own palette by a test). */
export const TLDRAW_COLOR_HEX: Record<TldrawColorName, string> = {
  black: "#1d1d1d",
  grey: "#9fa8b2",
  "light-violet": "#e085f4",
  violet: "#ae3ec9",
  blue: "#4465e9",
  "light-blue": "#4ba1f1",
  yellow: "#f1ac4b",
  orange: "#e16919",
  green: "#099268",
  "light-green": "#4cb05e",
  "light-red": "#f87777",
  red: "#e03131",
  white: "#FFFFFF",
};

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

type Lab = [number, number, number];

function channel(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function lab(hex: string): Lab {
  let digits = hex.slice(1);
  if (digits.length <= 4) digits = [...digits].map((d) => d + d).join("");
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(digits.slice(i, i + 2), 16)));
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const PALETTE_LAB = TLDRAW_COLOR_NAMES.map((name) => [name, lab(TLDRAW_COLOR_HEX[name])] as const);

/** The nearest tldraw color to a hex color (alpha ignored); "none" for transparent; black for anything else. */
export function nearestTldrawColor(color: unknown): TldrawColorName | "none" {
  if (color === "transparent") return "none";
  if (typeof color !== "string" || !HEX_COLOR.test(color)) return "black";
  // A fully transparent color (alpha 00) paints nothing, as "transparent" does.
  if (/^#(?:[0-9a-fA-F]{3}0|[0-9a-fA-F]{6}00)$/.test(color)) return "none";
  const target = lab(color);
  let best: TldrawColorName = "black";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [name, candidate] of PALETTE_LAB) {
    const distance = (candidate[0] - target[0]) ** 2 + (candidate[1] - target[1]) ** 2 + (candidate[2] - target[2]) ** 2;
    if (distance < bestDistance) [best, bestDistance] = [name, distance];
  }
  return best;
}

/** The page color tldraw paints its "semi" fill with (its light theme's `solid`). */
export const TLDRAW_PAGE_HEX = "#fcfffe";

const HATCHED = new Set(["hachure", "cross-hatch", "zigzag"]);

/**
 * The color and fill tldraw should give a shape, from an Excalidraw shape's outline, background and fill style.
 * tldraw paints "semi" with its page color, "fill" with the color itself and "pattern" as hatching, so a white box
 * with a colored outline is that color with "semi", and a colored background is that color with "fill".
 */
export function tldrawStyle(strokeColor: unknown, backgroundColor: unknown, fillStyle: unknown): { color: TldrawColorName; fill: "none" | "semi" | "fill" | "pattern" } {
  const stroke = nearestTldrawColor(strokeColor);
  const outline: TldrawColorName = stroke === "none" ? "black" : stroke;
  const background = nearestTldrawColor(backgroundColor);
  if (background === "none") return { color: outline, fill: "none" };
  if (background === "white") return { color: outline, fill: "semi" };
  return { color: background, fill: typeof fillStyle === "string" && HATCHED.has(fillStyle) ? "pattern" : "fill" };
}
