import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build script, no types
import { ALLOWED_OCCURRENCES, KNOWN_HOSTS, bundleViolations, hostsIn, isEntryPoint } from "../../scripts/check-bundle.mjs";

const SCRIPT = fileURLToPath(new URL("../../scripts/check-bundle.mjs", import.meta.url));
const CDN_TEXT = 'load("https://cdn.tldraw.com/4.2.4/fonts")';

describe("Guarding the bundle against tldraw's CDN", () => {
  describe("when the bundle has no CDN reference", () => {
    it("passes", () => {
      expect(bundleViolations("var x = 1;")).toEqual([]);
    });
  });

  describe("when the CDN host appears more often than allowed", () => {
    it("fails, counting the occurrences", () => {
      expect(bundleViolations(CDN_TEXT, { "cdn.tldraw.com": 0 })).toEqual(["cdn.tldraw.com appears 1 time(s) (allowed 0)"]);
    });
  });

  describe("when the CDN host appears as often as allowed", () => {
    it("passes", () => {
      expect(bundleViolations(CDN_TEXT, { "cdn.tldraw.com": 1 })).toEqual([]);
    });
  });

  it("allows only tldraw's single CDN base URL constant", () => {
    expect(ALLOWED_OCCURRENCES).toEqual({ "cdn.tldraw.com": 1 });
  });
});

describe("Checking the hosts a bundle refers to", () => {
  it("lists the CDN among the known hosts", () => {
    expect(KNOWN_HOSTS).toContain("cdn.tldraw.com");
  });

  describe("when every host is known", () => {
    it("passes", () => {
      expect(bundleViolations('fetch("https://kroki.io/x"); var a = "http://www.w3.org/2000/svg";')).toEqual([]);
    });
  });

  describe("when a host is new", () => {
    it("fails, asking for a reason to be listed", () => {
      expect(bundleViolations('fetch("https://assets.tldraw.com/x.woff2")')).toEqual([
        "assets.tldraw.com is not in scripts/bundle-hosts.json: find out what uses it, then list it with a reason",
      ]);
    });
  });

  describe("when the new host is passed as known", () => {
    it("passes", () => {
      expect(bundleViolations('"https://evil.example.net/p"', ALLOWED_OCCURRENCES, ["evil.example.net"])).toEqual([]);
    });
  });
});

describe("Reading hosts from text", () => {
  it("reads them from URLs, ignoring case, ports, paths and a trailing dot", () => {
    expect(hostsIn('a "HTTPS://Kroki.IO:8000/x" b http://tldraw.dev. c https://a.b/c, http://a.b')).toEqual(["a.b", "kroki.io", "tldraw.dev"]);
  });

  it("finds none in text without URLs", () => {
    expect(hostsIn("no urls, just example.com and a:b")).toEqual([]);
  });
});

describe("Listing the hosts a bundle may use", () => {
  const listed = () => JSON.parse(readFileSync(new URL("../../scripts/bundle-hosts.json", import.meta.url), "utf8")).hosts as Record<string, string>;

  it("gives a reason for every host", () => {
    expect(Object.entries(listed()).filter(([, reason]) => reason.length <= 10).map(([host]) => host)).toEqual([]);
  });

  it("keeps the hosts sorted", () => {
    expect(Object.keys(listed())).toEqual([...Object.keys(listed())].sort());
  });
});

describe("Recognising a run as a command", () => {
  const url = pathToFileURL(SCRIPT).href;

  it("recognises the script's own path", () => {
    expect(isEntryPoint(SCRIPT, url)).toBe(true);
  });

  describe("when the checkout is symlinked", () => {
    const linked = () => {
      const dir = mkdtempSync(join(tmpdir(), "ac-bundle-guard-"));
      const link = join(dir, "check-bundle.mjs");
      symlinkSync(SCRIPT, link);
      return { dir, link };
    };

    it("recognises the link as the script", () => {
      const { dir, link } = linked();
      try {
        expect(isEntryPoint(link, url)).toBe(true);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("recognises the script when the module is the link", () => {
      const { dir, link } = linked();
      try {
        expect(isEntryPoint(SCRIPT, pathToFileURL(link).href)).toBe(true);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  it("does not recognise an undefined path", () => {
    expect(isEntryPoint(undefined, url)).toBe(false);
  });

  it("does not recognise a path that does not exist", () => {
    expect(isEntryPoint(join(tmpdir(), "no-such-script.mjs"), url)).toBe(false);
  });
});
