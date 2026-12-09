import { describe, expect, it } from "vitest";
import { keepUnknownFields } from "../../src/domain/preserve";

describe("Keeping the fields a file has that this version does not know", () => {
  describe("when the file has keys the new document lacks", () => {
    const onDisk = { name: "old", extra: [1], nested: { a: "old", later: true } };
    const next = { name: "new", nested: { a: "new" } };

    it("keeps them, at every level", () => {
      expect(keepUnknownFields(onDisk, next)).toMatchObject({ extra: [1], nested: { later: true } });
    });

    it("takes the known keys from the new document", () => {
      expect(keepUnknownFields(onDisk, next)).toMatchObject({ name: "new", nested: { a: "new" } });
    });
  });

  describe("when the file is written out", () => {
    it("writes known keys in the new document's order, then the rest", () => {
      expect(JSON.stringify(keepUnknownFields({ z: 1, b: 0, a: 0 }, { a: 2, b: 3 }))).toBe('{"a":2,"b":3,"z":1}');
    });
  });

  describe("when list entries have ids", () => {
    const onDisk = { items: [{ id: "a", mine: 1 }, { id: "b", mine: 2 }, { id: "c", mine: 3 }] };
    const next = { items: [{ id: "c" }, { id: "a" }, { id: "d" }] };

    it("matches entries by id, so reordered ones keep their own fields", () => {
      expect(keepUnknownFields(onDisk, next)).toMatchObject({ items: [{ id: "c", mine: 3 }, { id: "a", mine: 1 }, expect.anything()] });
    });

    it("leaves a new entry as it is", () => {
      expect(keepUnknownFields(onDisk, next)).toMatchObject({ items: [expect.anything(), expect.anything(), { id: "d" }] });
    });

    it("does not bring back an entry the new document removed", () => {
      expect(JSON.stringify(keepUnknownFields(onDisk, next))).not.toContain('"b"');
    });
  });

  describe("when links of different kinds name the same id", () => {
    it("tells them apart", () => {
      const onDisk = { links: [{ kind: "decision", id: "1", why: "d" }, { kind: "requirement", id: "1", why: "r" }] };
      expect(keepUnknownFields(onDisk, { links: [{ kind: "requirement", id: "1" }] })).toEqual({ links: [{ kind: "requirement", id: "1", why: "r" }] });
    });
  });

  describe("when an entry's own kind changes outside a links list", () => {
    it("keeps its unknown fields", () => {
      const onDisk = { blocks: [{ id: "b1", kind: "Layer", state: "retire" }] };
      expect(keepUnknownFields(onDisk, { blocks: [{ id: "b1", kind: "Service" }] })).toEqual({ blocks: [{ id: "b1", kind: "Service", state: "retire" }] });
    });
  });

  describe("when entries share an id", () => {
    it("gives each its own fields, in order", () => {
      expect(keepUnknownFields([{ id: "a", n: 1 }, { id: "a", n: 2 }], [{ id: "a" }, { id: "a" }])).toEqual([{ id: "a", n: 1 }, { id: "a", n: 2 }]);
    });
  });

  describe("when a list has no ids", () => {
    it("takes it from the new document", () => {
      expect(keepUnknownFields({ ids: ["1", "2"] }, { ids: ["2"] })).toEqual({ ids: ["2"] });
    });
  });

  describe("when a value's type changed", () => {
    it("takes an object that became text from the new document", () => {
      expect(keepUnknownFields({ v: { a: 1 } }, { v: "text" })).toEqual({ v: "text" });
    });

    it("takes a number that became an object from the new document", () => {
      expect(keepUnknownFields({ w: 3 }, { w: { b: 1 } })).toEqual({ w: { b: 1 } });
    });

    it("takes a list in place of an object from the new document", () => {
      expect(keepUnknownFields({ a: 1 }, [{ id: "x" }])).toEqual([{ id: "x" }]);
    });
  });

  describe("when there is no file yet", () => {
    it("is the new document", () => {
      expect(keepUnknownFields(null, { a: 1 })).toEqual({ a: 1 });
    });
  });

  describe("when a file has a __proto__ key", () => {
    const merge = () => keepUnknownFields(JSON.parse('{"__proto__":{"polluted":true}}'), { a: 1 }) as Record<string, unknown>;

    it("treats it as data and leaves the result's prototype alone", () => {
      expect(Object.getPrototypeOf(merge())).toBe(Object.prototype);
    });

    it("keeps it as an own key", () => {
      expect(JSON.stringify(merge())).toBe('{"a":1,"__proto__":{"polluted":true}}');
    });

    it("does not pollute other objects", () => {
      merge();
      expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    });
  });
});
