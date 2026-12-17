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
const read = (file: string) => readFileSync(join(STYLES, file), "utf8");

describe("Compiling the stylesheets", () => {
  describe("when compiled for development", () => {
    const css = () => compileStyles() as string;

    it("has the root rules Obsidian reads", () => {
      expect(css()).toContain(".ac-root {");
    });

    it("has the component rules", () => {
      expect(css()).toContain(".ac-badge-purple {");
    });

    it("keeps the partials' scope comments, so styles.css explains itself", () => {
      expect(css()).toContain("Scope: The notes list with its search");
    });

    it("hides Obsidian's own Mermaid zoom control even though it sets display inline", () => {
      expect(css()).toMatch(/\.ac-mermaid-zoom \.pele-zoom \{\s*display: none !important;/);
    });
  });

  describe("when compiled for production", () => {
    const development = () => compileStyles(ENTRY) as string;
    const production = () => compileStyles(ENTRY, { production: true }) as string;
    const rules = (css: string) => css.match(/\{/g)?.length;

    it("has no comments", () => {
      expect(production()).not.toContain("Scope:");
    });

    it("is smaller", () => {
      expect(production().length).toBeLessThan(development().length);
    });

    it("has the same rules", () => {
      expect(rules(production())).toBe(rules(development()));
    });
  });
});

describe("Documenting a partial", () => {
  it.each(files)("%s starts with a comment that says what it styles", (file) => {
    const header = /^\/\*\n \* [^\n]+\.\n \* Scope: [\s\S]*?\n \*\/\n/.exec(read(file));
    expect(header, `${file} must start with a /* ... */ comment: a title line, then "Scope: ..."`).not.toBeNull();
  });
});

describe("Loading the partials", () => {
  it("loads every partial from the entry, so none is left out of styles.css", () => {
    const entry = readFileSync(ENTRY, "utf8");
    const loaded = [...entry.matchAll(/^@use "([^"]+)";$/gm)].map((m) => m[1]);
    const rules = files.filter((file) => !file.startsWith("abstracts/") && file !== "styles.scss");
    const names = rules.map((file) => file.replace(/\/_/, "/").replace(/\.scss$/, ""));
    expect(loaded.sort()).toEqual(names.sort());
  });
});

describe("Keeping abstracts free of rules", () => {
  it.each(files.filter((f) => f.startsWith("abstracts/")))("%s adds nothing to styles.css", (file) => {
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    // A top-level rule would begin a line at column 0 and open a block that is not a mixin.
    expect(text).not.toMatch(/^[.#a-z&\[][^\n{]*\{/m);
  });
});
