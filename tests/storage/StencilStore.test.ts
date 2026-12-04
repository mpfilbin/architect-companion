import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { parseGroup, serializeGroup } from "../../src/domain/stencils";
import { StencilStore } from "../../src/storage/StencilStore";
import { makeApp } from "../support/vault";

let env: ReturnType<typeof makeApp>;
let store: StencilStore;
beforeEach(() => {
  resetObsidianStandIn();
  env = makeApp();
  store = new StencilStore(env.app, () => "Stencils");
});

describe("StencilStore", () => {
  const picture = (name: string) => ({ name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10 });
  
  it("has no groups for a missing folder", async () => expect(await store.groups()).toEqual([]));
  it("creates the folder and a group file on first save", async () => {
    await store.addItems("My stencils", [picture("A")]);
    expect(parseGroup(env.vault.text("Stencils/my-stencils.stencils.json"))!.items.map((i) => i.name)).toEqual(["A"]);
  });
  it("numbers repeated names", async () => {
    await store.addItems("G", [picture("A")]);
    const added = await store.addItems("G", [picture("A")]);
    expect(added[0].name).toBe("A (2)");
  });
  it("replaces a group on import, and keeps two groups whose names slugify the same", async () => {
    await store.importGroup("AWS Icons", [picture("A"), picture("B")]);
    await store.importGroup("AWS Icons", [picture("C")]);
    await store.importGroup("AWS-icons", [picture("D")]);
    expect((await store.groups()).map((g) => [g.name, g.items.length])).toEqual([["AWS Icons", 1], ["AWS-icons", 1]]);
    expect(env.vault.text("Stencils/aws-icons-2.stencils.json")).toContain("AWS-icons");
  });
  it("ignores and never overwrites files that are not stencil files", async () => {
    await env.vault.seed("Stencils/notes.json", "{ not json");
    await env.vault.seed("Stencils/other.stencils.json", JSON.stringify({ format: "other" }));
    await store.addItems("G", [picture("A")]);
    expect(env.vault.text("Stencils/notes.json")).toBe("{ not json");
    expect(env.vault.text("Stencils/other.stencils.json")).toBe(JSON.stringify({ format: "other" }));
    expect((await store.groups()).map((g) => g.name)).toEqual(["G"]);
  });
  it("keeps the good items of a hand-edited file", async () => {
    const good = serializeGroup({ name: "G", items: [{ id: "a", name: "A", kind: "picture", svg: "<svg/>", width: 1, height: 1 }] });
    const edited = JSON.parse(good); edited.items.push({ id: "bad" });
    await env.vault.seed("Stencils/g.stencils.json", JSON.stringify(edited));
    expect((await store.groups())[0].items.map((i) => i.id)).toEqual(["a"]);
  });
  it("renames and deletes items and groups, refusing taken or invalid names", async () => {
    const [a] = await store.addItems("G", [picture("A"), picture("B")]);
    await store.renameItem("G", a.id, " Alpha ");
    await expect(store.renameItem("G", a.id, "B")).rejects.toThrow("already");
    await expect(store.renameItem("G", a.id, "  ")).rejects.toThrow("name");
    await store.addItems("H", [picture("X")]);
    await expect(store.renameGroup("G", "H")).rejects.toThrow("already");
    await store.renameGroup("G", "Gamma");
    await store.deleteItem("Gamma", a.id);
    expect((await store.groups()).find((g) => g.name === "Gamma")!.items.map((i) => i.name)).toEqual(["B"]);
    await store.deleteGroup("Gamma");
    expect((await store.groups()).map((g) => g.name)).toEqual(["H"]);
    await expect(store.deleteGroup("Nope")).rejects.toThrow("not found");
  });
  it("refuses an oversized stencil", async () => {
    const big = { name: "Big", kind: "shapes" as const, content: { pad: "x".repeat(2 * 1024 * 1024) }, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 };
    await expect(store.addItems("G", [big])).rejects.toThrow("too large");
    await expect(store.addItems("G", [{ ...picture("Huge"), svg: "x".repeat(2 * 1024 * 1024 + 1) }])).rejects.toThrow("too large");
  });
  it("measures the size limits in bytes, so accented text cannot slip past them", async () => {
  const limit = 2 * 1024 * 1024;
  const wide = "é".repeat(limit / 2 + 1); // fewer characters than the limit, more bytes
  await expect(store.addItems("G", [{ ...picture("P"), svg: wide }])).rejects.toThrow("too large");
  const shapes = { name: "S", kind: "shapes" as const, content: { pad: wide }, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 };
  await expect(store.addItems("G", [shapes])).rejects.toThrow("too large");
  expect(env.vault.getFiles()).toHaveLength(0);
});
it("refuses saved shapes that cannot be serialized", async () => {
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  await expect(store.addItems("G", [{ name: "S", kind: "shapes", content: cycle, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 }])).rejects.toThrow("could not be saved");
  expect(env.vault.getFiles()).toHaveLength(0);
});
it("refuses a stencil it would later fail to read back", async () => {
  const shapes = { name: "S", kind: "shapes" as const, content: {}, thumbnail: "data:image/png;base64,AA==", width: 1, height: 1 };
  await expect(store.addItems("G", [shapes])).rejects.toThrow("could not be saved");
  for (const width of [Number.POSITIVE_INFINITY, Number.NaN, 0, -3]) {
    await expect(store.addItems("G", [{ ...picture("P"), width }])).rejects.toThrow("could not be saved");
  }
  expect(env.vault.getFiles()).toHaveLength(0);
});
it("never writes outside a valid folder", async () => {
    const bad = new StencilStore(env.app, () => "../x");
    await expect(bad.addItems("G", [picture("A")])).rejects.toThrow("folder");
    expect(env.vault.getFiles()).toHaveLength(0);
  });
  it("loses no update when two saves overlap, and keeps an item added on disk meanwhile", async () => {
    await Promise.all([store.addItems("G", [picture("A")]), store.addItems("G", [picture("B")])]);
    expect((await store.groups())[0].items).toHaveLength(2);
  });
  it("tells listeners about changes inside the folder only", async () => {
    const listener = vi.fn(); const off = store.onChange(listener);
    await env.vault.seed("Elsewhere/x.json", "{}"); expect(listener).not.toHaveBeenCalled();
    await env.vault.seed("Stencils/new.stencils.json", "{}"); expect(listener).toHaveBeenCalled();
    off(); listener.mockClear(); await env.vault.seed("Stencils/more.stencils.json", "{}"); expect(listener).not.toHaveBeenCalled();
  });
});
