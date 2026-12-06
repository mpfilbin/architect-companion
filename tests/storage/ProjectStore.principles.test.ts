import { beforeEach, describe, expect, it } from "vitest";
import { blankPrinciple } from "../../src/domain/principles";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/principles/principles.json";
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const read = () => JSON.parse(env.vault.text(FILE)!);
const principle = (name = "Buy before build") => ({ ...blankPrinciple([]), name, statement: "Prefer products." });

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

describe("principles", () => {
  it("loads none from a project without the file, and creates it on the first save", async () => {
    expect((await store.loadAll()).principles).toEqual({ items: [] });
    expect(env.vault.text(FILE)).toBeUndefined();
    expect(store.problems()).toEqual([]);
    await store.upsertPrinciple(principle(), { isNew: true });
    expect(read().items).toEqual([principle()]);
    expect((await store.loadAll()).principles.items).toHaveLength(1);
  });

  it("replaces by id, renumbers a new one whose id is taken, and deletes", async () => {
    await store.upsertPrinciple(principle(), { isNew: true });
    const second = await store.upsertPrinciple(principle("Data has one owner"), { isNew: true });
    expect(second.id).toBe("PRN-002");
    await store.upsertPrinciple({ ...second, status: "accepted" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["PRN-001", "proposed"], ["PRN-002", "accepted"]]);
    await store.deletePrinciple("PRN-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["PRN-002"]);
  });

  it("requires a name and a statement", async () => {
    await expect(store.upsertPrinciple({ ...principle(), name: " " })).rejects.toThrow("Principle name is required");
    await expect(store.upsertPrinciple({ ...principle(), statement: "" })).rejects.toThrow("Principle statement is required");
    expect(env.vault.text(FILE)).toBeUndefined();
  });

  it("keeps unknown fields, and refuses to overwrite a file it cannot read", async () => {
    await env.vault.seed(FILE, JSON.stringify({ items: [{ ...principle(), metric: "m" }], review: 1 }));
    await store.upsertPrinciple(principle("Renamed"));
    expect(read()).toMatchObject({ review: 1, items: [{ name: "Renamed", metric: "m" }] });
    await env.vault.seed(FILE, '{"items": [{"name": "no id"}]}');
    await expect(store.upsertPrinciple(principle())).rejects.toThrow("principles/principles.json could not be read");
    expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
  });

  it("is not edited in a project of a newer format", async () => {
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertPrinciple(principle())).rejects.toThrow(NEWER_FORMAT);
  });
});
