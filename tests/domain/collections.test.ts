import { describe, expect, it } from "vitest";
import { removeById, replaceById } from "../../src/domain/collections";

describe("replaceById / removeById", () => {
  it("replaces in place, appends when new, and removes", () => {
    const items = [{ id: "a", v: 1 }, { id: "b", v: 2 }];
    expect(replaceById(items, { id: "a", v: 9 })).toEqual([{ id: "a", v: 9 }, { id: "b", v: 2 }]);
    expect(replaceById(items, { id: "c", v: 3 })).toEqual([...items, { id: "c", v: 3 }]);
    expect(removeById(items, "a")).toEqual([{ id: "b", v: 2 }]);
    expect(removeById(items, "zzz")).toEqual(items);
  });
});
