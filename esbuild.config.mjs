import esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import { readFile } from "node:fs/promises";
import process from "process";
import { buildStyles, watchStyles } from "./scripts/build-styles.mjs";

const production = process.argv[2] === "production";

/**
 * tldraw loads fonts, icons and translations from its CDN unless given URLs. Inline every file under
 * @tldraw/assets as a data URL so the plugin never fetches them (threat model C-15).
 */
const tldrawAssetsAsDataUrls = {
  name: "tldraw-assets-data-urls",
  setup(build) {
    build.onLoad({ filter: /[\\/]@tldraw[\\/]assets[\\/].+\.(woff2?|svg|png|json)$/ }, async (args) => ({
      contents: await readFile(args.path),
      loader: "dataurl",
    }));
  },
};

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  minify: production,
  // React + tldraw are large; shake out unused code.
  treeShaking: true,
  define: { "process.env.NODE_ENV": JSON.stringify(production ? "production" : "development") },
  // tldraw/tldraw.css is imported as text and injected only while a sketch is open (src/infrastructure/tldraw/tldraw-css.ts).
  loader: { ".css": "text" },
  outfile: "main.js",
  plugins: [
    tldrawAssetsAsDataUrls,
    esbuildSvelte({
      compilerOptions: { css: "injected" },
    }),
  ],
});

// styles.css is compiled from src/styles/ (SCSS); Obsidian reads it from the plugin folder next to main.js.
try {
  buildStyles({ production });
} catch (error) {
  // A typo in a partial must not end `npm run dev`: report it, and the watcher rebuilds when it is fixed.
  if (production) throw error;
  console.error(`[styles] ${error.message}`);
}

if (production) {
  await context.rebuild();
  process.exit(0);
} else {
  watchStyles();
  await context.watch();
}
