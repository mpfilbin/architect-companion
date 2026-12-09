// Compiles the plugin's SCSS (src/styles/) into styles.css, the one stylesheet Obsidian reads from the plugin folder.
// styles.css is a build output: edit the partials in src/styles/, never the compiled file.
import { mkdirSync, realpathSync, watch, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile } from "sass";

const root = fileURLToPath(new URL("..", import.meta.url));
export const ENTRY = `${root}src/styles/styles.scss`;
export const OUTPUT = `${root}styles.css`;

/**
 * The compiled CSS. Expanded keeps the scope comment of every partial, so a development build explains itself; a
 * production build is compressed, so the plugin ships no comments and a smaller file.
 */
export function compileStyles(entry = ENTRY, { production = false } = {}) {
  return compile(entry, { style: production ? "compressed" : "expanded", charset: false }).css;
}

/** Compile and write styles.css. Throws (with Sass's message and the file and line) if a partial is wrong. */
export function buildStyles({ production = false } = {}) {
  const css = compileStyles(ENTRY, { production });
  mkdirSync(root, { recursive: true });
  writeFileSync(OUTPUT, css);
  return css;
}

/** Rebuild styles.css whenever a partial changes (npm run dev). A failed rebuild is reported and the watch goes on. */
export function watchStyles() {
  let timer;
  const watcher = watch(fileURLToPath(new URL("../src/styles", import.meta.url)), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        buildStyles();
        console.log("[styles] rebuilt styles.css");
      } catch (error) {
        console.error(`[styles] ${error.message}`);
      }
    }, 50);
  });
  watcher.on("error", (error) => console.error(`[styles] the watcher stopped, restart npm run dev: ${error.message}`));
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  buildStyles({ production: process.argv[2] === "production" });
  console.log("[styles] wrote styles.css");
}
