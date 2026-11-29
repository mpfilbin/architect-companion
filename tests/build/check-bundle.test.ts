import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build script, no types
import { ALLOWED_OCCURRENCES, bundleViolations, isEntryPoint } from "../../scripts/check-bundle.mjs";

const SCRIPT = fileURLToPath(new URL("../../scripts/check-bundle.mjs", import.meta.url));

describe("bundle guard", () => {
  it("passes a bundle with no tldraw CDN reference", () => {
    expect(bundleViolations("var x = 1;")).toEqual([]);
  });

  it("fails when the CDN host appears more often than allowed", () => {
    const text = 'load("https://cdn.tldraw.com/4.2.4/fonts")';
    expect(bundleViolations(text, { "cdn.tldraw.com": 0 })).toEqual(["cdn.tldraw.com appears 1 time(s) (allowed 0)"]);
    expect(bundleViolations(text, { "cdn.tldraw.com": 1 })).toEqual([]);
  });

  it("allows only tldraw's single CDN base URL constant", () => {
    expect(ALLOWED_OCCURRENCES).toEqual({ "cdn.tldraw.com": 1 });
  });

  it("recognises being run as a command, also through a symlinked checkout", () => {
    const url = pathToFileURL(SCRIPT).href;
    expect(isEntryPoint(SCRIPT, url)).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), "ac-bundle-guard-"));
    try {
      const link = join(dir, "check-bundle.mjs");
      symlinkSync(SCRIPT, link);
      expect(isEntryPoint(link, url)).toBe(true);
      expect(isEntryPoint(SCRIPT, pathToFileURL(link).href)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(isEntryPoint(undefined, url)).toBe(false);
    expect(isEntryPoint(join(tmpdir(), "no-such-script.mjs"), url)).toBe(false);
  });
});
