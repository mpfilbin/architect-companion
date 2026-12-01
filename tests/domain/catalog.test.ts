import { describe, expect, it } from "vitest";
import { CHARACTERISTICS, TENSIONS, characteristicById } from "../../src/domain/catalog";

describe("characteristics catalog", () => {
  it("has unique, kebab-case ids and unique names", () => {
    const ids = CHARACTERISTICS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z]+(-[a-z]+)*$/.test(id))).toBe(true);
    const names = CHARACTERISTICS.map((def) => def.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("gives every entry a category and a definition that is a full sentence", () => {
    for (const def of CHARACTERISTICS) {
      expect(["Operational", "Structural", "Cross-cutting"], def.id).toContain(def.category);
      expect(def.definition.length, def.id).toBeGreaterThan(20);
      expect(def.definition, def.id).toMatch(/\.$/);
    }
  });

  it("includes the attributes people commonly look for", () => {
    for (const id of ["extensibility", "portability", "auditability", "reliability", "resilience", "accessibility", "reusability", "integrity"]) {
      expect(characteristicById(id), id).toBeDefined();
    }
  });
});

describe("tensions", () => {
  it("only name catalog characteristics, with a note, and list each pair once", () => {
    const pairs = new Set<string>();
    for (const tension of TENSIONS) {
      expect(characteristicById(tension.leftId), tension.leftId).toBeDefined();
      expect(characteristicById(tension.rightId), tension.rightId).toBeDefined();
      expect(tension.leftId).not.toBe(tension.rightId);
      expect(tension.note.length).toBeGreaterThan(10);
      const pair = [tension.leftId, tension.rightId].sort().join("|");
      expect(pairs.has(pair), pair).toBe(false);
      pairs.add(pair);
    }
  });

  it("covers the trade-offs the new attributes introduce", () => {
    const has = (a: string, b: string) => TENSIONS.some((t) => (t.leftId === a && t.rightId === b) || (t.leftId === b && t.rightId === a));
    expect(has("extensibility", "simplicity")).toBe(true);
    expect(has("portability", "performance")).toBe(true);
    expect(has("auditability", "performance")).toBe(true);
    expect(has("reliability", "cost")).toBe(true);
    expect(has("accessibility", "cost")).toBe(true);
  });
});
