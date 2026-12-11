import { describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/governance/change-requests.json";
const request = (name = "Second provider") => ({ ...blankChangeRequest([]), name });

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("Loading change requests", () => {
  describe("when the project has no change requests file", () => {
    it("loads none", async () => {
      const { store } = await open();
      expect((await store.loadAll()).changeRequests).toEqual({ items: [] });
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

describe("Saving the first change request", () => {
  it("creates the file with it", async () => {
    const { store, read } = await open();
    await store.upsertChangeRequest(request(), { isNew: true });
    expect(read().items).toEqual([request()]);
  });

  it("loads it back", async () => {
    const { store } = await open();
    await store.upsertChangeRequest(request(), { isNew: true });
    expect((await store.loadAll()).changeRequests.items).toHaveLength(1);
  });

  it("keeps it apart from the reviews file", async () => {
    const { env, store } = await open();
    await store.upsertChangeRequest(request(), { isNew: true });
    expect(env.vault.text("P/governance/reviews.json")).toBeUndefined();
  });

  it("leaves the project format alone", async () => {
    const { env, store } = await open();
    await store.upsertChangeRequest(request(), { isNew: true });
    expect(JSON.parse(env.vault.text("P/architect.json")!).schemaVersion).toBe(1);
  });
});

describe("Saving a second change request", () => {
  const second = async () => {
    const opened = await open();
    await opened.store.upsertChangeRequest(request(), { isNew: true });
    return { ...opened, saved: await opened.store.upsertChangeRequest(request("Retire the queue"), { isNew: true }) };
  };

  it("renumbers it when its id is taken", async () => {
    expect((await second()).saved.id).toBe("CHG-002");
  });

  it("replaces by id when saved again", async () => {
    const { store, saved, read } = await second();
    await store.upsertChangeRequest({ ...saved, status: "approved", assessment: "incremental" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["CHG-001", "raised"], ["CHG-002", "approved"]]);
  });

  it("deletes one by id", async () => {
    const { store, read } = await second();
    await store.deleteChangeRequest("CHG-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["CHG-002"]);
  });
});

describe("Validating a change request", () => {
  it("requires a name", async () => {
    const { store } = await open();
    await expect(store.upsertChangeRequest({ ...request(), name: "  " })).rejects.toThrow("Change request name is required");
  });

  it("writes no file when it is refused", async () => {
    const { env, store } = await open();
    await store.upsertChangeRequest({ ...request(), name: "  " }).catch(() => undefined);
    expect(env.vault.text(FILE)).toBeUndefined();
  });

  it("trims the text it keeps", async () => {
    const { store, read } = await open();
    await store.upsertChangeRequest({ ...request("  Provider  "), source: " Finance ", raisedOn: " 2027-03-14 " }, { isNew: true });
    expect(read().items[0]).toMatchObject({ name: "Provider", source: "Finance", raisedOn: "2027-03-14" });
  });
});

describe("Saving over a change requests file", () => {
  describe("when the file has fields this version does not know", () => {
    it("keeps them", async () => {
      const { env, store, read } = await open();
      await env.vault.seed(FILE, JSON.stringify({ items: [{ ...request(), cost: 3 }], extra: 1 }));
      await store.upsertChangeRequest(request("Renamed"));
      expect(read()).toMatchObject({ extra: 1, items: [{ name: "Renamed", cost: 3 }] });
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
      await expect(store.upsertChangeRequest(request())).rejects.toThrow("governance/change-requests.json could not be read");
    });

    it("leaves it as it was", async () => {
      const { env, store } = await unreadable();
      await store.upsertChangeRequest(request()).catch(() => undefined);
      expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
    });
  });
});

describe("Editing change requests in a project of a newer format", () => {
  it("is refused", async () => {
    const { env, store } = await open();
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertChangeRequest(request())).rejects.toThrow(NEWER_FORMAT);
  });
});
