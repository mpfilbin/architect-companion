import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { DiagramRepository } from "../../src/storage/DiagramRepository";
import { FolderCatalog, type NoteFolderHooks } from "../../src/storage/FolderCatalog";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { SketchRepository } from "../../src/storage/SketchRepository";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";

const META = JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });

/** Hooks for a project whose notes have no report entries: diagrams and sketches never use them. */
const noNotes: NoteFolderHooks = {
  noteFilesIn: () => [],
  reportEntriesOf: async () => new Map(),
  followMovedNotes: async () => {},
  dropReportEntries: async () => {},
};

/** A project "P" with the folders, diagrams and sketches over an in-memory file system. */
function project() {
  const fs = new InMemoryFileSystem().seed("P/architect.json", META);
  const core = new ProjectCore(fs, "P");
  const folders = new FolderCatalog(core, noNotes);
  return { fs, core, folders, diagrams: new DiagramRepository(core, folders), sketches: new SketchRepository(core, folders) };
}

describe("The folder catalog", () => {
  describe("creating a folder", () => {
    it("lists it under its module", async () => {
      const { folders } = project();
      await folders.create("diagrams", "", "Context");
      expect(folders.list("diagrams")).toEqual(["Context"]);
    });

    it("keeps it out of the other modules", async () => {
      const { folders } = project();
      await folders.create("diagrams", "", "Context");
      expect(folders.list("sketches")).toEqual([]);
    });

    it("can nest it inside another", async () => {
      const { folders } = project();
      await folders.create("diagrams", "", "Context");
      expect(await folders.create("diagrams", "Context", "Payments")).toBe("Context/Payments");
    });

    it("refuses a name that is taken, whatever its case", async () => {
      const { folders } = project();
      await folders.create("diagrams", "", "Context");
      await expect(folders.create("diagrams", "", "context")).rejects.toThrow('"context" already exists there');
    });

    it("refuses a parent that is not there", async () => {
      const { folders } = project();
      await expect(folders.create("diagrams", "Nowhere", "Context")).rejects.toThrow("That folder no longer exists");
    });
  });

  describe("renaming a folder", () => {
    it("brings the diagrams in it along", async () => {
      const { folders, diagrams } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD", "Context");
      await folders.rename("diagrams", "Context", "Systems");
      expect(diagrams.list().map((d) => d.fileName)).toEqual(["Systems/overview.mmd"]);
    });

    it("follows the report's choices of the diagrams in it", async () => {
      const { folders, diagrams, core } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD", "Context");
      await core.changeMeta((meta) => ({ ...meta, report: { diagrams: ["Context/overview.mmd"], sketches: [] } }));
      await folders.rename("diagrams", "Context", "Systems");
      expect((await core.readMeta()).report?.diagrams).toEqual(["Systems/overview.mmd"]);
    });

    it("refuses the top level", async () => {
      const { folders } = project();
      await expect(folders.rename("diagrams", "", "Systems")).rejects.toThrow("That folder no longer exists");
    });
  });

  describe("deleting a folder", () => {
    it("takes the diagrams in it with it", async () => {
      const { folders, diagrams } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD", "Context");
      await folders.delete("diagrams", "Context");
      expect(diagrams.list()).toEqual([]);
    });

    it("takes them out of the report's choices", async () => {
      const { folders, diagrams, core } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD", "Context");
      await core.changeMeta((meta) => ({ ...meta, report: { diagrams: ["Context/overview.mmd", "other.mmd"], sketches: [] } }));
      await folders.delete("diagrams", "Context");
      expect((await core.readMeta()).report?.diagrams).toEqual(["other.mmd"]);
    });
  });

  describe("counting what a folder holds", () => {
    it("counts the files at any depth", async () => {
      const { folders, diagrams } = project();
      await folders.create("diagrams", "", "Context");
      await folders.create("diagrams", "Context", "Payments");
      await diagrams.create("One", "mermaid", "graph TD", "Context");
      await diagrams.create("Two", "mermaid", "graph TD", "Context/Payments");
      expect(folders.fileCount("diagrams", "Context")).toBe(2);
    });
  });

  describe("moving a diagram", () => {
    it("puts it in the folder", async () => {
      const { folders, diagrams } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD");
      expect(await diagrams.move("overview.mmd", "Context")).toBe("Context/overview.mmd");
    });

    it("refuses a name that folder already has", async () => {
      const { folders, diagrams } = project();
      await folders.create("diagrams", "", "Context");
      await diagrams.create("Overview", "mermaid", "graph TD");
      await diagrams.create("Overview", "mermaid", "graph TD", "Context");
      await expect(diagrams.move("overview.mmd", "Context")).rejects.toThrow("already has a file named overview.mmd");
    });
  });

  describe("renaming a sketch", () => {
    it("keeps it in its folder", async () => {
      const { folders, sketches } = project();
      await folders.create("sketches", "", "Ideas");
      await sketches.create("First", "Ideas");
      expect(await sketches.rename("Ideas/first.tldr", "Second")).toBe("Ideas/second.tldr");
    });
  });
});

describe("The diagram repository", () => {
  describe("creating a diagram of a type nobody supports", () => {
    it("refuses it", async () => {
      const { diagrams } = project();
      await expect(diagrams.create("Overview", "nonsense", "x")).rejects.toThrow("Choose a supported diagram type");
    });
  });

  describe("creating two diagrams with one title", () => {
    it("numbers the second one's file", async () => {
      const { diagrams } = project();
      await diagrams.create("Overview", "mermaid", "graph TD");
      expect((await diagrams.create("Overview", "mermaid", "graph TD")).fileName).toBe("overview-2.mmd");
    });
  });

  describe("saving a diagram's source", () => {
    it("ends the file with a newline", async () => {
      const { diagrams } = project();
      await diagrams.create("Overview", "mermaid", "graph TD");
      expect((await diagrams.saveSource("overview.mmd", "graph LR")).source).toBe("graph LR\n");
    });
  });

  describe("asking for a diagram whose name is not safe", () => {
    it("finds none", () => {
      const { diagrams } = project();
      expect(diagrams.file("../architect.json")).toBeNull();
    });

    it("refuses to open it", async () => {
      const { diagrams } = project();
      await expect(diagrams.read("../architect.json")).rejects.toThrow("Diagram file name is not valid");
    });
  });

  describe("deleting a diagram", () => {
    it("takes it out of the report's choices", async () => {
      const { diagrams, core } = project();
      await diagrams.create("Overview", "mermaid", "graph TD");
      await core.changeMeta((meta) => ({ ...meta, report: { diagrams: ["overview.mmd"], sketches: [] } }));
      await diagrams.delete("overview.mmd");
      expect((await core.readMeta()).report?.diagrams).toEqual([]);
    });
  });
});

describe("The sketch repository", () => {
  describe("creating a sketch", () => {
    it("starts it empty", async () => {
      const { sketches } = project();
      expect((await sketches.create("First")).text).toBe("{}\n");
    });
  });

  describe("saving a sketch", () => {
    it("keeps the text it was given", async () => {
      const { sketches } = project();
      await sketches.create("First");
      expect((await sketches.save("first.tldr", "{}\n")).text).toBe("{}\n");
    });
  });

  describe("opening a sketch that is gone", () => {
    it("says so", async () => {
      const { sketches } = project();
      await expect(sketches.read("gone.tldr")).rejects.toThrow("That sketch no longer exists");
    });
  });
});
