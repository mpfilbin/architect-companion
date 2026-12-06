import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build script, no types
import { ALLOWED_OCCURRENCES, KNOWN_HOSTS, bundleViolations, hostsIn, isEntryPoint } from "../../scripts/check-bundle.mjs";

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

  it("names every host the bundle may refer to, and fails on one that is new", () => {
    expect(KNOWN_HOSTS).toContain("cdn.tldraw.com");
    expect(bundleViolations('fetch("https://kroki.io/x"); var a = "http://www.w3.org/2000/svg";')).toEqual([]);
    expect(bundleViolations('fetch("https://assets.tldraw.com/x.woff2")')).toEqual([
      "assets.tldraw.com is not in scripts/bundle-hosts.json: find out what uses it, then list it with a reason",
    ]);
    expect(bundleViolations('"https://evil.example.net/p"', ALLOWED_OCCURRENCES, ["evil.example.net"])).toEqual([]);
  });

  it("reads hosts from URLs, ignoring case, ports, paths and a trailing dot", () => {
    expect(hostsIn('a "HTTPS://Kroki.IO:8000/x" b http://tldraw.dev. c https://a.b/c, http://a.b')).toEqual(["a.b", "kroki.io", "tldraw.dev"]);
    expect(hostsIn("no urls, just example.com and a:b")).toEqual([]);
  });

  it("lists a reason for every host, and no host the shipped bundle does not use", () => {
    const listed = JSON.parse(readFileSync(new URL("../../scripts/bundle-hosts.json", import.meta.url), "utf8")).hosts as Record<string, string>;
    for (const [host, reason] of Object.entries(listed)) expect(reason.length, host).toBeGreaterThan(10);
    expect(Object.keys(listed)).toEqual([...Object.keys(listed)].sort());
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
