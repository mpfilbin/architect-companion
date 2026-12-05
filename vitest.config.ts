import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/**
 * Production inlines every @tldraw/assets file as a data URL (esbuild.config.mjs). Vite would import its
 * translation .json files as objects instead, so resolve them as asset URLs, like the fonts and icons.
 */
const tldrawAssetJsonAsUrl: Plugin = {
  name: "tldraw-asset-json-as-url",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (!source.endsWith(".json") || !importer || !/[\\/]@tldraw[\\/]assets[\\/]/.test(importer)) return null;
    const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
    return resolved ? `${resolved.id}?url` : null;
  },
};

export default defineConfig({
  plugins: [tldrawAssetJsonAsUrl, svelte({ compilerOptions: { css: "injected" } })],
  resolve: {
    alias: {
      // The real package is types-only; see tests/support/obsidian.ts.
      obsidian: fileURLToPath(new URL("./tests/support/obsidian.ts", import.meta.url)),
    },
    // Resolve Svelte's client runtime so components can be mounted in jsdom.
    conditions: ["browser"],
  },
  test: {
    environment: "node",
    setupFiles: ["tests/support/match-media.ts", "tests/support/range-rects.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,svelte}"],
      exclude: ["src/plugin-contract.ts"],
    },
  },
});
