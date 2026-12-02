import { describe, expect, it } from "vitest";
import { moveById, removeById, replaceById } from "../../src/domain/collections";

describe("replaceById / removeById", () => {
  it("replaces in place, appends when new, and removes", () => {
    const items = [{ id: "a", v: 1 }, { id: "b", v: 2 }];
    expect(replaceById(items, { id: "a", v: 9 })).toEqual([{ id: "a", v: 9 }, { id: "b", v: 2 }]);
    expect(replaceById(items, { id: "c", v: 3 })).toEqual([...items, { id: "c", v: 3 }]);
    expect(removeById(items, "a")).toEqual([{ id: "b", v: 2 }]);
    expect(removeById(items, "zzz")).toEqual(items);
  });
});

describe("moveById", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const ids = (list: { id: string }[]) => list.map((item) => item.id).join("");

  it("moves an item down and up, and does not change the input", () => {
    expect(ids(moveById(items, "a", 2))).toBe("bca");
    expect(ids(moveById(items, "c", 0))).toBe("cab");
    expect(ids(moveById(items, "b", 2))).toBe("acb");
    expect(ids(items)).toBe("abc");
  });

  it("clamps the target to the list", () => {
    expect(ids(moveById(items, "a", 99))).toBe("bca");
    expect(ids(moveById(items, "c", -5))).toBe("cab");
  });

  it("returns the same list for an unknown id or a move to the same place", () => {
    expect(moveById(items, "zzz", 0)).toBe(items);
    expect(moveById(items, "b", 1)).toBe(items);
  });
});
