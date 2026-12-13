// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { splitSpriteIcons } from "../../../src/infrastructure/tldraw/sprite-icons";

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

describe("Splitting a sprite into icons", () => {
  describe("when the URLs point at fragments of a sprite", () => {
    const split = () => {
      const icons = splitSpriteIcons({ one: `${spriteUrl}#one`, two: `${spriteUrl}#two` });
      return { one: decode(icons.one), two: decode(icons.two) };
    };

    it("makes each a standalone base64 SVG, safe in an unquoted CSS url()", () => {
      expect(split().one).toContain('id="one"');
    });

    it("leaves out the other fragments", () => {
      expect(split().one).not.toContain('id="two"');
    });

    it("drops the sprite's style", () => {
      expect(split().one).not.toContain("<style");
    });

    it("sets a viewBox from the sprite's size", () => {
      expect(split().one).toContain('viewBox="0 0 30 30"');
    });

    it("keeps shared definitions", () => {
      expect(split().one).toContain('id="c"');
    });

    it("makes the second icon from its own fragment", () => {
      expect(split().two).toContain('id="two"');
    });

    it("leaves the first fragment out of the second", () => {
      expect(split().two).not.toContain('id="one"');
    });
  });

  describe("when a URL cannot be split", () => {
    it.each([
      ["a plain data URL", "data:image/svg+xml;base64,AAAA"],
      ["a path", "/icons/0_merged.svg#one"],
      ["a fragment the sprite lacks", `${spriteUrl}#nope`],
      ["a broken sprite", "data:image/svg+xml,%3Cnot-svg#one"],
    ])("leaves %s unchanged", (_what, url) => {
      expect(splitSpriteIcons({ icon: url }).icon).toBe(url);
    });
  });
});
