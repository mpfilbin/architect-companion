import { describe, expect, it } from "vitest";
import { blankRisk } from "../../src/domain/risks";
import { blankTransition, blankWorkPackage } from "../../src/domain/roadmap";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { CollectionRepository } from "../../src/storage/CollectionRepository";
import * as collections from "../../src/storage/collections";
import { PROJECT_FILES } from "../../src/storage/paths";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

const META = JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });

/** A project "P" over an in-memory file system, with the lists of `files` already saved. */
function projectWith(files: Record<string, unknown> = {}) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", META);
  for (const [path, value] of Object.entries(files)) fs.seed(`P/${path}`, JSON.stringify(value));
  const core = new ProjectCore(fs, "P");
  const saved = (path: string) => JSON.parse(fs.text(`P/${path}`)!);
  return { core, fs, saved };
}

const risk = (id: string, name = "Vendor lock-in") => ({ ...blankRisk([]), id, name });
const transition = (id: string) => ({ ...blankTransition([]), id, name: "Phase" });
const workPackage = (id: string, extra: object = {}) => ({ ...blankWorkPackage([]), id, name: "Migrate", ...extra });

describe("A collection repository", () => {
  describe("saving an item", () => {
    it("adds it to the list", async () => {
      const { core, saved } = projectWith();
      await new CollectionRepository(core, collections.risks).upsert(risk("RISK-001"));
      expect(saved(PROJECT_FILES.risks).items.map((item: { id: string }) => item.id)).toEqual(["RISK-001"]);
    });

    it("replaces the item with the same id", async () => {
      const { core, saved } = projectWith({ [PROJECT_FILES.risks]: { items: [risk("RISK-001", "Old")] } });
      await new CollectionRepository(core, collections.risks).upsert(risk("RISK-001", "New"));
      expect(saved(PROJECT_FILES.risks).items.map((item: { name: string }) => item.name)).toEqual(["New"]);
    });

    it("refuses an item the rules do not allow, writing nothing", async () => {
      const { core, saved } = projectWith({ [PROJECT_FILES.risks]: { items: [] } });
      await new CollectionRepository(core, collections.risks).upsert(risk("RISK-001", " ")).catch(() => undefined);
      expect(saved(PROJECT_FILES.risks).items).toEqual([]);
    });

    it("says what was wrong with a refused item", async () => {
      const { core } = projectWith();
      await expect(new CollectionRepository(core, collections.risks).upsert(risk("RISK-001", " "))).rejects.toThrow("Risk name is required");
    });
  });

  describe("saving a new item whose id is taken on disk", () => {
    it("gives it the next free number", async () => {
      const { core } = projectWith({ [PROJECT_FILES.risks]: { items: [risk("RISK-001")] } });
      const stored = await new CollectionRepository(core, collections.risks).upsert(risk("RISK-001", "Another"), { isNew: true });
      expect(stored.id).toBe("RISK-002");
    });

    it("keeps the item that was there", async () => {
      const { core, saved } = projectWith({ [PROJECT_FILES.risks]: { items: [risk("RISK-001", "First")] } });
      await new CollectionRepository(core, collections.risks).upsert(risk("RISK-001", "Another"), { isNew: true });
      expect(saved(PROJECT_FILES.risks).items.map((item: { name: string }) => item.name)).toEqual(["First", "Another"]);
    });
  });

  describe("deleting an item", () => {
    it("removes it from the list", async () => {
      const { core, saved } = projectWith({ [PROJECT_FILES.risks]: { items: [risk("RISK-001")] } });
      await new CollectionRepository(core, collections.risks).delete("RISK-001");
      expect(saved(PROJECT_FILES.risks).items).toEqual([]);
    });

    it("keeps its number from being given to a new item", async () => {
      const { core } = projectWith({ [PROJECT_FILES.risks]: { items: [risk("RISK-001")] } });
      const repository = new CollectionRepository(core, collections.risks);
      await repository.delete("RISK-001");
      expect((await repository.upsert(risk("RISK-001", "Again"), { isNew: true })).id).toBe("RISK-002");
    });
  });

  describe("a list whose items keep their numbers when deleted", () => {
    it("does not retire the id", async () => {
      const item = { id: "Q-1", characteristicId: "performance" };
      const { core } = projectWith({ [PROJECT_FILES.quality]: { items: [item], tradeoffs: [] } });
      await new CollectionRepository(core, collections.qualityItems).delete("Q-1");
      expect([...(await core.retiredIds())]).toEqual([]);
    });
  });

  describe("saving a work package", () => {
    it("drops a dependency on itself", async () => {
      const { core } = projectWith();
      const stored = await new CollectionRepository(core, collections.workPackages).upsert(workPackage("WP-001", { dependsOn: ["WP-001", "WP-002"] }));
      expect(stored.dependsOn).toEqual(["WP-002"]);
    });

    it("drops a dependency on the id it was renumbered to", async () => {
      const { core } = projectWith({ [PROJECT_FILES.roadmap]: { transitions: [], workPackages: [workPackage("WP-001")] } });
      const stored = await new CollectionRepository(core, collections.workPackages).upsert(workPackage("WP-001", { dependsOn: ["WP-002"] }), { isNew: true });
      expect(stored.dependsOn).toEqual([]);
    });
  });

  describe("deleting a transition", () => {
    it("leaves its work packages unscheduled", async () => {
      const { core, saved } = projectWith({ [PROJECT_FILES.roadmap]: { transitions: [transition("TR-001")], workPackages: [workPackage("WP-001", { transitionId: "TR-001" })] } });
      await new CollectionRepository(core, collections.transitions).delete("TR-001");
      expect(saved(PROJECT_FILES.roadmap).workPackages[0].transitionId).toBe("");
    });
  });
});
