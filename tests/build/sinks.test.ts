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

describe("Reaching the network (C-12)", () => {
  it("uses requestUrl only in the Kroki client", () => {
    expect(filesWith(/\brequestUrl\b/)).toEqual(["infrastructure/obsidian/kroki.ts"]);
  });

  it.each([/\bfetch\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bEventSource\b/, /\bsendBeacon\b/, /\bwindow\.open\(/])("never uses %s", (pattern) => {
    expect(filesWith(pattern)).toEqual([]);
  });
});

describe("Reaching Electron and Node (C-13, C-19)", () => {
  it("requires modules only for the PDF export and the Save dialog", () => {
    expect(filesWith(/\.require\b/)).toEqual(["infrastructure/obsidian/external-saver.ts", "infrastructure/obsidian/pdf.ts"]);
  });

  it("imports none of them directly", () => {
    expect(filesWith(/\bfrom ["']electron["']|\bchild_process\b|\bfrom ["']node:/)).toEqual([]);
  });
});

describe("Turning text into markup or code (C-7)", () => {
  it.each([/\binnerHTML\b/, /\bouterHTML\b/, /\{@html\b/, /\binsertAdjacentHTML\b/, /\bsrcdoc\b/, /\bcreateContextualFragment\b/, /\beval\(/, /\bnew Function\(/])("never uses %s", (pattern) => {
    expect(filesWith(pattern)).toEqual([]);
  });
});

describe("Deleting files (C-8)", () => {
  it("never calls the vault's delete", () => {
    expect(filesWith(/\bvault\.delete\(/)).toEqual([]);
  });

  it("never calls the vault's trash", () => {
    expect(filesWith(/\bvault\.trash\(/)).toEqual([]);
  });
});
