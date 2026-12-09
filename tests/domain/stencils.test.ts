import { describe, expect, it } from "vitest";
import {
  MY_STENCILS, STENCIL_FORMAT, cleanName, counterpartOf, fitPicture, groupFileName, hasPairs, isValidPairId, isValidStencilContent, isValidStencilFolder, listGroups, normalizeStencilFolder, parseGroup,
  serializeGroup, sortGroups, uniqueName, visibleItems, type StencilItem,
} from "../../src/domain/stencils";

const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: { schemaVersion: 2, sequences: {} } };
const pic = (id: string, name: string, pair?: string) => ({ id, name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10, ...(pair ? { pair } : {}) });
const shp = (id: string, name: string, pair?: string) => ({ id, name, kind: "shapes" as const, content: validContent, thumbnail: "data:image/png;base64,AA==", width: 10, height: 10, ...(pair ? { pair } : {}) });
const file = (version: number, extra: object, items: object[]) => JSON.stringify({ format: STENCIL_FORMAT, version, name: "G", ...extra, items });

describe("Cleaning a stencil name", () => {
  it("trims it", () => {
    expect(cleanName("  Lambda ")).toBe("Lambda");
  });

  it("refuses a blank name", () => {
    expect(cleanName("   ")).toBeNull();
  });

  it("refuses a name of 81 characters", () => {
    expect(cleanName("x".repeat(81))).toBeNull();
  });

  it("accepts a name of 80 characters", () => {
    expect(cleanName("x".repeat(80))).toBe("x".repeat(80));
  });
});

describe("Numbering repeated names", () => {
  it("adds (2) to a name that is taken", () => {
    expect(uniqueName("Lambda", (n) => n === "Lambda")).toBe("Lambda (2)");
  });

  it("adds the next number when (2) is taken too", () => {
    expect(uniqueName("Lambda", (n) => n === "Lambda" || n === "Lambda (2)")).toBe("Lambda (3)");
  });

  it("keeps a name that is free", () => {
    expect(uniqueName("New", () => false)).toBe("New");
  });
});

describe("Naming a group's file", () => {
  it("is the group's slug with the stencils extension", () => {
    expect(groupFileName("AWS Icons", () => false)).toBe("aws-icons.stencils.json");
  });

  describe("when another group's name slugifies the same", () => {
    it("keeps both by numbering the file", () => {
      expect(groupFileName("AWS-icons", (f) => f === "aws-icons.stencils.json")).toBe("aws-icons-2.stencils.json");
    });
  });
});

describe("Reading and writing a group", () => {
  describe("when a group is written and read back", () => {
    it("is the same group", () => {
      const group = { name: "G", items: [pic("a", "A")] };
      expect(parseGroup(serializeGroup(group))).toEqual(group);
    });
  });

  describe("when the text is not a group", () => {
    it.each([
      ["not JSON", "nope"],
      ["an empty object", "{}"],
      ["another format", JSON.stringify({ format: "other", version: 1, name: "G", items: [] })],
      ["a version it does not know", JSON.stringify({ format: STENCIL_FORMAT, version: 99, name: "G", items: [] })],
      ["a file without a name", JSON.stringify({ format: STENCIL_FORMAT, version: 1, items: [] })],
    ])("refuses %s", (_case, text) => {
      expect(parseGroup(text)).toBeNull();
    });
  });

  describe("when a hand-edited group has invalid items", () => {
    it("drops the invalid ones and a repeated id, keeping the rest", () => {
      const text = JSON.stringify({ format: STENCIL_FORMAT, version: 1, name: "G", items: [pic("a", "A"), { id: "b", name: "B", kind: "picture" }, { id: "c", name: "C", kind: "shapes", content: {}, thumbnail: "https://x/y.png", width: 1, height: 1 }, pic("a", "dup")] });
      expect(parseGroup(text)!.items.map((i) => i.id)).toEqual(["a"]);
    });

    it("drops a saved-shapes item whose content could not be placed", () => {
      const shapes = (id: string, content: unknown) => ({ id, name: id, kind: "shapes", content, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 });
      expect(parseGroup(file(1, {}, [shapes("ok", validContent), shapes("empty", {})]))!.items.map((i) => i.id)).toEqual(["ok"]);
    });

    it("drops a picture over 2 MB measured in bytes", () => {
      const item = (id: string, svg: string) => ({ id, name: id, kind: "picture", svg, width: 1, height: 1 });
      expect(parseGroup(file(1, {}, [item("ok", "é".repeat(1024)), item("wide", "é".repeat(1024 * 1024 + 1))]))!.items.map((i) => i.id)).toEqual(["ok"]);
    });
  });
});

describe("Sorting and searching groups", () => {
  const groups = () => [{ name: "b", items: [pic("1", "Queue")] }, { name: MY_STENCILS, items: [pic("2", "Queue app")] }, { name: "A", items: [pic("3", "Lambda")] }];

  it("puts My stencils first, then sorts by name", () => {
    expect(sortGroups(groups()).map((g) => g.name)).toEqual([MY_STENCILS, "A", "b"]);
  });

  it("searches names across groups, ignoring case and spaces around the query", () => {
    expect(listGroups(groups(), " QUEUE ").map((l) => [l.group.name, l.items.length])).toEqual([["b", 1], [MY_STENCILS, 1]]);
  });

  it("lists every group for a blank search", () => {
    expect(listGroups(groups(), "").map((l) => l.group)).toEqual(groups());
  });
});

describe("Fitting a picture to the stencil size", () => {
  it("shrinks a large picture to 160 units, keeping its proportions", () => {
    expect(fitPicture(400, 200)).toEqual({ width: 160, height: 80 });
  });

  it("never enlarges a small picture", () => {
    expect(fitPicture(100, 50)).toEqual({ width: 100, height: 50 });
  });

  it("never collapses a very wide picture to nothing", () => {
    expect(fitPicture(100000, 1)).toEqual({ width: 160, height: 1 });
  });

  it("gives a picture with no usable size the full size", () => {
    expect(fitPicture(0, Number.NaN)).toEqual({ width: 160, height: 160 });
  });
});

describe("Validating the stencil folder", () => {
  it.each(["Stencils", "Design/Stencils", "Con tent", "Console", "My stencils (v2)", "Design/2026"])("accepts %j", (folder) => {
    expect(isValidStencilFolder(folder)).toBe(true);
  });

  it.each(["", "  ", "/abs", "../x", "a/./b", "a//b", ".hidden", "a/.b", "a\\b"])("rejects the path %j", (folder) => {
    expect(isValidStencilFolder(folder)).toBe(false);
  });

  // Names the first createFolder would fail on: trailing space or dot, characters a file system refuses, Windows device names.
  it.each(["Stencils ", "a/b ", "What?", "a:b", "x*y", 'q"q', "a<b>", "a|b", "Stencils.", "con", "Design/NUL", "com1.txt", "a\u0001b"])("rejects %j, which a folder could not be created with", (folder) => {
    expect(isValidStencilFolder(folder)).toBe(false);
  });
});

describe("Normalizing the stencil folder", () => {
  it("trims it and drops trailing slashes", () => {
    expect(normalizeStencilFolder("  Stencils/Mine//  ")).toBe("Stencils/Mine");
  });

  describe("when there are hundreds of thousands of trailing slashes", () => {
    it("drops them all", () => {
      expect(normalizeStencilFolder(`a${"/".repeat(300_000)}`)).toBe("a");
    });

    it("is null when nothing else is left", () => {
      expect(normalizeStencilFolder("/".repeat(300_000))).toBeNull();
    });

    it("takes linear time", () => {
      const start = performance.now();
      normalizeStencilFolder(`a${"/".repeat(300_000)}`);
      expect(performance.now() - start).toBeLessThan(2000);
    });
  });
});

describe("Validating stencil content", () => {
  it("accepts content tldraw can place", () => {
    expect(isValidStencilContent(validContent)).toBe(true);
  });

  it("accepts content with no bindings", () => {
    expect(isValidStencilContent({ ...validContent, bindings: undefined })).toBe(true);
  });

  it.each([
    ["an empty object", {}],
    ["null", null],
    ["text", "x"],
    ["a list", []],
    ["shapes that are not a list", { ...validContent, shapes: "no" }],
    ["no assets", { ...validContent, assets: undefined }],
    ["root shape ids that are not a list", { ...validContent, rootShapeIds: {} }],
    ["a schema that is not an object", { ...validContent, schema: 3 }],
    ["bindings that are not a list", { ...validContent, bindings: 3 }],
  ])("rejects %s", (_case, content) => {
    expect(isValidStencilContent(content)).toBe(false);
  });
});

describe("Pairing a picture with saved shapes", () => {
  describe("when a group has pairs and a view", () => {
    const group = { name: "G", view: "shapes" as const, items: [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")] };

    it("writes version 2", () => {
      expect(JSON.parse(serializeGroup(group)).version).toBe(2);
    });

    it("reads back the same group", () => {
      expect(parseGroup(serializeGroup(group))).toEqual(group);
    });
  });

  describe("when a group has no pairs and no view", () => {
    const plain = () => serializeGroup({ name: "G", items: [pic("a", "A")] });

    it("writes version 1", () => {
      expect(JSON.parse(plain()).version).toBe(1);
    });

    it("writes no view", () => {
      expect(JSON.parse(plain())).not.toHaveProperty("view");
    });
  });

  describe("when a group has only a view", () => {
    it("writes version 2", () => {
      expect(JSON.parse(serializeGroup({ name: "G", view: "pictures", items: [pic("a", "A")] })).version).toBe(2);
    });
  });

  describe("when reading versions 1 and 2", () => {
    it("reads a version 1 group", () => {
      expect(parseGroup(file(1, {}, [pic("a", "A")]))!.items).toHaveLength(1);
    });

    it("refuses a version 3 group", () => {
      expect(parseGroup(file(3, {}, []))).toBeNull();
    });
  });

  describe("when pair and view values are invalid", () => {
    const messy = () => parseGroup(file(2, { view: "both" }, [{ ...pic("a", "A"), pair: 5 }, { ...pic("b", "B"), pair: "bad id!" }, { ...pic("c", "C"), pair: "x".repeat(65) }]))!;

    it("keeps the items", () => {
      expect(messy().items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    });

    it("drops the invalid pair ids", () => {
      expect(messy().items.every((i) => i.pair === undefined)).toBe(true);
    });

    it("drops the invalid view", () => {
      expect(messy().view).toBeUndefined();
    });
  });
});

describe("Checking a pair id", () => {
  it.each(["p0", "a-b_C9", "x".repeat(64)])("accepts %j", (id) => {
    expect(isValidPairId(id)).toBe(true);
  });

  it.each(["", "x".repeat(65), "a b", "é", 5, null, undefined])("rejects %j", (id) => {
    expect(isValidPairId(id)).toBe(false);
  });
});

describe("Finding an item's counterpart", () => {
  describe("when exactly one item of the other kind shares its pair id", () => {
    const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];

    it("is the shapes for the picture", () => {
      expect(counterpartOf(items, items[0])).toBe(items[1]);
    });

    it("is the picture for the shapes", () => {
      expect(counterpartOf(items, items[1])).toBe(items[0]);
    });

    it("is none for an item without a pair id", () => {
      expect(counterpartOf(items, items[2])).toBeUndefined();
    });
  });

  describe("when no item of the other kind shares the pair id", () => {
    it("is none", () => {
      const lone = [pic("a", "A", "p0")];
      expect(counterpartOf(lone, lone[0])).toBeUndefined();
    });
  });

  describe("when several items share the pair id", () => {
    it("is none for any of them", () => {
      const twice = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0")];
      expect(twice.map((item) => counterpartOf(twice, item))).toEqual([undefined, undefined, undefined]);
    });
  });
});

describe("Choosing the visible items of a group", () => {
  const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];
  const ids = (view?: "pictures" | "shapes") => visibleItems({ name: "G", items, ...(view ? { view } : {}) }).map((i) => i.id);

  it("shows the pictures of each pair by default, and unpaired items always", () => {
    expect(ids()).toEqual(["a", "c"]);
  });

  it("shows the pictures when the view is pictures", () => {
    expect(ids("pictures")).toEqual(["a", "c"]);
  });

  it("shows the shapes when the view is shapes", () => {
    expect(ids("shapes")).toEqual(["b", "c"]);
  });

  describe("when a pair id is dangling or duplicated", () => {
    it("never hides a stencil", () => {
      const broken = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0"), shp("d", "D", "p9")];
      expect(visibleItems({ name: "G", view: "shapes", items: broken }).map((i) => i.id)).toEqual(["a", "c", "b", "d"]);
    });
  });
});

describe("Checking whether a group has pairs", () => {
  it("has when a picture and shapes share a pair id", () => {
    expect(hasPairs({ name: "G", items: [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")] })).toBe(true);
  });

  it("has none when the pair ids are duplicated or dangling", () => {
    expect(hasPairs({ name: "G", items: [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0"), shp("d", "D", "p9")] })).toBe(false);
  });

  it("has none when no item has a pair id", () => {
    expect(hasPairs({ name: "G", items: [pic("a", "A")] })).toBe(false);
  });
});

describe("Listing groups with their visible stencils", () => {
  const groups = () => [
    { name: "b", items: [pic("1", "Queue")] },
    { name: MY_STENCILS, items: [pic("2", "Queue app")] },
    { name: "Flow", view: "shapes" as const, items: [pic("3", "Condition", "p0"), shp("4", "Condition", "p0"), pic("5", "Solo")] },
  ];

  it("lists each group's visible items, whether it is paired and its view", () => {
    expect(listGroups(groups(), "").map((l) => [l.group.name, l.items.map((i) => i.id), l.paired, l.view])).toEqual([
      ["b", ["1"], false, "pictures"],
      [MY_STENCILS, ["2"], false, "pictures"],
      ["Flow", ["4", "5"], true, "shapes"],
    ]);
  });

  it("matches a search only against the visible version of a pair", () => {
    expect(listGroups(groups(), "cond").map((l) => l.items.map((i) => i.kind))).toEqual([["shapes"]]);
  });

  describe("when a group is empty", () => {
    it("lists it for a blank search", () => {
      expect(listGroups([{ name: "Empty", items: [] }], "")).toHaveLength(1);
    });

    it("leaves it out of a search", () => {
      expect(listGroups([{ name: "Empty", items: [] }], "x")).toHaveLength(0);
    });
  });

  describe("when a group has thousands of paired items", () => {
    const listing = () => {
      const items: StencilItem[] = [];
      for (let i = 0; i < 6000; i++) {
        items.push({ id: `a${i}`, name: `Item ${i}`, kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: `p${i}` } as StencilItem);
        items.push({ id: `b${i}`, name: `Item ${i}`, kind: "shapes", content: {}, thumbnail: "data:image/svg+xml;base64,AAAA", width: 1, height: 1, pair: `p${i}` } as StencilItem);
      }
      return items;
    };

    it("lists them quickly", () => {
      const items = listing();
      const start = performance.now();
      listGroups([{ name: "Big", items, view: "shapes" }], "");
      expect(performance.now() - start).toBeLessThan(1000);
    });

    it("lists one item of each pair", () => {
      expect(listGroups([{ name: "Big", items: listing(), view: "shapes" }], "")[0].items).toHaveLength(6000);
    });

    it("marks the group as paired", () => {
      expect(listGroups([{ name: "Big", items: listing(), view: "shapes" }], "")[0].paired).toBe(true);
    });
  });
});
