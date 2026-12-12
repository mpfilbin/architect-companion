import { describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { DecisionRepository } from "../../src/storage/DecisionRepository";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";
import { yaml } from "../support/doubles/yaml";

const META = (extra: object = {}) => JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01", ...extra });
const draft = (title: string, extra: object = {}) => ({ ...blankAdr("2026-12-12"), title, ...extra });

/** A project "P" holding decisions; `meta` is architect.json's text. */
function projectWith(meta = META()) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", meta);
  const core = new ProjectCore(fs, "P");
  return { fs, core, decisions: new DecisionRepository(core, yaml) };
}

describe("The decision repository", () => {
  describe("saving a new decision", () => {
    it("numbers it from 0001", async () => {
      const { decisions } = projectWith();
      expect((await decisions.save(draft("Use Postgres"))).id).toBe("0001");
    });

    it("names its file from the number and title", async () => {
      const { decisions } = projectWith();
      expect((await decisions.save(draft("Use Postgres"))).fileName).toBe("0001-use-postgres.md");
    });

    it("numbers the next one after the last", async () => {
      const { decisions } = projectWith();
      await decisions.save(draft("Use Postgres"));
      expect((await decisions.save(draft("Use Kafka"))).id).toBe("0002");
    });

    it("refuses one with no title", async () => {
      const { decisions } = projectWith();
      await expect(decisions.save(draft(" "))).rejects.toThrow("Decision title is required");
    });

    it("saves an unknown status as proposed", async () => {
      const { decisions } = projectWith();
      expect((await decisions.save(draft("Use Postgres", { status: "nonsense" }))).status).toBe("proposed");
    });
  });

  describe("saving a decision whose file was deleted meanwhile", () => {
    it("does not bring it back", async () => {
      const { decisions } = projectWith();
      const saved = await decisions.save(draft("Use Postgres"));
      await decisions.delete(saved.fileName);
      await expect(decisions.save(saved)).rejects.toThrow("That decision no longer exists");
    });
  });

  describe("deleting a decision", () => {
    it("does not give its number to the next one", async () => {
      const { decisions } = projectWith();
      const saved = await decisions.save(draft("Use Postgres"));
      await decisions.delete(saved.fileName);
      expect((await decisions.save(draft("Use Kafka"))).id).toBe("0002");
    });

    it("puts the decision it superseded back as accepted", async () => {
      const { decisions } = projectWith();
      const old = await decisions.save(draft("Use MySQL"));
      const replacement = await decisions.save(draft("Use Postgres", { supersedes: old.id }));
      await decisions.delete(replacement.fileName);
      expect((await decisions.read(old.fileName)).status).toBe("accepted");
    });
  });

  describe("saving a decision that supersedes another", () => {
    it("marks the other as superseded by it", async () => {
      const { decisions } = projectWith();
      const old = await decisions.save(draft("Use MySQL"));
      const replacement = await decisions.save(draft("Use Postgres", { supersedes: old.id }));
      expect((await decisions.read(old.fileName)).supersededBy).toBe(replacement.id);
    });
  });

  describe("listing the decisions", () => {
    it("puts the newest number first", async () => {
      const { decisions } = projectWith();
      await decisions.save(draft("Use Postgres"));
      await decisions.save(draft("Use Kafka"));
      expect((await decisions.list()).map((adr) => adr.id)).toEqual(["0002", "0001"]);
    });

    it("leaves out a README", async () => {
      const { fs, decisions } = projectWith();
      fs.seed("P/decisions/README.md", "# Decisions");
      expect(await decisions.list()).toEqual([]);
    });
  });

  describe("in a project a newer format wrote", () => {
    it("refuses to save", async () => {
      const { decisions } = projectWith(META({ schemaVersion: SCHEMA_VERSION + 1 }));
      await expect(decisions.save(draft("Use Postgres"))).rejects.toThrow("newer format");
    });
  });

  describe("asking for the file of a name that is not safe", () => {
    it("finds none", () => {
      const { decisions } = projectWith();
      expect(decisions.file("../architect.json")).toBeNull();
    });
  });
});
