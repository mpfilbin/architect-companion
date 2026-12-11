import { describe, expect, it } from "vitest";
import { blankReview } from "../../src/domain/reviews";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/governance/reviews.json";
const review = (name = "Payments split") => ({ ...blankReview([]), name });

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("Loading compliance reviews", () => {
  describe("when the project has no reviews file", () => {
    it("loads none", async () => {
      const { store } = await open();
      expect((await store.loadAll()).reviews).toEqual({ items: [] });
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

describe("Saving the first review", () => {
  it("creates the file with it", async () => {
    const { store, read } = await open();
    await store.upsertReview(review(), { isNew: true });
    expect(read().items).toEqual([review()]);
  });

  it("loads it back", async () => {
    const { store } = await open();
    await store.upsertReview(review(), { isNew: true });
    expect((await store.loadAll()).reviews.items).toHaveLength(1);
  });

  it("does not stamp the project with a newer format", async () => {
    const { env, store } = await open();
    await store.upsertReview(review(), { isNew: true });
    expect(JSON.parse(env.vault.text("P/architect.json")!).schemaVersion).toBe(1);
  });
});

describe("Saving a second review", () => {
  const second = async () => {
    const opened = await open();
    await opened.store.upsertReview(review(), { isNew: true });
    return { ...opened, saved: await opened.store.upsertReview(review("Orders split"), { isNew: true }) };
  };

  it("renumbers it when its id is taken", async () => {
    expect((await second()).saved.id).toBe("REV-002");
  });

  it("replaces by id when saved again", async () => {
    const { store, saved, read } = await second();
    await store.upsertReview({ ...saved, status: "in-progress" });
    expect(read().items.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["REV-001", "planned"], ["REV-002", "in-progress"]]);
  });

  it("deletes one by id", async () => {
    const { store, read } = await second();
    await store.deleteReview("REV-001");
    expect(read().items.map((i: { id: string }) => i.id)).toEqual(["REV-002"]);
  });
});

describe("Validating a review", () => {
  it("requires a name", async () => {
    const { store } = await open();
    await expect(store.upsertReview({ ...review(), name: "  " })).rejects.toThrow("Review name is required");
  });

  it("writes no file when it is refused", async () => {
    const { env, store } = await open();
    await store.upsertReview({ ...review(), name: "  " }).catch(() => undefined);
    expect(env.vault.text(FILE)).toBeUndefined();
  });

  it("trims the text it keeps", async () => {
    const { store, read } = await open();
    await store.upsertReview({ ...review("  Split  "), date: " 2027-03-14 ", reviewer: " Sam " }, { isNew: true });
    expect(read().items[0]).toMatchObject({ name: "Split", date: "2027-03-14", reviewer: "Sam" });
  });
});

describe("Keeping a review's outcome", () => {
  describe("when the review is not done", () => {
    it("is not assessed", async () => {
      const { store, read } = await open();
      await store.upsertReview({ ...review(), status: "in-progress", outcome: "non-compliant" }, { isNew: true });
      expect(read().items[0].outcome).toBe("not-assessed");
    });
  });

  describe("when the review is done", () => {
    it("keeps the outcome", async () => {
      const { store, read } = await open();
      await store.upsertReview({ ...review(), status: "done", outcome: "non-compliant" }, { isNew: true });
      expect(read().items[0]).toMatchObject({ status: "done", outcome: "non-compliant" });
    });
  });
});

describe("Saving over a reviews file", () => {
  describe("when the file has fields this version does not know", () => {
    it("keeps them", async () => {
      const { env, store, read } = await open();
      await env.vault.seed(FILE, JSON.stringify({ items: [{ ...review(), severity: "high" }], extra: 1 }));
      await store.upsertReview(review("Renamed"));
      expect(read()).toMatchObject({ extra: 1, items: [{ name: "Renamed", severity: "high" }] });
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
      await expect(store.upsertReview(review())).rejects.toThrow("governance/reviews.json could not be read");
    });

    it("leaves it as it was", async () => {
      const { env, store } = await unreadable();
      await store.upsertReview(review()).catch(() => undefined);
      expect(env.vault.text(FILE)).toBe('{"items": [{"name": "no id"}]}');
    });
  });
});

describe("Editing reviews in a project of a newer format", () => {
  it("is refused", async () => {
    const { env, store } = await open();
    const meta = JSON.parse(env.vault.text("P/architect.json")!);
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 3 }));
    await expect(store.upsertReview(review())).rejects.toThrow(NEWER_FORMAT);
  });
});
