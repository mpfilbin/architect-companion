import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import type { BuildingBlock } from "../../src/domain/types";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";
const block = (overrides: Partial<BuildingBlock> = {}): BuildingBlock => ({
  id: "b1", name: "API", kind: "Layer", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...overrides,
});

async function setup(doc?: unknown) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (doc !== undefined) await env.vault.seed(FILE, `${JSON.stringify(doc, null, 2)}\n`);
  const store = await ProjectStore.open(env.app, "P");
  await store.loadAll();
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("ProjectStore architecture", () => {
  it("sets and clears the primary style, rejecting unknown ids", async () => {
    const { store, read } = await setup();
    await store.setPrimaryStyle("microservices");
    expect(read().primaryStyleId).toBe("microservices");
    await expect(store.setPrimaryStyle("nope")).rejects.toThrow("Choose a style from the catalog");
    await store.setPrimaryStyle("");
    expect(read().primaryStyleId).toBe("");
  });

  it("records the style today, rejecting unknown ids, and clears it", async () => {
    const { store, read } = await setup();
    await store.setBaselineStyle("layered");
    expect(read()).toMatchObject({ baselineStyleId: "layered", primaryStyleId: "" });
    await expect(store.setBaselineStyle("nope")).rejects.toThrow("Choose a style from the catalog");
    await store.setBaselineStyle("");
    expect(read().baselineStyleId).toBe("");
  });

  it("keeps a block's state, domain and what changes, trimmed", async () => {
    const { store, read } = await setup();
    await store.upsertBlock(block({ state: "changed", domain: "data", change: "  Move to Kafka  " }));
    expect(read().blocks[0]).toMatchObject({ state: "changed", domain: "data", change: "Move to Kafka" });
  });

  it("changes only its own field, keeping other fields edited on disk", async () => {
    const { env, store, read } = await setup({ primaryStyleId: "", integrationPattern: "", blocks: [] });
    env.vault.poke(FILE, `${JSON.stringify({ primaryStyleId: "layered", integrationPattern: "", blocks: [block()] }, null, 2)}\n`);
    await store.setIntegrationPattern("choreography");
    expect(read()).toEqual({ primaryStyleId: "layered", baselineStyleId: "", integrationPattern: "choreography", blocks: [block()] });
    await store.setIntegrationPattern("");
    expect(read().integrationPattern).toBe("");
  });

  it("upserts blocks with trimmed fields and requires a name", async () => {
    const { store, read } = await setup();
    const saved = await store.upsertBlock(block({ name: "  API  ", responsibility: " Requests ", technology: " Node ", dependsOn: ["b1", "b2"] }));
    expect(saved).toEqual(block({ name: "API", responsibility: "Requests", technology: "Node", dependsOn: ["b2"] }));
    expect(read().blocks).toEqual([saved]);
    await store.upsertBlock({ ...saved, name: "Gateway" });
    expect(read().blocks.map((b: BuildingBlock) => b.name)).toEqual(["Gateway"]);
    await expect(store.upsertBlock(block({ id: "b9", name: "   " }))).rejects.toThrow("Block name is required");
  });

  it("removes a block and its id from other blocks' dependsOn", async () => {
    const { store, read } = await setup({
      primaryStyleId: "", integrationPattern: "",
      blocks: [block(), block({ id: "b2", name: "Worker", dependsOn: ["b1"] })],
    });
    await store.removeBlock("b1");
    expect(read().blocks).toEqual([block({ id: "b2", name: "Worker", dependsOn: [] })]);
  });

  it("refuses to save when a block would be dropped, leaving the file unchanged", async () => {
    const raw = { primaryStyleId: "", integrationPattern: "", blocks: [{ name: "no id" }] };
    const { env, store } = await setup(raw);
    const before = env.vault.text(FILE);
    await expect(store.setIntegrationPattern("choreography")).rejects.toThrow("architecture/system.json could not be read; fix or remove it before saving");
    expect(env.vault.text(FILE)).toBe(before);
    expect(store.problems().map((p) => p.file)).toContain("architecture/system.json");
  });

  it("writes the legacy orchestration style back as microservices + orchestration on the next save", async () => {
    const { store, read } = await setup({ primaryStyleId: "orchestration", integrationPattern: "", blocks: [] });
    await store.setPrimaryStyle("microservices");
    expect(read()).toMatchObject({ primaryStyleId: "microservices", integrationPattern: "orchestration" });
  });

  it("drops a rationale left in an older architecture file on the next save", async () => {
    const { store, read } = await setup({ primaryStyleId: "layered", rationale: "Small team", integrationPattern: "", blocks: [] });
    await store.setPrimaryStyle("microservices");
    expect(read()).toEqual({ primaryStyleId: "microservices", baselineStyleId: "", integrationPattern: "", blocks: [] });
  });

  describe("the format version", () => {
    const meta = (env: Awaited<ReturnType<typeof setup>>["env"]) => JSON.parse(env.vault.text("P/architect.json")!);

    it("stamps the project 2 when a business block is saved, before the block is written", async () => {
      const { env, store, read } = await setup({ primaryStyleId: "", integrationPattern: "", blocks: [] });
      expect(meta(env).schemaVersion).toBe(1);
      // What architect.json says at the moment the block file is written.
      const stampWhenBlockWritten: number[] = [];
      const real = env.app.vault.process.bind(env.app.vault);
      env.app.vault.process = (async (file: { path: string }, fn: (data: string) => string) => {
        if (file.path === FILE) stampWhenBlockWritten.push(meta(env).schemaVersion);
        return real(file as never, fn);
      }) as never;
      await store.upsertBlock(block({ domain: "business", kind: "Business capability" }));
      expect(meta(env).schemaVersion).toBe(2);
      expect(stampWhenBlockWritten).toEqual([2]);
      expect(read().blocks[0]).toMatchObject({ domain: "business", kind: "Business capability" });
    });

    it("keeps other fields of architect.json and does not stamp twice", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/architect.json", JSON.stringify({ ...meta(env), method: "togaf" }));
      await store.upsertBlock(block({ domain: "business" }));
      await store.upsertBlock(block({ id: "b2", domain: "business" }));
      expect(meta(env)).toMatchObject({ schemaVersion: 2, method: "togaf", name: "Payments" });
    });

    it("leaves the project at 1 for every other domain, and for a block that is not a business one", async () => {
      const { env, store } = await setup();
      for (const domain of ["", "application", "data", "technology"] as const) await store.upsertBlock(block({ id: `b-${domain}`, domain }));
      await store.setPrimaryStyle("layered");
      expect(meta(env).schemaVersion).toBe(1);
    });

    it("never lowers the version", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/architect.json", JSON.stringify({ ...meta(env), schemaVersion: 2 }));
      await store.upsertBlock(block({ domain: "application" }));
      expect(meta(env).schemaVersion).toBe(2);
    });

    it("writes no block when the project cannot be stamped", async () => {
      const { env, store, read } = await setup({ primaryStyleId: "", integrationPattern: "", blocks: [] });
      await env.vault.seed("P/architect.json", "{ broken");
      await expect(store.upsertBlock(block({ domain: "business" }))).rejects.toThrow();
      expect(read().blocks).toEqual([]);
    });

    it("does not leave the project stamped when the business block itself is refused", async () => {
      const { env, store, read } = await setup({ primaryStyleId: "", integrationPattern: "", blocks: [] });
      // A system.json whose entry has no id: saving would drop it, so the store refuses to write the block.
      await env.vault.seed(FILE, JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [{ name: "No id" }] }));
      await expect(store.upsertBlock(block({ domain: "business" }))).rejects.toThrow();
      expect(meta(env).schemaVersion).toBe(1);
      expect(JSON.parse(env.vault.text(FILE)!).blocks).toEqual([{ name: "No id" }]);
      void read;
    });

    it("still refuses a project from a newer format than this one", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/architect.json", JSON.stringify({ ...meta(env), schemaVersion: 3 }));
      await store.loadAll();
      await expect(store.upsertBlock(block({ domain: "business" }))).rejects.toThrow("newer format");
      expect(meta(env).schemaVersion).toBe(3);
    });

    it("creates new projects at format 1", async () => {
      const env = makeApp();
      const store = await ProjectStore.create(env.app, "Work", "Payments", "");
      expect(JSON.parse(env.vault.text(`${store.root}/architect.json`)!).schemaVersion).toBe(1);
    });
  });
});

