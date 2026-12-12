import { describe, expect, it } from "vitest";
import { newBlock } from "../../src/domain/architecture";
import { BASE_SCHEMA_VERSION, BUSINESS_FORMAT, SCHEMA_VERSION } from "../../src/domain/types";
import { normalizeVision } from "../../src/domain/normalize";
import { ArchitectureRepository } from "../../src/storage/ArchitectureRepository";
import { CollectionRepository } from "../../src/storage/CollectionRepository";
import * as collections from "../../src/storage/collections";
import { DocumentRepository } from "../../src/storage/DocumentRepository";
import { PROJECT_FILES } from "../../src/storage/paths";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { QualityRepository } from "../../src/storage/QualityRepository";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

const meta = (schemaVersion: number) => JSON.stringify({ schemaVersion, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });

/** A project "P" over an in-memory file system, with the documents of `files` (text, or JSON) already saved. */
function projectWith(files: Record<string, unknown> = {}, schemaVersion = SCHEMA_VERSION) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", meta(schemaVersion));
  for (const [path, value] of Object.entries(files)) fs.seed(`P/${path}`, typeof value === "string" ? value : JSON.stringify(value));
  const read = (path: string) => JSON.parse(fs.text(`P/${path}`)!);
  return { core: new ProjectCore(fs, "P"), read };
}

const block = (id: string, extra: object = {}) => ({ ...newBlock({ name: "Gateway", kind: "API gateway", responsibility: "" }, id), ...extra });

describe("The architecture repository", () => {
  describe("setting a style the catalog does not have", () => {
    it("refuses it", async () => {
      const { core } = projectWith();
      await expect(new ArchitectureRepository(core).setPrimaryStyle("nonsense")).rejects.toThrow("Choose a style from the catalog");
    });
  });

  describe("setting a style the catalog has", () => {
    it("keeps it as the primary style", async () => {
      const { core } = projectWith();
      expect((await new ArchitectureRepository(core).setPrimaryStyle("layered")).primaryStyleId).toBe("layered");
    });
  });

  describe("clearing the baseline style", () => {
    it("is allowed", async () => {
      const { core } = projectWith();
      expect((await new ArchitectureRepository(core).setBaselineStyle("")).baselineStyleId).toBe("");
    });
  });

  describe("saving a block without a name", () => {
    it("refuses it", async () => {
      const { core } = projectWith();
      await expect(new ArchitectureRepository(core).upsertBlock(block("b1", { name: " " }))).rejects.toThrow("Block name is required");
    });
  });

  describe("saving a block that depends on itself", () => {
    it("drops that dependency", async () => {
      const { core } = projectWith();
      const saved = await new ArchitectureRepository(core).upsertBlock(block("b1", { dependsOn: ["b1", "b2"] }));
      expect(saved.dependsOn).toEqual(["b2"]);
    });
  });

  describe("saving a business block", () => {
    it("raises the project's format, so an older version opens it read-only", async () => {
      const { core, read } = projectWith({}, BASE_SCHEMA_VERSION);
      await new ArchitectureRepository(core).upsertBlock(block("b1", { domain: "business" }));
      expect(read("architect.json").schemaVersion).toBe(BUSINESS_FORMAT);
    });

    it("puts the format back when the block is refused", async () => {
      const { core, read } = projectWith({ [PROJECT_FILES.architecture]: "{ nope" }, BASE_SCHEMA_VERSION);
      await new ArchitectureRepository(core).upsertBlock(block("b1", { domain: "business" })).catch(() => undefined);
      expect(read("architect.json").schemaVersion).toBe(BASE_SCHEMA_VERSION);
    });
  });

  describe("removing a block", () => {
    it("removes the dependencies on it", async () => {
      const { core, read } = projectWith({ [PROJECT_FILES.architecture]: { primaryStyleId: "", integrationPattern: "", blocks: [block("b1"), block("b2", { dependsOn: ["b1"] })] } });
      await new ArchitectureRepository(core).removeBlock("b1");
      expect(read(PROJECT_FILES.architecture).blocks.map((b: { id: string; dependsOn: string[] }) => [b.id, b.dependsOn])).toEqual([["b2", []]]);
    });
  });
});

describe("The quality repository", () => {
  const note = (id: string, text = "Faster costs more") => ({ id, leftId: "performance", rightId: "cost", text });

  describe("saving a trade-off note for a pair that has one", () => {
    it("keeps the id the pair already had", async () => {
      const { core } = projectWith({ [PROJECT_FILES.quality]: { items: [], tradeoffs: [note("t1")] } });
      expect((await new QualityRepository(core).upsertTradeoff(note("t2", "Changed"))).id).toBe("t1");
    });

    it("replaces the note for the pair", async () => {
      const { core, read } = projectWith({ [PROJECT_FILES.quality]: { items: [], tradeoffs: [note("t1")] } });
      await new QualityRepository(core).upsertTradeoff(note("t2", "Changed"));
      expect(read(PROJECT_FILES.quality).tradeoffs).toHaveLength(1);
    });
  });
});

describe("A collection repository", () => {
  describe("moving an item", () => {
    it("puts it at the new place in the list", async () => {
      const items = [{ id: "TR-001", name: "A", timing: "", description: "" }, { id: "TR-002", name: "B", timing: "", description: "" }];
      const { core, read } = projectWith({ [PROJECT_FILES.roadmap]: { transitions: items, workPackages: [] } });
      await new CollectionRepository(core, collections.transitions).move("TR-002", 0);
      expect(read(PROJECT_FILES.roadmap).transitions.map((t: { id: string }) => t.id)).toEqual(["TR-002", "TR-001"]);
    });
  });
});

describe("A document repository", () => {
  describe("replacing the vision", () => {
    it("saves the new one", async () => {
      const { core, read } = projectWith();
      const vision = { ...normalizeVision(null), summary: "A calmer payments platform" };
      await new DocumentRepository(core, PROJECT_FILES.vision, normalizeVision).update(() => vision);
      expect(read(PROJECT_FILES.vision).summary).toBe("A calmer payments platform");
    });
  });
});
