import { beforeEach, describe, expect, it } from "vitest";
import { blankReview } from "../../src/domain/reviews";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/governance/reviews.json";
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const read = () => JSON.parse(env.vault.text(FILE)!);
const review = (name = "Payments split") => ({ ...blankReview([]), name });

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

describe("compliance reviews", () => {
  it("loads none from a project without the file, and creates it on the first save", async () => {
    expect((await store.loadAll()).reviews).toEqual({ items: [] });
    expect(env.vault.text(FILE)).toBeUndefined();
    expect(store.problems()).toEqual([]);
    await store.upsertReview(review(), { isNew: true });
    expect(read().items).toEqual([review()]);
    expect((await store.loadAll()).reviews.items).toHaveLength(1);
  });

  it("does not stamp the project with a newer format", async () => {
    await store.upsertReview(review(), { isNew: true });
    expect(JSON.parse(env.vault.text("P/architect.json")!).schemaVersion).toBe(1);
  });

  it("replaces by id, renumbers a new one whose id is taken, and deletes", async () => {
    await store.upsertReview(review(), { isNew: true });
    const second = await store.upsertReview(review("Orders split"), { isNew: true });
    expect(second.id).toBe("REV-002");
    await store.upsertReview({ ...second, status: "in-progress" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["REV-001", "planned"], ["REV-002", "in-progress"]]);
    await store.deleteReview("REV-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["REV-002"]);
  });

  it("requires a name, and trims the text it keeps", async () => {
    await expect(store.upsertReview({ ...review(), name: "  " })).rejects.toThrow("Review name is required");
    expect(env.vault.text(FILE)).toBeUndefined();
    await store.upsertReview({ ...review("  Split  "), date: " 2027-03-14 ", reviewer: " Sam " }, { isNew: true });
    expect(read().items[0]).toMatchObject({ name: "Split", date: "2027-03-14", reviewer: "Sam" });
  });

  it("keeps an outcome only once the review is done", async () => {
    await store.upsertReview({ ...review(), status: "in-progress", outcome: "non-compliant" }, { isNew: true });
    expect(read().items[0].outcome).toBe("not-assessed");
    await store.upsertReview({ ...review(), status: "done", outcome: "non-compliant" });
    expect(read().items[0]).toMatchObject({ status: "done", outcome: "non-compliant" });
  });

  it("keeps unknown fields, and refuses to overwrite a file it cannot read", async () => {
    await env.vault.seed(FILE, JSON.stringify({ items: [{ ...review(), severity: "high" }], extra: 1 }));
    await store.upsertReview(review("Renamed"));
    expect(read()).toMatchObject({ extra: 1, items: [{ name: "Renamed", severity: "high" }] });
    await env.vault.seed(FILE, '{"items": [{"name": "no id"}]}');
    await expect(store.upsertReview(review())).rejects.toThrow("governance/reviews.json could not be read");
    expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
  });

  it("is not edited in a project of a newer format", async () => {
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertReview(review())).rejects.toThrow(NEWER_FORMAT);
  });
});
