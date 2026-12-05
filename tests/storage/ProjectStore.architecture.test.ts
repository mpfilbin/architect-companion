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
});
