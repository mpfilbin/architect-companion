import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { parseGroup, serializeGroup } from "../../src/domain/stencils";
import { StencilStore } from "../../src/storage/StencilStore";
import { makeApp } from "../support/vault";

const picture = (name: string) => ({ name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10 });
const THUMB = "data:image/png;base64,AA==";
const LIMIT = 2 * 1024 * 1024;
const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: { schemaVersion: 2, sequences: {} } };
const pair = (name: string, id: string) => [
  { name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10, pair: id },
  { name, kind: "shapes" as const, content: validContent, thumbnail: THUMB, width: 10, height: 10, pair: id },
];
const shapes = (content: unknown, over: object = {}) => ({ name: "S", kind: "shapes" as const, content, thumbnail: THUMB, width: 1, height: 1, ...over }) as never;

function setup() {
  const env = makeApp();
  return { env, store: new StencilStore(env.app, () => "Stencils") };
}

beforeEach(() => resetObsidianStandIn());

describe("Listing stencil groups", () => {
  describe("when the folder is missing", () => {
    it("has no groups", async () => {
      expect(await setup().store.groups()).toEqual([]);
    });
  });

  describe("when the folder has files that are not stencil files", () => {
    const listed = async () => {
      const { env, store } = setup();
      await env.vault.seed("Stencils/notes.json", "{ not json");
      await env.vault.seed("Stencils/other.stencils.json", JSON.stringify({ format: "other" }));
      await store.addItems("G", [picture("A")]);
      return { env, store };
    };

    it("lists only the stencil group", async () => {
      const { store } = await listed();
      expect((await store.groups()).map((g) => g.name)).toEqual(["G"]);
    });

    it("never overwrites a file that is not JSON", async () => {
      expect((await listed()).env.vault.text("Stencils/notes.json")).toBe("{ not json");
    });

    it("never overwrites another format's file", async () => {
      expect((await listed()).env.vault.text("Stencils/other.stencils.json")).toBe(JSON.stringify({ format: "other" }));
    });
  });

  describe("when a hand-edited file has a bad item", () => {
    it("keeps the good items", async () => {
      const { env, store } = setup();
      const edited = JSON.parse(serializeGroup({ name: "G", items: [{ id: "a", name: "A", kind: "picture", svg: "<svg/>", width: 1, height: 1 }] }));
      edited.items.push({ id: "bad" });
      await env.vault.seed("Stencils/g.stencils.json", JSON.stringify(edited));
      expect((await store.groups())[0].items.map((i) => i.id)).toEqual(["a"]);
    });
  });
});

describe("Adding stencils", () => {
  describe("when it is the first save", () => {
    it("creates a group file in the folder", async () => {
      const { env, store } = setup();
      await store.addItems("My stencils", [picture("A")]);
      expect(parseGroup(env.vault.text("Stencils/my-stencils.stencils.json"))!.items.map((i) => i.name)).toEqual(["A"]);
    });
  });

  describe("when a name is repeated", () => {
    it("numbers it", async () => {
      const { store } = setup();
      await store.addItems("G", [picture("A")]);
      const added = await store.addItems("G", [picture("A")]);
      expect(added[0].name).toBe("A (2)");
    });
  });

  describe("when two saves overlap", () => {
    it("loses neither", async () => {
      const { store } = setup();
      await Promise.all([store.addItems("G", [picture("A")]), store.addItems("G", [picture("B")])]);
      expect((await store.groups())[0].items).toHaveLength(2);
    });
  });

  describe("when the folder setting is invalid", () => {
    const refused = async () => {
      const { env } = setup();
      const bad = new StencilStore(env.app, () => "../x");
      return { env, result: bad.addItems("G", [picture("A")]) };
    };

    it("refuses, naming the folder", async () => {
      await expect((await refused()).result).rejects.toThrow("folder");
    });

    it("writes nothing", async () => {
      const { env, result } = await refused();
      await result.catch(() => undefined);
      expect(env.vault.getFiles()).toHaveLength(0);
    });
  });
});

describe("Importing a group", () => {
  describe("when a group of the same name exists", () => {
    it("replaces it", async () => {
      const { store } = setup();
      await store.importGroup("AWS Icons", [picture("A"), picture("B")]);
      await store.importGroup("AWS Icons", [picture("C")]);
      expect((await store.groups()).map((g) => [g.name, g.items.length])).toEqual([["AWS Icons", 1]]);
    });
  });

  describe("when another name slugifies the same", () => {
    const imported = async () => {
      const loaded = setup();
      await loaded.store.importGroup("AWS Icons", [picture("C")]);
      await loaded.store.importGroup("AWS-icons", [picture("D")]);
      return loaded;
    };

    it("keeps both groups", async () => {
      const { store } = await imported();
      expect((await store.groups()).map((g) => [g.name, g.items.length])).toEqual([["AWS Icons", 1], ["AWS-icons", 1]]);
    });

    it("writes the second to a numbered file", async () => {
      const { env } = await imported();
      expect(env.vault.text("Stencils/aws-icons-2.stencils.json")).toContain("AWS-icons");
    });
  });
});

describe("Changing a group file that holds entries this version cannot read", () => {
  const unreadable = async () => {
    const { env, store } = setup();
    const good = { id: "a", name: "Good", kind: "picture", svg: "<svg/>", width: 10, height: 10 };
    const text = JSON.stringify({
      format: "architect-companion-stencils", version: 1, name: "G",
      items: [good, { ...good, id: "b", name: "x".repeat(100) }, { ...good, id: "c", kind: "text" }, { ...good }],
    });
    await env.vault.seed("Stencils/g.stencils.json", text);
    return { env, store, text };
  };

  it("refuses to rename an item", async () => {
    const { store } = await unreadable();
    await expect(store.renameItem("G", "a", "Good renamed")).rejects.toThrow("entries this version cannot read");
  });

  it("refuses to add an item", async () => {
    const { store } = await unreadable();
    await expect(store.addItems("G", [picture("New")])).rejects.toThrow("entries this version cannot read");
  });

  it("refuses to rename the group", async () => {
    const { store } = await unreadable();
    await expect(store.renameGroup("G", "H")).rejects.toThrow("entries this version cannot read");
  });

  it("leaves the file as it is", async () => {
    const { env, store, text } = await unreadable();
    await store.renameItem("G", "a", "Good renamed").catch(() => undefined);
    expect(env.vault.text("Stencils/g.stencils.json")).toBe(text);
  });

  it("still lets the user delete the group", async () => {
    const { env, store } = await unreadable();
    await store.deleteGroup("G");
    expect(env.vault.getFileByPath("Stencils/g.stencils.json")).toBeNull();
  });
});

describe("Renaming and deleting stencils", () => {
  const seeded = async () => {
    const loaded = setup();
    const [a] = await loaded.store.addItems("G", [picture("A"), picture("B")]);
    await loaded.store.addItems("H", [picture("X")]);
    return { ...loaded, a };
  };

  it("renames an item, trimming the name", async () => {
    const { store, a } = await seeded();
    await store.renameItem("G", a.id, " Alpha ");
    expect((await store.groups()).find((g) => g.name === "G")!.items.map((i) => i.name)).toEqual(["Alpha", "B"]);
  });

  it("refuses an item name that is taken", async () => {
    const { store, a } = await seeded();
    await expect(store.renameItem("G", a.id, "B")).rejects.toThrow("already");
  });

  it("refuses a blank item name", async () => {
    const { store, a } = await seeded();
    await expect(store.renameItem("G", a.id, "  ")).rejects.toThrow("name");
  });

  it("refuses a group name that is taken", async () => {
    const { store } = await seeded();
    await expect(store.renameGroup("G", "H")).rejects.toThrow("already");
  });

  it("renames a group", async () => {
    const { store } = await seeded();
    await store.renameGroup("G", "Gamma");
    expect((await store.groups()).map((g) => g.name).sort()).toEqual(["Gamma", "H"]);
  });

  it("deletes an item", async () => {
    const { store, a } = await seeded();
    await store.deleteItem("G", a.id);
    expect((await store.groups()).find((g) => g.name === "G")!.items.map((i) => i.name)).toEqual(["B"]);
  });

  it("deletes a group", async () => {
    const { store } = await seeded();
    await store.deleteGroup("G");
    expect((await store.groups()).map((g) => g.name)).toEqual(["H"]);
  });

  it("says a group that does not exist was not found", async () => {
    const { store } = await seeded();
    await expect(store.deleteGroup("Nope")).rejects.toThrow("not found");
  });
});

describe("Refusing a stencil that cannot be stored", () => {
  describe("when it is oversized", () => {
    it("refuses saved shapes over the limit", async () => {
      await expect(setup().store.addItems("G", [shapes({ pad: "x".repeat(LIMIT) })])).rejects.toThrow("too large");
    });

    it("refuses a picture over the limit", async () => {
      await expect(setup().store.addItems("G", [{ ...picture("Huge"), svg: "x".repeat(LIMIT + 1) }])).rejects.toThrow("too large");
    });
  });

  describe("when accented text has fewer characters than the limit but more bytes", () => {
    const wide = "é".repeat(LIMIT / 2 + 1);

    it("refuses the picture, since sizes are measured in bytes", async () => {
      await expect(setup().store.addItems("G", [{ ...picture("P"), svg: wide }])).rejects.toThrow("too large");
    });

    it("refuses the shapes", async () => {
      await expect(setup().store.addItems("G", [shapes({ pad: wide })])).rejects.toThrow("too large");
    });

    it("writes nothing", async () => {
      const { env, store } = setup();
      await store.addItems("G", [{ ...picture("P"), svg: wide }]).catch(() => undefined);
      expect(env.vault.getFiles()).toHaveLength(0);
    });
  });

  describe("when saved shapes cannot be serialized", () => {
    const cycle = () => {
      const content: Record<string, unknown> = {};
      content.self = content;
      return content;
    };

    it("refuses them", async () => {
      await expect(setup().store.addItems("G", [shapes(cycle())])).rejects.toThrow("could not be saved");
    });

    it("writes nothing", async () => {
      const { env, store } = setup();
      await store.addItems("G", [shapes(cycle())]).catch(() => undefined);
      expect(env.vault.getFiles()).toHaveLength(0);
    });
  });

  describe("when it would later fail to read back", () => {
    it("refuses shapes without valid content", async () => {
      await expect(setup().store.addItems("G", [shapes({})])).rejects.toThrow("could not be saved");
    });

    it.each([Number.POSITIVE_INFINITY, Number.NaN, 0, -3])("refuses a picture of width %s", async (width) => {
      await expect(setup().store.addItems("G", [{ ...picture("P"), width }])).rejects.toThrow("could not be saved");
    });

    it("writes nothing", async () => {
      const { env, store } = setup();
      await store.addItems("G", [shapes({})]).catch(() => undefined);
      expect(env.vault.getFiles()).toHaveLength(0);
    });
  });
});

describe("Listening for changes", () => {
  it("ignores a change outside the folder", async () => {
    const { env, store } = setup();
    const listener = vi.fn();
    store.onChange(listener);
    await env.vault.seed("Elsewhere/x.json", "{}");
    expect(listener).not.toHaveBeenCalled();
  });

  it("tells the listener about a change inside the folder", async () => {
    const { env, store } = setup();
    const listener = vi.fn();
    store.onChange(listener);
    await env.vault.seed("Stencils/new.stencils.json", "{}");
    expect(listener).toHaveBeenCalled();
  });

  it("stops after the listener is removed", async () => {
    const { env, store } = setup();
    const listener = vi.fn();
    store.onChange(listener)();
    await env.vault.seed("Stencils/more.stencils.json", "{}");
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("Importing a group with pairs", () => {
  const imported = async () => {
    const loaded = setup();
    await loaded.store.importGroup("Flow", [...pair("Condition", "p0"), picture("Solo")], { view: "shapes" });
    return { ...loaded, group: (await loaded.store.groups())[0] };
  };

  it("stores the group's view", async () => {
    expect((await imported()).group.view).toBe("shapes");
  });

  it("stores both versions of a pair under one name", async () => {
    expect((await imported()).group.items.map((i) => [i.name, i.kind, i.pair])).toEqual([["Condition", "picture", "p0"], ["Condition", "shapes", "p0"], ["Solo", "picture", undefined]]);
  });

  it("writes a version 2 file", async () => {
    const { env } = await imported();
    expect(JSON.parse(env.vault.text("Stencils/flow.stencils.json")!).version).toBe(2);
  });

  it("keeps a group without pairs at version 1", async () => {
    const { env, store } = setup();
    await store.importGroup("Icons", [picture("A")]);
    expect(JSON.parse(env.vault.text("Stencils/icons.stencils.json")!).version).toBe(1);
  });

  it("numbers a repeated name once for the pair", async () => {
    const { store } = await imported();
    const added = await store.addItems("Flow", pair("Condition", "p1"));
    expect(added.map((i) => i.name)).toEqual(["Condition (2)", "Condition (2)"]);
  });

  describe("when a pair id is invalid", () => {
    it("refuses it", async () => {
      await expect(setup().store.importGroup("Flow", [{ ...picture("A"), pair: "bad id!" }])).rejects.toThrow("could not be saved");
    });

    it("writes nothing", async () => {
      const { env, store } = setup();
      await store.importGroup("Flow", [{ ...picture("A"), pair: "bad id!" }]).catch(() => undefined);
      expect(env.vault.getFiles()).toHaveLength(0);
    });
  });
});

describe("Renaming and deleting a pair", () => {
  const imported = async () => {
    const loaded = setup();
    await loaded.store.importGroup("Flow", [...pair("Condition", "p0"), picture("Solo")]);
    return { ...loaded, group: (await loaded.store.groups())[0] };
  };

  it("renames both versions", async () => {
    const { store, group } = await imported();
    await store.renameItem("Flow", group.items[0].id, " Decision ");
    expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Decision", "Decision", "Solo"]);
  });

  it("refuses a name another stencil uses", async () => {
    const { store, group } = await imported();
    await expect(store.renameItem("Flow", group.items[1].id, "Solo")).rejects.toThrow("already");
  });

  it("does not treat its own pair's name as a clash", async () => {
    const { store, group } = await imported();
    await expect(store.renameItem("Flow", group.items[1].id, "Condition")).resolves.not.toThrow();
  });

  it("deletes both versions", async () => {
    const { store, group } = await imported();
    await store.deleteItem("Flow", group.items[1].id);
    expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Solo"]);
  });

  describe("when the pair id dangles", () => {
    const dangling = async () => {
      const { env, store } = setup();
      await env.vault.seed("Stencils/flow.stencils.json", serializeGroup({
        name: "Flow",
        items: [{ id: "a", name: "A", kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: "p0" }, { id: "b", name: "B", kind: "picture", svg: "<svg/>", width: 1, height: 1 }],
      }));
      return store;
    };

    it("renames only the one item", async () => {
      const store = await dangling();
      await store.renameItem("Flow", "a", "Renamed");
      expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Renamed", "B"]);
    });

    it("deletes only the one item", async () => {
      const store = await dangling();
      await store.deleteItem("Flow", "a");
      expect((await store.groups())[0].items.map((i) => i.id)).toEqual(["b"]);
    });
  });
});

describe("Setting a group's view", () => {
  const overlapped = async () => {
    const { store } = setup();
    await store.importGroup("Flow", pair("Condition", "p0"));
    await Promise.all([store.setView("Flow", "shapes"), store.addItems("Flow", [picture("Late")])]);
    return (await store.groups())[0];
  };

  it("sets it", async () => {
    expect((await overlapped()).view).toBe("shapes");
  });

  it("is serialized with other saves, so none is lost", async () => {
    expect((await overlapped()).items.map((i) => i.name)).toEqual(["Condition", "Condition", "Late"]);
  });

  it("refuses an unknown group", async () => {
    await expect(setup().store.setView("Nope", "shapes")).rejects.toThrow("not found");
  });
});
