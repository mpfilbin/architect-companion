import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const json = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

/**
 * The bundled asset map (src/ui/sketches/react/assets.ts) comes from @tldraw/assets and overrides tldraw's
 * CDN defaults key by key, so a tldraw release with an asset @tldraw/assets lacks would fall back to the
 * CDN (C-15). Both packages must move together, at one exact version.
 */
describe("tldraw and @tldraw/assets", () => {
  it("are pinned to the same exact version", () => {
    const { dependencies } = json("package.json");
    expect(dependencies.tldraw).toMatch(/^\d+\.\d+\.\d+$/);
    expect(dependencies["@tldraw/assets"]).toBe(dependencies.tldraw);
  });

  it("are installed at the same version", () => {
    const tldraw = json("node_modules/tldraw/package.json").version;
    expect(json("node_modules/@tldraw/assets/package.json").version).toBe(tldraw);
    expect(json("node_modules/@tldraw/editor/package.json").version).toBe(tldraw);
  });
});
