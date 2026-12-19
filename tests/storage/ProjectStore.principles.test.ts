import { describe, expect, it } from "vitest";
import { blankPrinciple } from "../../src/principles/model/principles";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/principles/principles.json";
const principle = (name = "Buy before build") => ({ ...blankPrinciple([]), name, statement: "Prefer products." });

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("Loading principles", () => {
  describe("when the project has no principles file", () => {
    it("loads none", async () => {
      const { store } = await open();
      expect((await store.loadAll()).principles).toEqual({ items: [] });
    });

    it("creates no file", async () => {
      const { env, store } = await open();
      await store.loadAll();
      expect(env.vault.text(FILE)).toBeUndefined();
    });

    it("reports no problem", async () => {
      const { store } = await open();
      await store.loadAll();
      expect(store.problems()).toEqual([]);
    });
  });
});

describe("Saving the first principle", () => {
  it("creates the file with it", async () => {
    const { store, read } = await open();
    await store.upsertPrinciple(principle(), { isNew: true });
    expect(read().items).toEqual([principle()]);
  });

  it("loads it back", async () => {
    const { store } = await open();
    await store.upsertPrinciple(principle(), { isNew: true });
    expect((await store.loadAll()).principles.items).toHaveLength(1);
  });
});

describe("Saving a second principle", () => {
  const second = async () => {
    const opened = await open();
    await opened.store.upsertPrinciple(principle(), { isNew: true });
    return { ...opened, saved: await opened.store.upsertPrinciple(principle("Data has one owner"), { isNew: true }) };
  };

  it("renumbers it when its id is taken", async () => {
    expect((await second()).saved.id).toBe("PRN-002");
  });

  it("replaces by id when saved again", async () => {
    const { store, saved, read } = await second();
    await store.upsertPrinciple({ ...saved, status: "accepted" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["PRN-001", "proposed"], ["PRN-002", "accepted"]]);
  });

  it("deletes one by id", async () => {
    const { store, read } = await second();
    await store.deletePrinciple("PRN-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["PRN-002"]);
  });
});

describe("Validating a principle", () => {
  it("requires a name", async () => {
    const { store } = await open();
    await expect(store.upsertPrinciple({ ...principle(), name: " " })).rejects.toThrow("Principle name is required");
  });

  it("requires a statement", async () => {
    const { store } = await open();
    await expect(store.upsertPrinciple({ ...principle(), statement: "" })).rejects.toThrow("Principle statement is required");
  });

  it("writes no file when it is refused", async () => {
    const { env, store } = await open();
    await store.upsertPrinciple({ ...principle(), name: " " }).catch(() => undefined);
    expect(env.vault.text(FILE)).toBeUndefined();
  });
});

describe("Saving over a principles file", () => {
  describe("when the file has fields this version does not know", () => {
    it("keeps them", async () => {
      const { env, store, read } = await open();
      await env.vault.seed(FILE, JSON.stringify({ items: [{ ...principle(), metric: "m" }], review: 1 }));
      await store.upsertPrinciple(principle("Renamed"));
      expect(read()).toMatchObject({ review: 1, items: [{ name: "Renamed", metric: "m" }] });
    });
  });

  describe("when the file cannot be read", () => {
    const unreadable = async () => {
      const opened = await open();
      await opened.env.vault.seed(FILE, '{"items": [{"name": "no id"}]}');
      return opened;
    };

    it("refuses to overwrite it", async () => {
      const { store } = await unreadable();
      await expect(store.upsertPrinciple(principle())).rejects.toThrow("principles/principles.json could not be read");
    });

    it("leaves it as it was", async () => {
      const { env, store } = await unreadable();
      await store.upsertPrinciple(principle()).catch(() => undefined);
      expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
    });
  });
});

describe("Editing principles in a project of a newer format", () => {
  it("is refused", async () => {
    const { env, store } = await open();
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertPrinciple(principle())).rejects.toThrow(NEWER_FORMAT);
  });
});
