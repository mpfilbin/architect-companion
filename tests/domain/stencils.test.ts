import { describe, expect, it } from "vitest";
import {
  MY_STENCILS, STENCIL_FORMAT, cleanName, counterpartOf, fitPicture, groupFileName, hasPairs, isValidPairId, isValidStencilContent, isValidStencilFolder, listGroups, normalizeStencilFolder, parseGroup,
  serializeGroup, sortGroups, uniqueName, visibleItems, type StencilItem,
} from "../../src/domain/stencils";

describe("stencils", () => {
  const pic = (id: string, name: string, pair?: string) => ({ id, name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10, ...(pair ? { pair } : {}) });
  const shp = (id: string, name: string, pair?: string) => ({ id, name, kind: "shapes" as const, content: validContent, thumbnail: "data:image/png;base64,AA==", width: 10, height: 10, ...(pair ? { pair } : {}) });

  it("cleans names", () => {
    expect(cleanName("  Lambda ")).toBe("Lambda");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(81))).toBeNull();
    expect(cleanName("x".repeat(80))).toBe("x".repeat(80));
  });
  it("numbers repeated names", () => {
    expect(uniqueName("Lambda", (n) => n === "Lambda")).toBe("Lambda (2)");
    expect(uniqueName("Lambda", (n) => n === "Lambda" || n === "Lambda (2)")).toBe("Lambda (3)");
    expect(uniqueName("New", () => false)).toBe("New");
  });
  it("keeps two groups whose names slugify the same", () => {
    expect(groupFileName("AWS Icons", () => false)).toBe("aws-icons.stencils.json");
    expect(groupFileName("AWS-icons", (f) => f === "aws-icons.stencils.json")).toBe("aws-icons-2.stencils.json");
  });
  it("round-trips a group, and rejects what is not one", () => {
    const group = { name: "G", items: [pic("a", "A")] };
    expect(parseGroup(serializeGroup(group))).toEqual(group);
    for (const bad of ["nope", "{}", JSON.stringify({ format: "other", version: 1, name: "G", items: [] }), JSON.stringify({ format: STENCIL_FORMAT, version: 99, name: "G", items: [] }), JSON.stringify({ format: STENCIL_FORMAT, version: 1, items: [] })]) {
      expect(parseGroup(bad), bad).toBeNull();
    }
  });
  it("drops only the invalid items of a hand-edited group", () => {
    const text = JSON.stringify({ format: STENCIL_FORMAT, version: 1, name: "G", items: [pic("a", "A"), { id: "b", name: "B", kind: "picture" }, { id: "c", name: "C", kind: "shapes", content: {}, thumbnail: "https://x/y.png", width: 1, height: 1 }, pic("a", "dup")] });
    expect(parseGroup(text)!.items.map((i) => i.id)).toEqual(["a"]);
  });
  it("sorts My stencils first, and searches names across groups", () => {
    const groups = [{ name: "b", items: [pic("1", "Queue")] }, { name: MY_STENCILS, items: [pic("2", "Queue app")] }, { name: "A", items: [pic("3", "Lambda")] }];
    expect(sortGroups(groups).map((g) => g.name)).toEqual([MY_STENCILS, "A", "b"]);
    expect(listGroups(groups, " QUEUE ").map((l) => [l.group.name, l.items.length])).toEqual([["b", 1], [MY_STENCILS, 1]]);
    expect(listGroups(groups, "").map((l) => l.group)).toEqual(groups);
  });
  it("fits pictures to 160 units, never enlarging, never collapsing", () => {
    expect(fitPicture(400, 200)).toEqual({ width: 160, height: 80 });
    expect(fitPicture(100, 50)).toEqual({ width: 100, height: 50 });
    expect(fitPicture(100000, 1)).toEqual({ width: 160, height: 1 });
    expect(fitPicture(0, Number.NaN)).toEqual({ width: 160, height: 160 });
  });
  it("validates the stencil folder", () => {
    for (const ok of ["Stencils", "Design/Stencils"]) expect(isValidStencilFolder(ok), ok).toBe(true);
    for (const bad of ["", "  ", "/abs", "../x", "a/./b", "a//b", ".hidden", "a/.b", "a\\b"]) expect(isValidStencilFolder(bad), bad).toBe(false);
    // Names the first createFolder would fail on: trailing space or dot, characters a file system refuses, Windows device names.
    for (const bad of ["Stencils ", "a/b ", "What?", "a:b", "x*y", 'q"q', "a<b>", "a|b", "Stencils.", "con", "Design/NUL", "com1.txt", "a\u0001b"]) expect(isValidStencilFolder(bad), bad).toBe(false);
    for (const ok of ["Con tent", "Console", "My stencils (v2)", "Design/2026"]) expect(isValidStencilFolder(ok), ok).toBe(true);
  });
  const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: { schemaVersion: 2, sequences: {} } };
  it("accepts only content tldraw can place", () => {
    expect(isValidStencilContent(validContent)).toBe(true);
    expect(isValidStencilContent({ ...validContent, bindings: undefined })).toBe(true);
    for (const bad of [{}, null, "x", [], { ...validContent, shapes: "no" }, { ...validContent, assets: undefined }, { ...validContent, rootShapeIds: {} }, { ...validContent, schema: 3 }, { ...validContent, bindings: 3 }]) {
      expect(isValidStencilContent(bad), JSON.stringify(bad)).toBe(false);
    }
  });
  it("drops a saved-shapes item whose content could not be placed", () => {
    const shapes = (id: string, content: unknown) => ({ id, name: id, kind: "shapes", content, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 });
    const text = JSON.stringify({ format: STENCIL_FORMAT, version: 1, name: "G", items: [shapes("ok", validContent), shapes("empty", {})] });
    expect(parseGroup(text)!.items.map((i) => i.id)).toEqual(["ok"]);
  });
  it("drops a picture over 2 MB measured in bytes", () => {
    const item = (id: string, svg: string) => ({ id, name: id, kind: "picture", svg, width: 1, height: 1 });
    const text = JSON.stringify({ format: STENCIL_FORMAT, version: 1, name: "G", items: [item("ok", "é".repeat(1024)), item("wide", "é".repeat(1024 * 1024 + 1))] });
    expect(parseGroup(text)!.items.map((i) => i.id)).toEqual(["ok"]);
  });

  it("round-trips pairs and a view, writing version 2 only when needed", () => {
    const group = { name: "G", view: "shapes" as const, items: [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")] };
    const text = serializeGroup(group);
    expect(JSON.parse(text).version).toBe(2);
    expect(parseGroup(text)).toEqual(group);
    const plain = serializeGroup({ name: "G", items: [pic("a", "A")] });
    expect(JSON.parse(plain).version).toBe(1);
    expect(JSON.parse(plain)).not.toHaveProperty("view");
    expect(JSON.parse(serializeGroup({ name: "G", view: "pictures", items: [pic("a", "A")] })).version).toBe(2);
  });
  it("reads version 1 and 2, and drops invalid pair and view values but keeps the items", () => {
    const file = (version: number, extra: object, items: object[]) => JSON.stringify({ format: STENCIL_FORMAT, version, name: "G", ...extra, items });
    expect(parseGroup(file(1, {}, [pic("a", "A")]))!.items).toHaveLength(1);
    const messy = parseGroup(file(2, { view: "both" }, [{ ...pic("a", "A"), pair: 5 }, { ...pic("b", "B"), pair: "bad id!" }, { ...pic("c", "C"), pair: "x".repeat(65) }]))!;
    expect(messy.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(messy.items.every((i) => i.pair === undefined)).toBe(true);
    expect(messy.view).toBeUndefined();
    expect(parseGroup(file(3, {}, []))).toBeNull();
  });
  it("checks pair ids", () => {
    for (const ok of ["p0", "a-b_C9", "x".repeat(64)]) expect(isValidPairId(ok), ok).toBe(true);
    for (const bad of ["", "x".repeat(65), "a b", "é", 5, null, undefined]) expect(isValidPairId(bad), String(bad)).toBe(false);
  });
  it("treats an item as paired only when exactly one item of the other kind shares its pair id", () => {
    const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];
    expect(counterpartOf(items, items[0])).toBe(items[1]);
    expect(counterpartOf(items, items[1])).toBe(items[0]);
    expect(counterpartOf(items, items[2])).toBeUndefined();
    const lone = [pic("a", "A", "p0")];
    expect(counterpartOf(lone, lone[0])).toBeUndefined();
    const twice = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0")];
    expect(twice.map((item) => counterpartOf(twice, item))).toEqual([undefined, undefined, undefined]);
  });
  it("shows unpaired items always, and each pair's item of the view, defaulting to pictures", () => {
    const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];
    const ids = (view?: "pictures" | "shapes") => visibleItems({ name: "G", items, ...(view ? { view } : {}) }).map((i) => i.id);
    expect(ids()).toEqual(["a", "c"]);
    expect(ids("pictures")).toEqual(["a", "c"]);
    expect(ids("shapes")).toEqual(["b", "c"]);
    // a dangling or duplicate pair id never hides a stencil
    const broken = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0"), shp("d", "D", "p9")];
    expect(visibleItems({ name: "G", view: "shapes", items: broken }).map((i) => i.id)).toEqual(["a", "c", "b", "d"]);
    expect(hasPairs({ name: "G", items })).toBe(true);
    expect(hasPairs({ name: "G", items: broken })).toBe(false);
    expect(hasPairs({ name: "G", items: [pic("a", "A")] })).toBe(false);
  });
  it("lists groups with their visible stencils, searching names across groups", () => {
    const groups = [
      { name: "b", items: [pic("1", "Queue")] },
      { name: MY_STENCILS, items: [pic("2", "Queue app")] },
      { name: "Flow", view: "shapes" as const, items: [pic("3", "Condition", "p0"), shp("4", "Condition", "p0"), pic("5", "Solo")] },
    ];
    expect(listGroups(groups, " QUEUE ").map((l) => [l.group.name, l.items.length])).toEqual([["b", 1], [MY_STENCILS, 1]]);
    const all = listGroups(groups, "");
    expect(all.map((l) => [l.group.name, l.items.map((i) => i.id), l.paired, l.view])).toEqual([["b", ["1"], false, "pictures"], [MY_STENCILS, ["2"], false, "pictures"], ["Flow", ["4", "5"], true, "shapes"]]);
    expect(listGroups(groups, "cond").map((l) => l.items.map((i) => i.kind))).toEqual([["shapes"]]); // only the visible version matches
    expect(listGroups([{ name: "Empty", items: [] }], "")).toHaveLength(1);
    expect(listGroups([{ name: "Empty", items: [] }], "x")).toHaveLength(0);
  });
});

describe("listing a very large group", () => {
  it("lists a group of thousands of paired items quickly", () => {
    const items: StencilItem[] = [];
    for (let i = 0; i < 6000; i++) {
      items.push({ id: `a${i}`, name: `Item ${i}`, kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: `p${i}` } as StencilItem);
      items.push({ id: `b${i}`, name: `Item ${i}`, kind: "shapes", content: {}, thumbnail: "data:image/svg+xml;base64,AAAA", width: 1, height: 1, pair: `p${i}` } as StencilItem);
    }
    const start = performance.now();
    const [listing] = listGroups([{ name: "Big", items, view: "shapes" }], "");
    expect(performance.now() - start).toBeLessThan(1000);
    expect([listing.items.length, listing.paired]).toEqual([6000, true]);
  });
});

describe("normalizeStencilFolder", () => {
  it("trims and drops trailing slashes, in linear time however many there are", () => {
    expect(normalizeStencilFolder("  Stencils/Mine//  ")).toBe("Stencils/Mine");
    const start = performance.now();
    expect(normalizeStencilFolder(`a${"/".repeat(300_000)}`)).toBe("a");
    expect(normalizeStencilFolder("/".repeat(300_000))).toBeNull();
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

