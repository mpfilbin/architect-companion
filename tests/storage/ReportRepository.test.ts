import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { DiagramRepository } from "../../src/storage/DiagramRepository";
import { isAllowedExport } from "../../src/storage/export-paths";
import { FolderCatalog } from "../../src/storage/FolderCatalog";
import { NoteFiles } from "../../src/storage/NoteFiles";
import { NotesIndexFile } from "../../src/storage/NotesIndexFile";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { ReportRepository } from "../../src/storage/ReportRepository";
import { SketchRepository } from "../../src/storage/SketchRepository";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";
import { vaultOver } from "../support/doubles/vault";

const META = JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });
const NOTES_INDEX = (report: string[]) => `---\nlinked: []\nreport: [${report.map((entry) => `"${entry}"`).join(", ")}]\n---\n`;

/** A project "P" with the report's parts wired up as the store wires them. */
function project(files: Record<string, string> = {}) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", META);
  for (const [path, text] of Object.entries(files)) fs.seed(path, text);
  const vault = vaultOver(fs);
  const core = new ProjectCore(fs, "P");
  const noteFiles = new NoteFiles(core);
  const index = new NotesIndexFile(core, vault);
  const folders = new FolderCatalog(core, {
    noteFilesIn: (path) => noteFiles.pathsIn(path),
    reportEntriesOf: (paths) => index.reportEntriesOf(paths),
    followMovedNotes: (moves) => index.followMovedNotes(moves),
    dropReportEntries: (stale) => index.dropReportEntries(stale),
  });
  const diagrams = new DiagramRepository(core, folders);
  const sketches = new SketchRepository(core, folders);
  return { fs, core, diagrams, sketches, report: new ReportRepository(core, vault, diagrams, sketches, index) };
}

const names = (items: { fileName: string }[]) => items.map((item) => item.fileName).sort();

describe("The report repository", () => {
  describe("before any choice has been made", () => {
    it("includes every diagram", async () => {
      const { report, diagrams } = project();
      await diagrams.create("One", "mermaid", "graph TD");
      await diagrams.create("Two", "mermaid", "graph TD");
      expect(names(await report.diagramsInReport())).toEqual(["one.mmd", "two.mmd"]);
    });

    it("includes every sketch", async () => {
      const { report, sketches } = project();
      await sketches.create("First");
      expect(names(await report.sketchesInReport())).toEqual(["first.tldr"]);
    });
  });

  describe("taking a diagram out of the report", () => {
    it("leaves the others in", async () => {
      const { report, diagrams } = project();
      await diagrams.create("One", "mermaid", "graph TD");
      await diagrams.create("Two", "mermaid", "graph TD");
      await report.setIncluded("diagram", "one.mmd", false);
      expect(names(await report.diagramsInReport())).toEqual(["two.mmd"]);
    });

    it("puts it back when asked to", async () => {
      const { report, diagrams } = project();
      await diagrams.create("One", "mermaid", "graph TD");
      await report.setIncluded("diagram", "one.mmd", false);
      await report.setIncluded("diagram", "one.mmd", true);
      expect(names(await report.diagramsInReport())).toEqual(["one.mmd"]);
    });

    it("refuses a diagram that is not there", async () => {
      const { report } = project();
      await expect(report.setIncluded("diagram", "gone.mmd", false)).rejects.toThrow("That diagram no longer exists");
    });
  });

  describe("taking a sketch out of the report", () => {
    it("refuses a sketch that is not there", async () => {
      const { report } = project();
      await expect(report.setIncluded("sketch", "gone.tldr", false)).rejects.toThrow("That sketch no longer exists");
    });
  });

  describe("listing the notes in the report", () => {
    it("reads each note it points at", async () => {
      const { report } = project({ "P/notes/_index.md": NOTES_INDEX(["[[P/notes/a]]"]), "P/notes/a.md": "alpha" });
      expect((await report.notes("Architecture report.md"))[0]).toMatchObject({ title: "a", missing: false, markdown: "alpha" });
    });

    it("lists a note that is gone as missing", async () => {
      const { report } = project({ "P/notes/_index.md": NOTES_INDEX(["[[Gone]]"]) });
      expect((await report.notes("Architecture report.md"))[0]).toMatchObject({ title: "Gone", missing: true, path: null });
    });

    it("is empty when there is no index", async () => {
      const { report } = project();
      expect(await report.notes("Architecture report.md")).toEqual([]);
    });
  });

  describe("writing an export", () => {
    it("writes a report file", async () => {
      const { report, fs } = project();
      await report.writeExport("Architecture report.md", "# Report");
      expect(fs.text("P/Architecture report.md")).toBe("# Report");
    });

    it("creates the folders of a diagram export", async () => {
      const { report, fs } = project();
      await report.writeExport("diagrams/exports/Context/overview.svg", "<svg/>");
      expect(fs.text("P/diagrams/exports/Context/overview.svg")).toBe("<svg/>");
    });

    it("overwrites an export written before", async () => {
      const { report, fs } = project();
      await report.writeExport("Architecture report.md", "old");
      await report.writeExport("Architecture report.md", "new");
      expect(fs.text("P/Architecture report.md")).toBe("new");
    });

    it("refuses a path that is not an export location, writing nothing", async () => {
      const { report, fs } = project();
      await report.writeExport("architect.json", "{}").catch(() => undefined);
      expect(fs.text("P/architect.json")).toBe(META);
    });

    it("says why it refused", async () => {
      const { report } = project();
      await expect(report.writeExport("architect.json", "{}")).rejects.toThrow("Export path is not allowed");
    });
  });

  describe("asking whether an export exists", () => {
    it("says yes for one that was written", async () => {
      const { report } = project();
      await report.writeExport("Architecture report.pdf", "x");
      expect(report.exportExists("Architecture report.pdf")).toBe(true);
    });

    it("says no for a path that is not an export location, even when a file is there", () => {
      const { report } = project();
      expect(report.exportExists("architect.json")).toBe(false);
    });
  });
});

describe("The places an export may be written (C-1)", () => {
  it.each([
    "Architecture report.md",
    "Architecture report.pdf",
    "diagrams/exports/overview.svg",
    "diagrams/exports/Context/Payments/overview.svg",
    "report-assets/overview.svg",
    "sketches/exports/first.svg",
  ])("allows %s", (path) => {
    expect(isAllowedExport(path)).toBe(true);
  });

  it.each([
    "architect.json",
    "Architecture report.txt",
    "diagrams/overview.mmd",
    "diagrams/exports/",
    "diagrams/exports//overview.svg",
    "diagrams/exports/.hidden/overview.svg",
    "diagrams/exports/..\\overview.svg",
    "diagrams/exports/../architect.json",
    "report-assets",
    "../outside.svg",
  ])("refuses %s", (path) => {
    expect(isAllowedExport(path)).toBe(false);
  });
});
