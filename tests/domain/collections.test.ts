import { describe, expect, it } from "vitest";
import { moveById, removeById, replaceById } from "../../src/domain/collections";

const items = () => [{ id: "a", v: 1 }, { id: "b", v: 2 }];

describe("Replacing an item by id", () => {
  describe("when an item has that id", () => {
    it("replaces it in place", () => {
      expect(replaceById(items(), { id: "a", v: 9 })).toEqual([{ id: "a", v: 9 }, { id: "b", v: 2 }]);
    });
  });

  describe("when no item has that id", () => {
    it("appends the item", () => {
      expect(replaceById(items(), { id: "c", v: 3 })).toEqual([...items(), { id: "c", v: 3 }]);
    });
  });
});

describe("Removing an item by id", () => {
  describe("when an item has that id", () => {
    it("removes it", () => {
      expect(removeById(items(), "a")).toEqual([{ id: "b", v: 2 }]);
    });
  });

  describe("when no item has that id", () => {
    it("returns the same items", () => {
      expect(removeById(items(), "zzz")).toEqual(items());
    });
  });
});

describe("Moving an item by id", () => {
  const ids = (list: { id: string }[]) => list.map((item) => item.id).join("");
  const abc = () => [{ id: "a" }, { id: "b" }, { id: "c" }];

  describe("when the item moves to a later place", () => {
    it("puts it there", () => {
      expect(ids(moveById(abc(), "a", 2))).toBe("bca");
    });

    it("moves a middle item to the end", () => {
      expect(ids(moveById(abc(), "b", 2))).toBe("acb");
    });
  });

  describe("when the item moves to an earlier place", () => {
    it("puts it there", () => {
      expect(ids(moveById(abc(), "c", 0))).toBe("cab");
    });
  });

  describe("when the target is past the end of the list", () => {
    it("clamps it to the last place", () => {
      expect(ids(moveById(abc(), "a", 99))).toBe("bca");
    });
  });

  describe("when the target is before the start of the list", () => {
    it("clamps it to the first place", () => {
      expect(ids(moveById(abc(), "c", -5))).toBe("cab");
    });
  });

  describe("when the id is unknown", () => {
    it("returns the same list", () => {
      const list = abc();
      expect(moveById(list, "zzz", 0)).toBe(list);
    });
  });

  describe("when the item moves to the place it is in", () => {
    it("returns the same list", () => {
      const list = abc();
      expect(moveById(list, "b", 1)).toBe(list);
    });
  });

  describe("when the list is moved", () => {
    it("does not change the input", () => {
      const list = abc();
      moveById(list, "a", 2);
      expect(ids(list)).toBe("abc");
    });
  });
});
