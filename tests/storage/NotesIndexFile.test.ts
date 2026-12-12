import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { NOTES_INDEX } from "../../src/domain/notes";
import { NotesIndexFile, isNoteFile } from "../../src/storage/NotesIndexFile";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";
import { vaultOver } from "../support/doubles/vault";

const META = JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });
const index = (linked: string[], report: string[]) => `---\nlinked: [${linked.join(", ")}]\nreport: [${report.join(", ")}]\n---\nbody\n`;

/** A project "P" whose notes folder holds `notes` (path under P → text) and, optionally, an index. */
function project(notes: Record<string, string> = {}, indexText?: string) {
  const fs = new InMemoryFileSystem().seed("P/architect.json", META);
  for (const [path, text] of Object.entries(notes)) fs.seed(`P/${path}`, text);
  if (indexText !== undefined) fs.seed(`P/${NOTES_INDEX}`, indexText);
  const core = new ProjectCore(fs, "P");
  return { fs, core, notesIndex: new NotesIndexFile(core, vaultOver(fs)) };
}

describe("The notes index file", () => {
  describe("reading an index that is not there", () => {
    it("is empty", async () => {
      const { notesIndex } = project();
      expect((await notesIndex.read()).index).toEqual({ linked: [], report: [] });
    });
  });

  describe("reading an index with entries", () => {
    it("lists the linked notes", async () => {
      const { notesIndex } = project({}, index(['"[[Elsewhere/Idea]]"'], []));
      expect((await notesIndex.read()).index.linked).toEqual(["[[Elsewhere/Idea]]"]);
    });
  });

  describe("reading an index that cannot be parsed", () => {
    it("says it is unreadable", async () => {
      const { notesIndex } = project({}, "---\nlinked: [oops\n---\n");
      expect((await notesIndex.read()).unreadable).toBe(true);
    });

    it("reports it as a problem of the project", async () => {
      const { core, notesIndex } = project({}, "---\nlinked: [oops\n---\n");
      await notesIndex.read();
      expect(core.problems()[0]?.file).toBe(NOTES_INDEX);
    });
  });

  describe("updating the index", () => {
    it("creates it when there is none", async () => {
      const { fs, notesIndex } = project();
      await notesIndex.update((current) => ({ ...current, linked: ["[[A]]"] }));
      expect(fs.text(`P/${NOTES_INDEX}`)).toContain("[[A]]");
    });

    it("keeps entries it does not manage", async () => {
      const { fs, notesIndex } = project({}, "---\nlinked: [plain-text-entry]\nreport: []\n---\nbody\n");
      await notesIndex.update((current) => ({ ...current, linked: [...current.linked, "[[A]]"] }));
      expect(fs.text(`P/${NOTES_INDEX}`)).toContain("plain-text-entry");
    });

    it("refuses an index it could not read", async () => {
      const { notesIndex } = project({}, "---\nlinked: [oops\n---\n");
      await expect(notesIndex.update((current) => current)).rejects.toThrow("could not be read");
    });
  });

  describe("resolving an entry", () => {
    it("finds the note it points at", () => {
      const { notesIndex } = project({ "notes/Idea.md": "# Idea" });
      expect(notesIndex.resolve("[[P/notes/Idea]]")?.path).toBe("P/notes/Idea.md");
    });

    it("finds none for an entry that points at nothing", () => {
      const { notesIndex } = project();
      expect(notesIndex.resolve("[[Nowhere]]")).toBeNull();
    });

    it("finds none for an entry that is not a link", () => {
      const { notesIndex } = project({ "notes/Idea.md": "# Idea" });
      expect(notesIndex.resolve("P/notes/Idea.md")).toBeNull();
    });
  });

  describe("naming a note in the index", () => {
    it("uses its full vault path", () => {
      const { fs, notesIndex } = project({ "notes/Idea.md": "# Idea" });
      expect(notesIndex.entryFor(fs.file("P/notes/Idea.md")!)).toBe("[[P/notes/Idea]]");
    });

    it("refuses a note whose path a link cannot hold", () => {
      const { fs, notesIndex } = project({ "notes/Idea #1.md": "# Idea" });
      expect(() => notesIndex.entryFor(fs.file("P/notes/Idea #1.md")!)).toThrow("characters a link cannot hold");
    });
  });

  describe("telling whether an entry points at a note", () => {
    it("matches the same raw entry", () => {
      const { notesIndex } = project();
      expect(notesIndex.matches("[[A]]", "[[A]]")).toBe(true);
    });

    it("matches an entry that resolves to the note's path", () => {
      const { notesIndex } = project({ "notes/Idea.md": "# Idea" });
      expect(notesIndex.matches("[[Idea]]", "P/notes/Idea.md")).toBe(true);
    });
  });

  describe("following a note that moved", () => {
    it("points its report entry at the new path", async () => {
      const { fs, notesIndex } = project({ "notes/Idea.md": "# Idea" }, index(["[[P/notes/Idea]]"], ['"[[P/notes/Idea]]"']));
      const before = await notesIndex.reportEntriesOf(["P/notes/Idea.md"]);
      await notesIndex.followMovedNotes([...before.values()].map((entries) => ({ entries, to: "P/notes/Sub/Idea.md" })));
      expect(fs.text(`P/${NOTES_INDEX}`)).toContain("P/notes/Sub/Idea");
    });
  });

  describe("dropping the report entries of deleted notes", () => {
    it("removes them from the report", async () => {
      const { notesIndex } = project({}, index([], ['"[[Gone]]"', '"[[Kept]]"']));
      await notesIndex.dropReportEntries(["[[Gone]]"]);
      expect((await notesIndex.read()).index.report).toEqual(["[[Kept]]"]);
    });
  });
});

describe("Telling which files are notes", () => {
  const file = (name: string) => ({ path: `P/notes/${name}`, name, basename: name.replace(/\.[^.]+$/, ""), extension: name.split(".").pop()!, mtime: 0 });

  it("takes a Markdown file", () => {
    expect(isNoteFile(file("Idea.md"))).toBe(true);
  });

  it("leaves out an Excalidraw drawing", () => {
    expect(isNoteFile(file("Sketch.excalidraw.md"))).toBe(false);
  });

  it("leaves out a file of another kind", () => {
    expect(isNoteFile(file("Idea.png"))).toBe(false);
  });
});
