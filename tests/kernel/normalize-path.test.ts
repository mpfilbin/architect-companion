import { describe, expect, it } from "vitest";
import { normalizePath as obsidianNormalizePath } from "obsidian";
import { normalizePath } from "../../src/kernel/normalize-path";

const cases = ["a//b\\c", "/a/b/", "", "///", "a b c", "Café", "Projects/Payments"];

describe("Normalizing a vault path", () => {
  it.each([
    ["a//b\\c", "a/b/c"],
    ["/a/b/", "a/b"],
    ["", "/"],
    ["a b", "a b"],
    ["Café", "Café"],
  ])("turns %j into %j", (path, expected) => {
    expect(normalizePath(path)).toBe(expected);
  });

  it.each(cases)("agrees with the Obsidian stand-in on %j", (path) => {
    expect(normalizePath(path)).toBe(obsidianNormalizePath(path));
  });
});
