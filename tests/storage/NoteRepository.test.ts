import { describe, expect, it, vi } from "vitest";
import { NOTES_INDEX } from "../../src/domain/notes";
import { SCHEMA_VERSION } from "../../src/domain/types";
import { FolderCatalog } from "../../src/storage/FolderCatalog";
import { NoteFiles } from "../../src/storage/NoteFiles";
import { NoteRepository } from "../../src/storage/NoteRepository";
import { NotesIndexFile } from "../../src/storage/NotesIndexFile";
import { ProjectCore } from "../../src/storage/ProjectCore";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";
import { vaultOver } from "../support/doubles/vault";

const META = JSON.stringify({ schemaVersion: SCHEMA_VERSION, name: "Payments", description: "", created: "2026-01-01", updated: "2026-01-01" });

/** A project "P" in a vault holding `files` (full vault path → text), with the notes wired up as the store wires them. */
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
  const notes = new NoteRepository(core, vault, noteFiles, index, folders);
  return { fs, core, notes, folders, index };
}

const paths = (list: { path: string }[]) => list.map((note) => note.path);

describe("The note repository", () => {
  describe("creating a note", () => {
    it("puts it under notes/, named from its title", async () => {
      const { notes } = project();
      expect((await notes.create("Kick-off meeting", "blank")).path).toBe("P/notes/Kick-off meeting.md");
    });

    it("puts it in the folder asked for", async () => {
      const { notes, folders } = project();
      await folders.create("notes", "", "meetings");
      expect((await notes.create("Kick-off", "blank", "meetings")).folder).toBe("meetings");
    });

    it("refuses a folder that is not there", async () => {
      const { notes } = project();
      await expect(notes.create("Kick-off", "blank", "nowhere")).rejects.toThrow("That folder no longer exists");
    });

    it("numbers a second note with the same title", async () => {
      const { notes } = project();
      await notes.create("Kick-off", "blank");
      expect((await notes.create("Kick-off", "blank")).path).toBe("P/notes/Kick-off 2.md");
    });
  });

  describe("listing the notes", () => {
    it("lists the project's notes", async () => {
      const { notes } = project({ "P/notes/a.md": "a" });
      expect(paths((await notes.list()).notes)).toEqual(["P/notes/a.md"]);
    });

    it("leaves out the index and notes in dot folders", async () => {
      const { notes } = project({ "P/notes/a.md": "a", [`P/${NOTES_INDEX}`]: "---\nlinked: []\nreport: []\n---\n", "P/notes/.hidden/b.md": "b" });
      expect(paths((await notes.list()).notes)).toEqual(["P/notes/a.md"]);
    });

    it("lists a linked note after the project's own", async () => {
      const { notes } = project({ "P/notes/a.md": "a", "Team/B.md": "b" });
      await notes.link("Team/B.md");
      expect(paths((await notes.list()).notes)).toEqual(["P/notes/a.md", "Team/B.md"]);
    });

    it("lists a link whose note is gone as missing", async () => {
      const { notes, fs } = project({ "Team/B.md": "b" });
      await notes.link("Team/B.md");
      await fs.trash("Team/B.md");
      expect((await notes.list()).missing.map((note) => note.linkpath)).toEqual(["Team/B"]);
    });
  });

  describe("linking a note", () => {
    it("refuses one inside the project", async () => {
      const { notes } = project({ "P/notes/a.md": "a" });
      await expect(notes.link("P/notes/a.md")).rejects.toThrow("Choose a note outside this project");
    });

    it("refuses a file that is not a note", async () => {
      const { notes } = project({ "Team/B.png": "x" });
      await expect(notes.link("Team/B.png")).rejects.toThrow("That note no longer exists");
    });

    it("does not list it twice when linked twice", async () => {
      const { notes } = project({ "Team/B.md": "b" });
      await notes.link("Team/B.md");
      await notes.link("Team/B.md");
      expect(paths((await notes.list()).notes)).toEqual(["Team/B.md"]);
    });
  });

  describe("unlinking a note", () => {
    it("takes it out of the list and the report", async () => {
      const { notes } = project({ "Team/B.md": "b" });
      await notes.link("Team/B.md");
      await notes.setInReport("Team/B.md", true);
      await notes.unlink("Team/B.md");
      expect((await notes.list()).notes).toEqual([]);
    });
  });

  describe("choosing a note for the report", () => {
    it("marks it as in the report", async () => {
      const { notes } = project({ "P/notes/a.md": "a" });
      await notes.setInReport("P/notes/a.md", true);
      expect((await notes.list()).notes[0]?.inReport).toBe(true);
    });

    it("refuses a file that is not one of the project's notes", async () => {
      const { notes } = project({ "Team/B.md": "b" });
      await expect(notes.setInReport("Team/B.md", true)).rejects.toThrow("That note no longer exists");
    });
  });

  describe("renaming a note that is in the report", () => {
    it("keeps it in the report", async () => {
      const { notes } = project({ "P/notes/a.md": "a" });
      await notes.setInReport("P/notes/a.md", true);
      const path = await notes.rename("P/notes/a.md", "Renamed");
      expect((await notes.list()).notes.find((note) => note.path === path)?.inReport).toBe(true);
    });

    it("refuses a name another note in the folder has", async () => {
      const { notes } = project({ "P/notes/a.md": "a", "P/notes/b.md": "b" });
      await expect(notes.rename("P/notes/a.md", "b")).rejects.toThrow("A note named b.md already exists in that folder");
    });
  });

  describe("moving a note that is in the report", () => {
    it("keeps it in the report", async () => {
      const { notes, folders } = project({ "P/notes/a.md": "a" });
      await folders.create("notes", "", "meetings");
      await notes.setInReport("P/notes/a.md", true);
      const path = await notes.move("P/notes/a.md", "meetings");
      expect((await notes.list()).notes.find((note) => note.path === path)?.inReport).toBe(true);
    });
  });

  describe("deleting a note that is in the report", () => {
    it("removes its report entry", async () => {
      const { notes, index } = project({ "P/notes/a.md": "a" });
      await notes.setInReport("P/notes/a.md", true);
      await notes.delete("P/notes/a.md");
      expect((await index.read()).index.report).toEqual([]);
    });

    it("refuses a note that is not one of the project's", async () => {
      const { notes } = project({ "Team/B.md": "b" });
      await expect(notes.delete("Team/B.md")).rejects.toThrow("That note no longer exists");
    });
  });

  describe("renaming a folder of notes that are in the report", () => {
    it("keeps them in the report", async () => {
      const { notes, folders } = project();
      await folders.create("notes", "", "meetings");
      const note = await notes.create("Kick-off", "blank", "meetings");
      await notes.setInReport(note.path, true);
      await folders.rename("notes", "meetings", "workshops");
      expect((await notes.list()).notes[0]).toMatchObject({ path: "P/notes/workshops/Kick-off.md", inReport: true });
    });
  });

  describe("choosing which vault notes can be linked", () => {
    it("offers notes elsewhere in the vault", () => {
      const { notes } = project({ "Team/B.md": "b" });
      expect(paths(notes.linkCandidates())).toEqual(["Team/B.md"]);
    });

    it("leaves out the project's own notes", () => {
      const { notes } = project({ "P/notes/a.md": "a" });
      expect(notes.linkCandidates()).toEqual([]);
    });

    it("leaves out Excalidraw drawings", () => {
      const { notes } = project({ "Team/Sketch.excalidraw.md": "x" });
      expect(notes.linkCandidates()).toEqual([]);
    });

    it("leaves out notes a link cannot name", () => {
      const { notes } = project({ "Team/Idea #1.md": "x" });
      expect(notes.linkCandidates()).toEqual([]);
    });

    it("leaves out notes already linked", async () => {
      const { notes } = project({ "Team/B.md": "b" });
      await notes.link("Team/B.md");
      expect(notes.linkCandidates()).toEqual([]);
    });
  });

  describe("reading a note", () => {
    it("reads a project note", async () => {
      const { notes } = project({ "P/notes/a.md": "alpha" });
      expect(await notes.read("P/notes/a.md")).toBe("alpha");
    });

    it("refuses a note elsewhere in the vault that is not linked", async () => {
      const { notes } = project({ "Team/B.md": "beta" });
      await expect(notes.read("Team/B.md")).rejects.toThrow("That note no longer exists");
    });
  });

  describe("when a linked note's listing was overtaken by an older one", () => {
    const overtaken = async () => {
      const { notes } = project({ "Team/B.md": "beta" });
      await notes.link("Team/B.md");
      const fresh = await notes.list();
      // An overlapping, older listing finishes last and leaves the shared cache without the new link.
      await notes.unlink("Team/B.md");
      vi.spyOn(notes, "list").mockResolvedValueOnce(fresh);
      return notes;
    };

    it("is not found from the shared cache", async () => {
      expect((await overtaken()).noteFile("Team/B.md")).toBeNull();
    });

    it("is read from its own listing", async () => {
      expect(await (await overtaken()).read("Team/B.md")).toBe("beta");
    });
  });
});
