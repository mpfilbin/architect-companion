import { beforeEach, describe, expect, it } from "vitest";
import { blankChangeRequest } from "../../src/domain/change-requests";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/governance/change-requests.json";
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const read = () => JSON.parse(env.vault.text(FILE)!);
const request = (name = "Second provider") => ({ ...blankChangeRequest([]), name });

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

describe("change requests", () => {
  it("loads none from a project without the file, and creates it on the first save", async () => {
    expect((await store.loadAll()).changeRequests).toEqual({ items: [] });
    expect(env.vault.text(FILE)).toBeUndefined();
    expect(store.problems()).toEqual([]);
    await store.upsertChangeRequest(request(), { isNew: true });
    expect(read().items).toEqual([request()]);
    expect((await store.loadAll()).changeRequests.items).toHaveLength(1);
  });

  it("is a file of its own, beside the reviews, and leaves the project format alone", async () => {
    await store.upsertChangeRequest(request(), { isNew: true });
    expect(env.vault.text("P/governance/reviews.json")).toBeUndefined();
    expect(JSON.parse(env.vault.text("P/architect.json")!).schemaVersion).toBe(1);
  });

  it("replaces by id, renumbers a new one whose id is taken, and deletes", async () => {
    await store.upsertChangeRequest(request(), { isNew: true });
    const second = await store.upsertChangeRequest(request("Retire the queue"), { isNew: true });
    expect(second.id).toBe("CHG-002");
    await store.upsertChangeRequest({ ...second, status: "approved", assessment: "incremental" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["CHG-001", "raised"], ["CHG-002", "approved"]]);
    await store.deleteChangeRequest("CHG-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["CHG-002"]);
  });

  it("requires a name, and trims the text it keeps", async () => {
    await expect(store.upsertChangeRequest({ ...request(), name: "  " })).rejects.toThrow("Change request name is required");
    expect(env.vault.text(FILE)).toBeUndefined();
    await store.upsertChangeRequest({ ...request("  Provider  "), source: " Finance ", raisedOn: " 2027-03-14 " }, { isNew: true });
    expect(read().items[0]).toMatchObject({ name: "Provider", source: "Finance", raisedOn: "2027-03-14" });
  });

  it("keeps unknown fields, and refuses to overwrite a file it cannot read", async () => {
    await env.vault.seed(FILE, JSON.stringify({ items: [{ ...request(), cost: 3 }], extra: 1 }));
    await store.upsertChangeRequest(request("Renamed"));
    expect(read()).toMatchObject({ extra: 1, items: [{ name: "Renamed", cost: 3 }] });
    await env.vault.seed(FILE, '{"items": [{"name": "no id"}]}');
    await expect(store.upsertChangeRequest(request())).rejects.toThrow("governance/change-requests.json could not be read");
    expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
  });

  it("is not edited in a project of a newer format", async () => {
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertChangeRequest(request())).rejects.toThrow(NEWER_FORMAT);
  });
});
