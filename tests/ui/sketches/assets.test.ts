// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { TLDRAW_ASSET_URLS } from "../../../src/ui/sketches/react/assets";

function urls(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(urls);
  return [];
}

describe("tldraw asset URLs", () => {
  it("cover fonts, icons, translations and embed icons, none of them remote", () => {
    for (const group of ["fonts", "icons", "translations", "embedIcons"]) {
      expect(TLDRAW_ASSET_URLS, group).toHaveProperty(group);
    }
    const all = urls(TLDRAW_ASSET_URLS);
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((url) => /^https?:/i.test(url))).toEqual([]);
  });
});
