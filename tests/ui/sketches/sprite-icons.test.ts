// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { splitSpriteIcons } from "../../../src/ui/sketches/react/sprite-icons";

const SPRITE =
  `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" fill="none">` +
  `<style><![CDATA[svg>[id]{display:none}svg>[id]:target{display:inline}]]></style>` +
  `<defs><clipPath id="c"><rect width="30" height="30"/></clipPath></defs>` +
  `<path id="one" fill="#000" d="M1 1h2"/>` +
  `<g id="two"><path fill="#000" d="M3 3h4"/></g>` +
  `</svg>`;
// esbuild's dataurl loader: minimal percent-encoding, spaces and quotes left in.
const spriteUrl = `data:image/svg+xml,${SPRITE.replace(/"/g, "'").replace(/[<>#]/g, encodeURIComponent)}`;

function decode(url: string): string {
  expect(url).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/);
  return atob(url.slice(url.indexOf(",") + 1));
}

describe("splitSpriteIcons", () => {
  it("turns each sprite fragment into a standalone base64 SVG safe in an unquoted CSS url()", () => {
    const icons = splitSpriteIcons({ one: `${spriteUrl}#one`, two: `${spriteUrl}#two` });
    const one = decode(icons.one);
    expect(one).toContain('id="one"');
    expect(one).not.toContain('id="two"');
    expect(one).not.toContain("<style");
    expect(one).toContain('viewBox="0 0 30 30"');
    expect(one).toContain('id="c"');
    const two = decode(icons.two);
    expect(two).toContain('id="two"');
    expect(two).not.toContain('id="one"');
  });

  it("leaves URLs it cannot split unchanged", () => {
    const icons = splitSpriteIcons({
      plain: "data:image/svg+xml;base64,AAAA",
      path: "/icons/0_merged.svg#one",
      missing: `${spriteUrl}#nope`,
      broken: "data:image/svg+xml,%3Cnot-svg#one",
    });
    expect(icons).toEqual({
      plain: "data:image/svg+xml;base64,AAAA",
      path: "/icons/0_merged.svg#one",
      missing: `${spriteUrl}#nope`,
      broken: "data:image/svg+xml,%3Cnot-svg#one",
    });
  });
});
