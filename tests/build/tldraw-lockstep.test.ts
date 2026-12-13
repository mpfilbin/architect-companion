import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const json = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

/**
 * The bundled asset map (src/infrastructure/tldraw/assets.ts) comes from @tldraw/assets and overrides tldraw's
 * CDN defaults key by key, so a tldraw release with an asset @tldraw/assets lacks would fall back to the
 * CDN (C-15). Both packages must move together, at one exact version.
 */
describe("Pinning tldraw and @tldraw/assets", () => {
  it("pins tldraw to one exact version", () => {
    expect(json("package.json").dependencies.tldraw).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("pins @tldraw/assets to the same version", () => {
    const { dependencies } = json("package.json");
    expect(dependencies["@tldraw/assets"]).toBe(dependencies.tldraw);
  });
});

describe("Installing tldraw and @tldraw/assets", () => {
  const installed = (name: string) => json(`node_modules/${name}/package.json`).version;

  it("installs @tldraw/assets at tldraw's version", () => {
    expect(installed("@tldraw/assets")).toBe(installed("tldraw"));
  });

  it("installs @tldraw/editor at tldraw's version", () => {
    expect(installed("@tldraw/editor")).toBe(installed("tldraw"));
  });
});
