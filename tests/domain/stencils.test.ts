import { describe, expect, it } from "vitest";
import {
  MY_STENCILS, STENCIL_FORMAT, cleanName, fitPicture, groupFileName, isValidStencilContent, isValidStencilFolder, parseGroup, searchGroups, serializeGroup, sortGroups, uniqueName,
} from "../../src/domain/stencils";

describe("stencils", () => {
  const pic = (id: string, name: string) => ({ id, name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10 });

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
    expect(searchGroups(groups, " QUEUE ").map((g) => [g.name, g.items.length])).toEqual([["b", 1], [MY_STENCILS, 1]]);
    expect(searchGroups(groups, "")).toEqual(groups);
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
});
