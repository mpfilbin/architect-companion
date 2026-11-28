import { describe, expect, it } from "vitest";
import { slugify } from "../../src/domain/slug";

describe("slugify", () => {
  it("lowercases and joins words with dashes", () => {
    expect(slugify("Use a Modular Monolith!")).toBe("use-a-modular-monolith");
  });
  it("falls back to untitled", () => {
    expect(slugify("!!!")).toBe("untitled");
  });
  it("caps the length at 60", () => {
    expect(slugify("a".repeat(80))).toHaveLength(60);
  });
});
