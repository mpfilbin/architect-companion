// Compiles the plugin's SCSS (src/styles/) into styles.css, the one stylesheet Obsidian reads from the plugin folder.
// styles.css is a build output: edit the partials in src/styles/, never the compiled file.
import { mkdirSync, watch, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile } from "sass";

const root = fileURLToPath(new URL("..", import.meta.url));
export const ENTRY = `${root}src/styles/styles.scss`;
export const OUTPUT = `${root}styles.css`;

/** The compiled CSS, with the scope comment of every partial kept so the output explains itself. */
export function compileStyles(entry = ENTRY) {
  return compile(entry, { style: "expanded", charset: false }).css;
}

/** Compile and write styles.css. Throws (with Sass's message and the file and line) if a partial is wrong. */
export function buildStyles() {
  const css = compileStyles();
  mkdirSync(root, { recursive: true });
  writeFileSync(OUTPUT, css);
  return css;
}

/** Rebuild styles.css whenever a partial changes (npm run dev). A failed rebuild is reported and the watch goes on. */
export function watchStyles() {
  let timer;
  watch(fileURLToPath(new URL("../src/styles", import.meta.url)), { recursive: true }, () => {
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildStyles();
  console.log("[styles] wrote styles.css");
}
