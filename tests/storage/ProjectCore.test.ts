import { describe, expect, it } from "vitest";
import { normalizeRisks } from "../../src/domain/normalize";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { NEWER_FORMAT, NOT_A_PROJECT } from "../../src/storage/project-format";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

const META = (extra: object = {}) => JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01", ...extra });

/** A core over a project folder "P" holding architect.json and whatever else the test seeds. */
function coreWith(files: Record<string, string> = {}, meta = META()) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", meta);
  for (const [path, text] of Object.entries(files)) fs.seed(`P/${path}`, text);
  return { fs, core: new ProjectCore(fs, "P") };
}

describe("The project core", () => {
  describe("running work one at a time", () => {
    it("starts the second job only when the first has finished", async () => {
      const { core } = coreWith();
      const order: string[] = [];
      const first = core.serialize(async () => {
        order.push("first starts");
        await Promise.resolve();
        order.push("first ends");
      });
      const second = core.serialize(async () => void order.push("second starts"));
      await Promise.all([first, second]);
      expect(order).toEqual(["first starts", "first ends", "second starts"]);
    });

    it("keeps going after a job fails", async () => {
      const { core } = coreWith();
      await core.serialize(async () => Promise.reject(new Error("no"))).catch(() => undefined);
      expect(await core.serialize(async () => "done")).toBe("done");
    });

    it("refuses once the project's architect.json is gone", async () => {
      const { core, fs } = coreWith();
      await fs.trash("P/architect.json");
      await expect(core.serialize(async () => "late save")).rejects.toThrow(NOT_A_PROJECT);
    });
  });

  describe("reading a JSON document", () => {
    it("reports a file that is not JSON as a problem", async () => {
      const { core } = coreWith({ "risks.json": "{ nope" });
      await core.readJson("risks.json", normalizeRisks);
      expect(core.problems()[0]?.file).toBe("risks.json");
    });

    it("gives an empty document for a file that is not there", async () => {
      const { core } = coreWith();
      expect(await core.readJson("risks.json", normalizeRisks)).toEqual({ items: [] });
    });
  });

  describe("updating a JSON document", () => {
    it("keeps keys it does not know", async () => {
      const { core, fs } = coreWith({ "risks.json": JSON.stringify({ items: [], fromNewer: 1 }) });
      await core.updateDoc("risks.json", normalizeRisks, (doc) => doc);
      expect(JSON.parse(fs.text("P/risks.json")!)).toMatchObject({ fromNewer: 1 });
    });

    it("refuses a file that did not load", async () => {
      const { core } = coreWith({ "risks.json": "{ nope" });
      await core.readJson("risks.json", normalizeRisks);
      await expect(core.updateDoc("risks.json", normalizeRisks, (doc) => doc)).rejects.toThrow("risks.json could not be read");
    });

    it("refuses a project a newer format wrote", async () => {
      const { core } = coreWith({}, META({ schemaVersion: SCHEMA_VERSION + 1 }));
      await expect(core.updateDoc("risks.json", normalizeRisks, (doc) => doc)).rejects.toThrow(NEWER_FORMAT);
    });
  });

  describe("stamping the project as changed", () => {
    it("moves architect.json's updated date", async () => {
      const { core, fs } = coreWith();
      await core.touchMeta();
      expect(JSON.parse(fs.text("P/architect.json")!).updated).not.toBe("2026-01-01");
    });

    it("keeps going when architect.json cannot be written", async () => {
      const { core } = coreWith({}, "{ nope");
      await expect(core.touchMeta()).resolves.toBeUndefined();
    });
  });

  describe("remembering a deleted item's id", () => {
    it("lists it among the retired ids", async () => {
      const { core } = coreWith();
      await core.retire("R-001");
      expect([...(await core.retiredIds())]).toEqual(["R-001"]);
    });
  });
});
