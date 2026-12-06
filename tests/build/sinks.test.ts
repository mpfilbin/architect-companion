import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Static guards for the threat model's claims about where the plugin touches the network, Node and the DOM (C-7, C-12,
 * C-13, C-19). They hold today; these tests fail when a change breaks one, so it is reviewed on purpose.
 */
const SRC = fileURLToPath(new URL("../../src", import.meta.url));

function sources(dir = SRC): { file: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx|svelte)$/.test(entry.name) ? [{ file: relative(SRC, path).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }] : [];
  });
}

/** The files whose code (comments included: a mention is a hint to look) matches `pattern`. */
function filesWith(pattern: RegExp): string[] {
  return sources()
    .filter(({ text }) => pattern.test(text))
    .map(({ file }) => file)
    .sort();
}

describe("where the plugin reaches outside itself", () => {
  it("makes network requests only through requestUrl in the Kroki client (C-12)", () => {
    expect(filesWith(/\brequestUrl\b/)).toEqual(["services/kroki.ts"]);
    for (const pattern of [/\bfetch\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bEventSource\b/, /\bsendBeacon\b/, /\bwindow\.open\(/]) {
      expect(filesWith(pattern), String(pattern)).toEqual([]);
    }
  });

  it("reaches Electron and Node only for the PDF export and the Save dialog (C-13, C-19)", () => {
    expect(filesWith(/\.require\b/)).toEqual(["services/pdf.ts", "services/save-outside.ts"]);
    expect(filesWith(/\bfrom ["']electron["']|\bchild_process\b|\bfrom ["']node:/)).toEqual([]);
  });

  it("never turns text into markup or code (C-7)", () => {
    for (const pattern of [/\binnerHTML\b/, /\bouterHTML\b/, /\{@html\b/, /\binsertAdjacentHTML\b/, /\bsrcdoc\b/, /\bcreateContextualFragment\b/, /\beval\(/, /\bnew Function\(/]) {
      expect(filesWith(pattern), String(pattern)).toEqual([]);
    }
  });

  it("deletes through Obsidian's trash, not the vault's delete (C-8)", () => {
    expect(filesWith(/\bvault\.delete\(/)).toEqual([]);
    expect(filesWith(/\bvault\.trash\(/)).toEqual([]);
  });
});
