import { describe, expect, it } from "vitest";
import { renamedFileName, slugify } from "../../src/domain/slug";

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

describe("renamedFileName", () => {
  it("is the title's slug with the extension", () => {
    expect(renamedFileName("  Payment Flow ", ".puml", "diagram")).toBe("payment-flow.puml");
    expect(renamedFileName("Map", ".tldr", "sketch")).toBe("map.tldr");
    expect(renamedFileName("???", ".tldr", "sketch")).toBe("untitled.tldr");
  });
  it("refuses a blank title, naming what it is for", () => {
    expect(() => renamedFileName("   ", ".mmd", "diagram")).toThrow("Diagram name is required");
    expect(() => renamedFileName("", ".tldr", "sketch")).toThrow("Sketch name is required");
  });
});
