import { describe, expect, it } from "vitest";
import { CHARACTERISTICS, TENSIONS, characteristicById } from "../../src/domain/catalog";

const hasTension = (a: string, b: string) =>
  TENSIONS.some((t) => (t.leftId === a && t.rightId === b) || (t.leftId === b && t.rightId === a));

describe("The characteristics catalog", () => {
  it("has unique ids", () => {
    const ids = CHARACTERISTICS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("writes every id in kebab-case", () => {
    expect(CHARACTERISTICS.map((def) => def.id).filter((id) => !/^[a-z]+(-[a-z]+)*$/.test(id))).toEqual([]);
  });

  it("has unique names", () => {
    const names = CHARACTERISTICS.map((def) => def.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("puts every entry in a known category", () => {
    expect(CHARACTERISTICS.filter((def) => !["Operational", "Structural", "Cross-cutting"].includes(def.category)).map((def) => def.id)).toEqual([]);
  });

  it("gives every entry a definition of more than 20 characters", () => {
    expect(CHARACTERISTICS.filter((def) => def.definition.length <= 20).map((def) => def.id)).toEqual([]);
  });

  it("ends every definition in a full stop", () => {
    expect(CHARACTERISTICS.filter((def) => !/\.$/.test(def.definition)).map((def) => def.id)).toEqual([]);
  });

  it.each(["extensibility", "portability", "auditability", "reliability", "resilience", "accessibility", "reusability", "integrity"])(
    "includes %s, an attribute people commonly look for",
    (id) => {
      expect(characteristicById(id)).toBeDefined();
    },
  );
});

describe("The tensions between characteristics", () => {
  it("only name catalog characteristics on the left", () => {
    expect(TENSIONS.filter((t) => !characteristicById(t.leftId)).map((t) => t.leftId)).toEqual([]);
  });

  it("only name catalog characteristics on the right", () => {
    expect(TENSIONS.filter((t) => !characteristicById(t.rightId)).map((t) => t.rightId)).toEqual([]);
  });

  it("never set a characteristic against itself", () => {
    expect(TENSIONS.filter((t) => t.leftId === t.rightId)).toEqual([]);
  });

  it("explain every tension in a note of more than 10 characters", () => {
    expect(TENSIONS.filter((t) => t.note.length <= 10).map((t) => t.leftId)).toEqual([]);
  });

  it("list each pair once", () => {
    const pairs = TENSIONS.map((t) => [t.leftId, t.rightId].sort().join("|"));
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it.each([
    ["extensibility", "simplicity"],
    ["portability", "performance"],
    ["auditability", "performance"],
    ["reliability", "cost"],
    ["accessibility", "cost"],
  ])("covers the trade-off between %s and %s that the new attributes introduce", (a, b) => {
    expect(hasTension(a, b)).toBe(true);
  });
});
