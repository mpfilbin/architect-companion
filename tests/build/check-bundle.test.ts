import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs build script, no types
import { ALLOWED_OCCURRENCES, bundleViolations } from "../../scripts/check-bundle.mjs";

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
});
