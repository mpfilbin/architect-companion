import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build script, no types
import { ENTRY, compileStyles } from "../../scripts/build-styles.mjs";

const STYLES = fileURLToPath(new URL("../../src/styles", import.meta.url));

function partials(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? partials(path) : name.endsWith(".scss") ? [path] : [];
  });
}

const files = partials(STYLES).map((path) => relative(STYLES, path));

describe("stylesheets", () => {
  it("compile to the CSS Obsidian reads", () => {
    const css = compileStyles() as string;
    expect(css).toContain(".ac-root {");
    expect(css).toContain(".ac-badge-purple {");
    // The scope comments of the partials are kept, so styles.css explains itself.
    expect(css).toContain("Scope: The notes list with its search");
  });

  it("compile smaller and without comments for production, with the same rules", () => {
    const development = compileStyles(ENTRY) as string;
    const production = compileStyles(ENTRY, { production: true }) as string;
    expect(production).not.toContain("Scope:");
    expect(production.length).toBeLessThan(development.length);
    const rules = (css: string) => css.match(/\{/g)?.length;
    expect(rules(production)).toBe(rules(development));
  });

  it.each(files)("%s starts with a comment that says what it styles", (file) => {
    const text = readFileSync(join(STYLES, file), "utf8");
    const header = /^\/\*\n \* [^\n]+\.\n \* Scope: [\s\S]*?\n \*\/\n/.exec(text);
    expect(header, `${file} must start with a /* ... */ comment: a title line, then "Scope: ..."`).not.toBeNull();
  });

  it("loads every partial from the entry, so none is left out of styles.css", () => {
    const entry = readFileSync(ENTRY, "utf8");
    const loaded = [...entry.matchAll(/^@use "([^"]+)";$/gm)].map((m) => m[1]);
    const rules = files.filter((file) => !file.startsWith("abstracts/") && file !== "styles.scss");
    const names = rules.map((file) => file.replace(/\/_/, "/").replace(/\.scss$/, ""));
    expect(loaded.sort()).toEqual(names.sort());
  });

  it("keeps abstracts free of rules, so loading them adds nothing to styles.css", () => {
    for (const file of files.filter((f) => f.startsWith("abstracts/"))) {
      const text = readFileSync(join(STYLES, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      // A top-level rule would begin a line at column 0 and open a block that is not a mixin.
      expect(text, file).not.toMatch(/^[.#a-z&\[][^\n{]*\{/m);
    }
  });
});
