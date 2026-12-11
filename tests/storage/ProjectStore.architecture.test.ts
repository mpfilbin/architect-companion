import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import type { BuildingBlock } from "../../src/domain/types";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/architecture/system.json";
const EMPTY = { primaryStyleId: "", integrationPattern: "", blocks: [] };
const block = (overrides: Partial<BuildingBlock> = {}): BuildingBlock => ({
  id: "b1", name: "API", kind: "Layer", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...overrides,
});

async function setup(doc?: unknown) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (doc !== undefined) await env.vault.seed(FILE, `${JSON.stringify(doc, null, 2)}\n`);
  const store = await ProjectStore.open(env.ports, "P");
  await store.loadAll();
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!), meta: () => JSON.parse(env.vault.text("P/architect.json")!) };
}

describe("Setting the primary style", () => {
  it("sets it", async () => {
    const { store, read } = await setup();
    await store.setPrimaryStyle("microservices");
    expect(read().primaryStyleId).toBe("microservices");
  });

  it("rejects an unknown id", async () => {
    const { store } = await setup();
    await expect(store.setPrimaryStyle("nope")).rejects.toThrow("Choose a style from the catalog");
  });

  it("clears it with an empty id", async () => {
    const { store, read } = await setup();
    await store.setPrimaryStyle("microservices");
    await store.setPrimaryStyle("");
    expect(read().primaryStyleId).toBe("");
  });

  describe("when the file holds the legacy orchestration style", () => {
    it("writes it back as microservices with orchestration on the next save", async () => {
      const { store, read } = await setup({ primaryStyleId: "orchestration", integrationPattern: "", blocks: [] });
      await store.setPrimaryStyle("microservices");
      expect(read()).toMatchObject({ primaryStyleId: "microservices", integrationPattern: "orchestration" });
    });
  });

  describe("when the file holds a rationale from an older version", () => {
    it("drops it on the next save", async () => {
      const { store, read } = await setup({ primaryStyleId: "layered", rationale: "Small team", integrationPattern: "", blocks: [] });
      await store.setPrimaryStyle("microservices");
      expect(read()).toEqual({ primaryStyleId: "microservices", baselineStyleId: "", integrationPattern: "", blocks: [] });
    });
  });
});

describe("Recording the style today", () => {
  it("records it, leaving the primary style alone", async () => {
    const { store, read } = await setup();
    await store.setBaselineStyle("layered");
    expect(read()).toMatchObject({ baselineStyleId: "layered", primaryStyleId: "" });
  });

  it("rejects an unknown id", async () => {
    const { store } = await setup();
    await expect(store.setBaselineStyle("nope")).rejects.toThrow("Choose a style from the catalog");
  });

  it("clears it with an empty id", async () => {
    const { store, read } = await setup();
    await store.setBaselineStyle("layered");
    await store.setBaselineStyle("");
    expect(read().baselineStyleId).toBe("");
  });
});

describe("Setting the integration pattern", () => {
  const edited = async () => {
    const loaded = await setup(EMPTY);
    loaded.env.vault.poke(FILE, `${JSON.stringify({ primaryStyleId: "layered", integrationPattern: "", blocks: [block()] }, null, 2)}\n`);
    await loaded.store.setIntegrationPattern("choreography");
    return loaded;
  };

  it("changes only its own field, keeping other fields edited on disk", async () => {
    expect((await edited()).read()).toEqual({ primaryStyleId: "layered", baselineStyleId: "", integrationPattern: "choreography", blocks: [block()] });
  });

  it("clears it with an empty pattern", async () => {
    const { store, read } = await edited();
    await store.setIntegrationPattern("");
    expect(read().integrationPattern).toBe("");
  });
});

describe("Saving a building block", () => {
  it("keeps its state and domain", async () => {
    const { store, read } = await setup();
    await store.upsertBlock(block({ state: "changed", domain: "data", change: "x" }));
    expect(read().blocks[0]).toMatchObject({ state: "changed", domain: "data" });
  });

  it("trims what changes", async () => {
    const { store, read } = await setup();
    await store.upsertBlock(block({ state: "changed", change: "  Move to Kafka  " }));
    expect(read().blocks[0].change).toBe("Move to Kafka");
  });

  describe("when the fields have spaces and a self-dependency", () => {
    const saved = async () => {
      const loaded = await setup();
      return { ...loaded, saved: await loaded.store.upsertBlock(block({ name: "  API  ", responsibility: " Requests ", technology: " Node ", dependsOn: ["b1", "b2"] })) };
    };

    it("returns it trimmed, without the self-dependency", async () => {
      expect((await saved()).saved).toEqual(block({ name: "API", responsibility: "Requests", technology: "Node", dependsOn: ["b2"] }));
    });

    it("writes what it returned", async () => {
      const { read, saved: block1 } = await saved();
      expect(read().blocks).toEqual([block1]);
    });

    it("replaces it by id when saved again", async () => {
      const { store, read, saved: block1 } = await saved();
      await store.upsertBlock({ ...block1, name: "Gateway" });
      expect(read().blocks.map((b: BuildingBlock) => b.name)).toEqual(["Gateway"]);
    });
  });

  it("requires a name", async () => {
    const { store } = await setup();
    await expect(store.upsertBlock(block({ id: "b9", name: "   " }))).rejects.toThrow("Block name is required");
  });
});

describe("Removing a building block", () => {
  it("removes its id from other blocks' dependsOn", async () => {
    const { store, read } = await setup({ ...EMPTY, blocks: [block(), block({ id: "b2", name: "Worker", dependsOn: ["b1"] })] });
    await store.removeBlock("b1");
    expect(read().blocks).toEqual([block({ id: "b2", name: "Worker", dependsOn: [] })]);
  });
});

describe("Saving when a block would be dropped", () => {
  const refused = async () => {
    const loaded = await setup({ ...EMPTY, blocks: [{ name: "no id" }] });
    const before = loaded.env.vault.text(FILE);
    return { ...loaded, before, result: loaded.store.setIntegrationPattern("choreography") };
  };

  it("refuses, saying to fix or remove the file", async () => {
    await expect((await refused()).result).rejects.toThrow("architecture/system.json could not be read; fix or remove it before saving");
  });

  it("leaves the file unchanged", async () => {
    const { env, before, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(FILE)).toBe(before);
  });

  it("reports the file as a problem", async () => {
    const { store, result } = await refused();
    await result.catch(() => undefined);
    expect(store.problems().map((p) => p.file)).toContain("architecture/system.json");
  });
});

describe("The format version when saving blocks", () => {
  describe("when a business block is saved", () => {
    const saved = async () => {
      const loaded = await setup(EMPTY);
      // What architect.json says at the moment the block file is written.
      const stampWhenBlockWritten: number[] = [];
      const real = loaded.env.app.vault.process.bind(loaded.env.app.vault);
      loaded.env.app.vault.process = (async (file: { path: string }, fn: (data: string) => string) => {
        if (file.path === FILE) stampWhenBlockWritten.push(loaded.meta().schemaVersion);
        return real(file as never, fn);
      }) as never;
      await loaded.store.upsertBlock(block({ domain: "business", kind: "Business capability" }));
      return { ...loaded, stampWhenBlockWritten };
    };

    it("starts at format 1", async () => {
      expect((await setup(EMPTY)).meta().schemaVersion).toBe(1);
    });

    it("stamps the project 2", async () => {
      expect((await saved()).meta().schemaVersion).toBe(2);
    });

    it("stamps it before the block is written", async () => {
      expect((await saved()).stampWhenBlockWritten).toEqual([2]);
    });

    it("writes the block", async () => {
      expect((await saved()).read().blocks[0]).toMatchObject({ domain: "business", kind: "Business capability" });
    });
  });

  describe("when several business blocks are saved", () => {
    const saved = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/architect.json", JSON.stringify({ ...loaded.meta(), method: "togaf" }));
      await loaded.store.upsertBlock(block({ domain: "business" }));
      await loaded.store.upsertBlock(block({ id: "b2", domain: "business" }));
      return loaded.meta();
    };

    it("stamps once", async () => {
      expect((await saved()).schemaVersion).toBe(2);
    });

    it("keeps other fields of architect.json", async () => {
      expect(await saved()).toMatchObject({ method: "togaf", name: "Payments" });
    });
  });

  describe("when blocks of every other domain are saved", () => {
    it("leaves the project at 1", async () => {
      const { store, meta } = await setup();
      for (const domain of ["", "application", "data", "technology"] as const) await store.upsertBlock(block({ id: `b-${domain}`, domain }));
      await store.setPrimaryStyle("layered");
      expect(meta().schemaVersion).toBe(1);
    });
  });

  describe("when the project is already at 2", () => {
    it("never lowers the version", async () => {
      const { env, store, meta } = await setup();
      await env.vault.seed("P/architect.json", JSON.stringify({ ...meta(), schemaVersion: 2 }));
      await store.upsertBlock(block({ domain: "application" }));
      expect(meta().schemaVersion).toBe(2);
    });
  });

  describe("when the project cannot be stamped", () => {
    const failed = async () => {
      const loaded = await setup(EMPTY);
      await loaded.env.vault.seed("P/architect.json", "{ broken");
      return { ...loaded, result: loaded.store.upsertBlock(block({ domain: "business" })) };
    };

    it("refuses", async () => {
      await expect((await failed()).result).rejects.toThrow();
    });

    it("writes no block", async () => {
      const { read, result } = await failed();
      await result.catch(() => undefined);
      expect(read().blocks).toEqual([]);
    });
  });

  describe("when the business block itself is refused", () => {
    // A system.json whose entry has no id: saving would drop it, so the store refuses to write the block.
    const refused = async () => {
      const loaded = await setup(EMPTY);
      await loaded.env.vault.seed(FILE, JSON.stringify({ ...EMPTY, blocks: [{ name: "No id" }] }));
      return { ...loaded, result: loaded.store.upsertBlock(block({ domain: "business" })) };
    };

    it("refuses", async () => {
      await expect((await refused()).result).rejects.toThrow();
    });

    it("does not leave the project stamped", async () => {
      const { meta, result } = await refused();
      await result.catch(() => undefined);
      expect(meta().schemaVersion).toBe(1);
    });

    it("leaves the file as it was", async () => {
      const { read, result } = await refused();
      await result.catch(() => undefined);
      expect(read().blocks).toEqual([{ name: "No id" }]);
    });
  });

  describe("when the project is of a newer format than this one", () => {
    const newer = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/architect.json", JSON.stringify({ ...loaded.meta(), schemaVersion: 3 }));
      await loaded.store.loadAll();
      return loaded;
    };

    it("refuses to save a business block", async () => {
      const { store } = await newer();
      await expect(store.upsertBlock(block({ domain: "business" }))).rejects.toThrow("newer format");
    });

    it("leaves the version as it was", async () => {
      const { store, meta } = await newer();
      await store.upsertBlock(block({ domain: "business" })).catch(() => undefined);
      expect(meta().schemaVersion).toBe(3);
    });
  });

  describe("when a project is created", () => {
    it("is at format 1", async () => {
      const env = makeApp();
      const store = await ProjectStore.create(env.ports, "Work", "Payments", "");
      expect(JSON.parse(env.vault.text(`${store.root}/architect.json`)!).schemaVersion).toBe(1);
    });
  });
});
