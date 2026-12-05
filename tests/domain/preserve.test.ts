import { describe, expect, it } from "vitest";
import { keepUnknownFields } from "../../src/domain/preserve";

describe("keepUnknownFields", () => {
  it("keeps keys only the file has, at every level, and takes known keys from the new document", () => {
    const onDisk = { name: "old", extra: [1], nested: { a: "old", later: true } };
    const next = { name: "new", nested: { a: "new" } };
    expect(keepUnknownFields(onDisk, next)).toEqual({ name: "new", extra: [1], nested: { a: "new", later: true } });
  });

  it("writes known keys in the new document's order, then the rest", () => {
    expect(JSON.stringify(keepUnknownFields({ z: 1, b: 0, a: 0 }, { a: 2, b: 3 }))).toBe('{"a":2,"b":3,"z":1}');
  });

  it("matches list entries by id, so they keep their own fields when reordered and stay removed", () => {
    const onDisk = { items: [{ id: "a", mine: 1 }, { id: "b", mine: 2 }, { id: "c", mine: 3 }] };
    const next = { items: [{ id: "c" }, { id: "a" }, { id: "d" }] };
    expect(keepUnknownFields(onDisk, next)).toEqual({ items: [{ id: "c", mine: 3 }, { id: "a", mine: 1 }, { id: "d" }] });
  });

  it("tells links of different kinds apart when they name the same id", () => {
    const onDisk = { links: [{ kind: "decision", id: "1", why: "d" }, { kind: "requirement", id: "1", why: "r" }] };
    expect(keepUnknownFields(onDisk, { links: [{ kind: "requirement", id: "1" }] })).toEqual({ links: [{ kind: "requirement", id: "1", why: "r" }] });
  });

  it("keeps an entry's unknown fields when its own `kind` changes, outside a links list", () => {
    const onDisk = { blocks: [{ id: "b1", kind: "Layer", state: "retire" }] };
    expect(keepUnknownFields(onDisk, { blocks: [{ id: "b1", kind: "Service" }] })).toEqual({ blocks: [{ id: "b1", kind: "Service", state: "retire" }] });
  });

  it("gives entries that share an id their own fields, in order", () => {
    expect(keepUnknownFields([{ id: "a", n: 1 }, { id: "a", n: 2 }], [{ id: "a" }, { id: "a" }])).toEqual([{ id: "a", n: 1 }, { id: "a", n: 2 }]);
  });

  it("takes lists without ids, and values whose type changed, from the new document", () => {
    expect(keepUnknownFields({ ids: ["1", "2"], v: { a: 1 }, w: 3 }, { ids: ["2"], v: "text", w: { b: 1 } })).toEqual({ ids: ["2"], v: "text", w: { b: 1 } });
    expect(keepUnknownFields(null, { a: 1 })).toEqual({ a: 1 });
    expect(keepUnknownFields({ a: 1 }, [{ id: "x" }])).toEqual([{ id: "x" }]);
  });

  it("treats a __proto__ key in a file as data", () => {
    const result = keepUnknownFields(JSON.parse('{"__proto__":{"polluted":true}}'), { a: 1 }) as Record<string, unknown>;
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(JSON.stringify(result)).toBe('{"a":1,"__proto__":{"polluted":true}}');
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });
});
