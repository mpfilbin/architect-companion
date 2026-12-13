// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { TLDRAW_ASSET_URLS } from "../../../src/infrastructure/tldraw/assets";

function urls(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(urls);
  return [];
}

describe("The bundled tldraw asset URLs", () => {
  it.each(["fonts", "icons", "translations", "embedIcons"])("cover %s", (group) => {
    expect(TLDRAW_ASSET_URLS).toHaveProperty(group);
  });

  it("list more than a few assets", () => {
    expect(urls(TLDRAW_ASSET_URLS).length).toBeGreaterThan(10);
  });

  it("are none of them remote", () => {
    expect(urls(TLDRAW_ASSET_URLS).filter((url) => /^https?:/i.test(url))).toEqual([]);
  });
});
