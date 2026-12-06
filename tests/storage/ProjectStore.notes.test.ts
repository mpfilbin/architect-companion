import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { NOTES_INDEX } from "../../src/domain/notes";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.app, "P");
  return { ...env, store };
}

describe("ProjectStore notes", () => {
  it("lists project notes at any depth, without the index or dot files", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
    await vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
    await vault.seed("P/notes/.hidden.md", "x");
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: []\nreport: []\n---\n");
    await vault.seed("P/notes/diagram.png", "x");
    const { notes, missing } = await store.listNotes();
    expect(notes.map((n) => [n.title, n.folder, n.source])).toEqual([
      ["Sync", "meetings", "project"],
      ["Kickoff", "", "project"],
    ]);
    expect(missing).toEqual([]);
  });

  it("creates a note from a template, with a readable name and clash suffix", async () => {
    const { vault, store } = await setup();
    const first = await store.createNote("Platform sync", "meeting");
    expect(first.path).toBe("P/notes/Platform sync.md");
    expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
    const second = await store.createNote("Platform sync", "blank");
    expect(second.path).toBe("P/notes/Platform sync 2.md");
    expect(vault.text("P/notes/Platform sync 2.md")).toBe("# Platform sync\n");
  });

  it("never creates a note at the index path", async () => {
    const { vault, store } = await setup();
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: []\nreport: []\n---\n");
    expect((await store.createNote("_index", "blank")).path).toBe("P/notes/_index 2.md");
    const { vault: fresh, store: other } = await setup();
    expect((await other.createNote("_index", "blank")).path).toBe("P/notes/_index 2.md");
    expect(fresh.text(`P/${NOTES_INDEX}`)).toBeUndefined();
    expect(vault.text(`P/${NOTES_INDEX}`)).toBe("---\nlinked: []\nreport: []\n---\n");
  });

  it("links an outside note into the index, resolves it, and refuses project or missing files", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/Weekly.md", "# Weekly\n");
    await store.linkNote("Team/Weekly.md");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("linked:\n  - \"[[Team/Weekly]]\"");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("This file is managed by Architect Companion.");
    const { notes } = await store.listNotes();
    expect(notes.find((n) => n.source === "linked")).toMatchObject({ path: "Team/Weekly.md", title: "Weekly", folder: "Team" });
    await expect(store.linkNote("P/notes/x.md")).rejects.toThrow("Choose a note outside this project");
    await expect(store.linkNote("Nope.md")).rejects.toThrow("That note no longer exists");
    await store.linkNote("Team/Weekly.md");
    expect((vault.text(`P/${NOTES_INDEX}`)!.match(/Weekly/g) ?? []).length).toBe(1);
  });

  it("reports missing linked notes and removes them by entry", async () => {
    const { vault, store } = await setup();
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked:\n  - \"[[Gone]]\"\nreport:\n  - \"[[Gone]]\"\n---\nBody\n");
    const { missing } = await store.listNotes();
    expect(missing).toEqual([{ entry: "[[Gone]]", linkpath: "Gone", inReport: true }]);
    await store.unlinkNote("[[Gone]]");
    expect((await store.listNotes()).missing).toEqual([]);
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("Gone");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("Body\n");
  });

  it("reports unresolved report-only entries as missing, once, and removes them by entry", async () => {
    const { vault, store } = await setup();
    await vault.seed(
      `P/${NOTES_INDEX}`,
      "---\nlinked:\n  - \"[[Gone]]\"\nreport:\n  - \"[[Gone|Old]]\"\n  - \"[[Deleted]]\"\n  - \"[[Deleted]]\"\n---\n",
    );
    const { missing } = await store.listNotes();
    expect(missing).toEqual([
      { entry: "[[Gone]]", linkpath: "Gone", inReport: true },
      { entry: "[[Deleted]]", linkpath: "Deleted", inReport: true },
    ]);
    await store.unlinkNote("[[Deleted]]");
    expect((await store.listNotes()).missing).toEqual([{ entry: "[[Gone]]", linkpath: "Gone", inReport: true }]);
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("Deleted");
  });

  it("toggles notes in the report, keeping order, and unlink also removes from the report", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.linkNote("Team/B.md");
    await store.setInReport("P/notes/A.md", true);
    await store.setInReport("Team/B.md", true);
    let { notes } = await store.listNotes();
    expect(notes.filter((n) => n.inReport).map((n) => n.title).sort()).toEqual(["A", "B"]);
    expect((await store.reportNotes("Architecture report.md")).map((n) => n.title)).toEqual(["A", "B"]);
    await store.setInReport("P/notes/A.md", false);
    await store.unlinkNote("Team/B.md");
    ({ notes } = await store.listNotes());
    expect(notes.some((n) => n.inReport)).toBe(false);
    expect(notes.map((n) => n.title)).toEqual(["A"]);
  });

  it("deletes only project notes, and drops them from the report", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.setInReport("P/notes/A.md", true);
    await store.deleteNote("P/notes/A.md");
    expect(vault.getFileByPath("P/notes/A.md")).toBeNull();
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("P/notes/A");
    await expect(store.deleteNote("Team/B.md")).rejects.toThrow("That note no longer exists");
    await expect(store.deleteNote(`P/${NOTES_INDEX}`)).rejects.toThrow("That note no longer exists");
  });

  it("reads only project and linked notes", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "alpha");
    await vault.seed("Elsewhere/C.md", "secret");
    expect(await store.readNote("P/notes/A.md")).toBe("alpha");
    await expect(store.readNote("Elsewhere/C.md")).rejects.toThrow("That note no longer exists");
    expect(store.noteFile("Elsewhere/C.md")).toBeNull();
  });

  it("reads a linked note from its own listing, whatever another listing left behind", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/B.md", "beta");
    await store.linkNote("Team/B.md");
    const fresh = await store.listNotes();
    // An overlapping, older listing finishes last and leaves the shared cache without the new link.
    await store.unlinkNote("Team/B.md");
    vi.spyOn(store, "listNotes").mockResolvedValueOnce(fresh);
    expect(store.noteFile("Team/B.md")).toBeNull();
    expect(await store.readNote("Team/B.md")).toBe("beta");
  });

  it("does not offer, and refuses to link or report, a note whose name a link cannot hold", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/C# guidelines.md", "c");
    await vault.seed("Team/Plain.md", "p");
    await vault.seed("P/notes/Q|A.md", "q");
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/Plain.md"]);
    await expect(store.linkNote("Team/C# guidelines.md")).rejects.toThrow("has characters a link cannot hold (# ^ [ ] |); rename it first");
    await expect(store.setInReport("P/notes/Q|A.md", true)).rejects.toThrow("rename it first");
    const index = vault.text(`P/${NOTES_INDEX}`)!;
    expect(index).toContain("linked: []");
    expect(index).toContain("report: []");
  });

  it("puts only a project note or a linked note in the report, not any file of the vault", async () => {
    const { vault, store } = await setup();
    await vault.seed("Elsewhere/Private.md", "private");
    await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
    await expect(store.setInReport("Elsewhere/Private.md", true)).rejects.toThrow("That note no longer exists");
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("Private");
    await store.setInReport("P/notes/Kickoff.md", true);
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("Kickoff");
  });

  it("offers link candidates outside the project, not already linked", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/B.md", "b");
    await vault.seed("Team/C.md", "c");
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/pic.png", "x");
    await store.linkNote("Team/B.md");
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/C.md"]);
  });

  it("returns report entries with link text relative to the report, and missing entries", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "alpha");
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: []\nreport:\n  - \"[[A]]\"\n  - \"[[Gone]]\"\n---\n");
    expect(await store.reportNotes("Architecture report.md")).toEqual([
      { title: "A", missing: false, linktext: "A", path: "P/notes/A.md", markdown: "alpha" },
      { title: "Gone", missing: true, linktext: "Gone", path: null, markdown: "" },
    ]);
  });

  it("treats an unparseable index as empty, reports a problem, and refuses to write it", async () => {
    const { vault, store } = await setup();
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: [unclosed\n---\n");
    await vault.seed("Team/B.md", "b");
    expect((await store.listNotes()).notes).toEqual([]);
    expect(store.problems().map((p) => p.file)).toContain(NOTES_INDEX);
    await expect(store.linkNote("Team/B.md")).rejects.toThrow(`${NOTES_INDEX} could not be read; fix or remove it before saving`);
  });

  it("counts project and resolved linked notes in the snapshot", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.linkNote("Team/B.md");
    expect((await store.loadAll()).noteCount).toBe(2);
  });
  it("does not treat Excalidraw drawings as notes", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
    await vault.seed("P/notes/Drawing.excalidraw.md", "compressed scene");
    await vault.seed("Team/Board.excalidraw.md", "compressed scene");
    await vault.seed("Team/Weekly.md", "# Weekly\n");
    expect((await store.listNotes()).notes.map((n) => n.title)).toEqual(["Kickoff"]);
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/Weekly.md"]);
    await expect(store.linkNote("Team/Board.excalidraw.md")).rejects.toThrow("That note no longer exists");
  });

  it("keeps a linked note when a same-named note is created later", async () => {
    const { vault, store } = await setup();
    await vault.seed("Projects/Kickoff.md", "# Kickoff\n");
    await store.linkNote("Projects/Kickoff.md");
    await store.setInReport("Projects/Kickoff.md", true);
    // The index stores full paths, so the new notes/Kickoff.md (next to the index) can't take the link over.
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain('"[[Projects/Kickoff]]"');
    await store.createNote("Kickoff", "blank");
    const { notes, missing } = await store.listNotes();
    expect(notes.find((n) => n.source === "linked")).toMatchObject({ path: "Projects/Kickoff.md", inReport: true });
    expect(notes.find((n) => n.source === "project")).toMatchObject({ path: "P/notes/Kickoff.md", inReport: false });
    expect(missing).toEqual([]);
    expect((await store.reportNotes("Architecture report.md")).map((n) => n.path)).toEqual(["Projects/Kickoff.md"]);
  });

  it("keeps hand-written index entries it does not manage when it writes the index", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed(`P/${NOTES_INDEX}`, '---\nlinked: []\nreport:\n  - "Notes/B.md"\n  - 42\n---\nBody\n');
    await store.setInReport("P/notes/A.md", true);
    const text = vault.text(`P/${NOTES_INDEX}`)!;
    expect(text).toContain("[[P/notes/A]]");
    expect(text).toContain("Notes/B.md");
    expect(text).toContain("42");
    expect(text).toContain("Body\n");
  });
});

describe("ProjectStore note folders", () => {
  const index = (vault: { text(path: string): string | undefined }) => vault.text(`P/${NOTES_INDEX}`) ?? "";

  it("creates a note inside a folder, and refuses a folder that is gone or the index's own name", async () => {
    const { vault, store } = await setup();
    await store.createFolder("notes", "", "meetings");
    const note = await store.createNote("Platform sync", "meeting", "meetings");
    expect(note).toMatchObject({ path: "P/notes/meetings/Platform sync.md", title: "Platform sync", folder: "meetings" });
    expect(vault.text("P/notes/meetings/Platform sync.md")).toContain("## Agenda");
    expect((await store.createNote("Platform sync", "meeting", "meetings")).path).toBe("P/notes/meetings/Platform sync 2.md");
    expect((await store.createNote("_index", "meeting")).path).toBe("P/notes/_index 2.md");
    await expect(store.createNote("x", "meeting", "gone")).rejects.toThrow("That folder no longer exists");
  });

  it("lists the notes folders, and takes folders created and deleted there", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/a/b/c.md", "x");
    await store.createFolder("notes", "a", "d");
    expect(store.listFolders("notes")).toEqual(["a", "a/b", "a/d"]);
    expect(store.listFolders("diagrams")).toEqual([]);
  });

  it("renames a note from its title, keeping its folder, and its report entry follows", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/meetings/Sync.md", "s");
    await vault.seed("P/notes/Other.md", "o");
    await store.setInReport("P/notes/meetings/Sync.md", true);
    await store.setInReport("P/notes/Other.md", true);
    expect(await store.renameNote("P/notes/meetings/Sync.md", " Weekly  sync ")).toBe("P/notes/meetings/Weekly sync.md");
    expect(vault.text("P/notes/meetings/Weekly sync.md")).toBe("s");
    expect(vault.getFileByPath("P/notes/meetings/Sync.md")).toBeNull();
    expect((await store.reportNotes("Architecture report.md")).map((n) => [n.title, n.missing])).toEqual([["Weekly sync", false], ["Other", false]]);
    expect(index(vault)).toContain("[[P/notes/meetings/Weekly sync]]");
    expect(index(vault)).not.toContain("Sync]]");
  });

  it("renames nothing when the name is unchanged, and refuses a taken name, a blank one, the index and a non-note", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("P/notes/B.md", "b");
    await vault.seed("Team/C.md", "c");
    expect(await store.renameNote("P/notes/A.md", "A")).toBe("P/notes/A.md");
    await expect(store.renameNote("P/notes/A.md", "B")).rejects.toThrow("A note named B.md already exists in that folder");
    await expect(store.renameNote("P/notes/A.md", "  ")).rejects.toThrow("Note name is required");
    await expect(store.renameNote("P/notes/A.md", "_index")).rejects.toThrow("already exists in that folder");
    await expect(store.renameNote("Team/C.md", "D")).rejects.toThrow("That note no longer exists");
    expect(vault.text("P/notes/A.md")).toBe("a");
  });

  it("moves a note to another folder or the top level, and its report entry follows", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await store.createFolder("notes", "", "archive");
    await store.setInReport("P/notes/A.md", true);
    expect(await store.moveNote("P/notes/A.md", "archive")).toBe("P/notes/archive/A.md");
    expect(vault.text("P/notes/archive/A.md")).toBe("a");
    expect(index(vault)).toContain("[[P/notes/archive/A]]");
    expect(await store.moveNote("P/notes/archive/A.md", "archive")).toBe("P/notes/archive/A.md");
    expect(await store.moveNote("P/notes/archive/A.md", "")).toBe("P/notes/A.md");
    expect(index(vault)).toContain("[[P/notes/A]]");
  });

  it("refuses to move a note onto a name that is there, into a folder that is gone, or a non-note", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("P/notes/archive/A.md", "other");
    await vault.seed("Team/C.md", "c");
    await expect(store.moveNote("P/notes/A.md", "archive")).rejects.toThrow("That folder already has a file named A.md");
    await expect(store.moveNote("P/notes/A.md", "gone")).rejects.toThrow("That folder no longer exists");
    await expect(store.moveNote("Team/C.md", "archive")).rejects.toThrow("That note no longer exists");
  });

  it("renames a folder with its notes, and their report entries follow", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/meetings/Sync.md", "s");
    await vault.seed("P/notes/meetings/old/Deep.md", "d");
    await vault.seed("P/notes/Top.md", "t");
    for (const path of ["P/notes/meetings/Sync.md", "P/notes/meetings/old/Deep.md", "P/notes/Top.md"]) await store.setInReport(path, true);
    expect(await store.renameFolder("notes", "meetings", "calls")).toBe("calls");
    expect(vault.text("P/notes/calls/old/Deep.md")).toBe("d");
    expect((await store.reportNotes("Architecture report.md")).map((n) => [n.title, n.missing]).sort()).toEqual([["Deep", false], ["Sync", false], ["Top", false]]);
    expect(index(vault)).toContain("[[P/notes/calls/Sync]]");
    expect(index(vault)).toContain("[[P/notes/calls/old/Deep]]");
    expect(index(vault)).toContain("[[P/notes/Top]]");
    expect(index(vault)).not.toContain("meetings");
  });

  it("deletes a folder with its notes, and drops their report entries", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/meetings/Sync.md", "s");
    await vault.seed("P/notes/meetings/old/Deep.md", "d");
    await vault.seed("P/notes/meetings2/Keep.md", "k");
    await vault.seed("P/notes/Top.md", "t");
    for (const path of ["P/notes/meetings/Sync.md", "P/notes/meetings/old/Deep.md", "P/notes/meetings2/Keep.md", "P/notes/Top.md"]) await store.setInReport(path, true);
    await store.deleteFolder("notes", "meetings");
    expect(vault.getFolderByPath("P/notes/meetings")).toBeNull();
    expect(vault.text("P/notes/meetings/old/Deep.md")).toBeUndefined();
    expect((await store.listNotes()).notes.map((n) => n.title).sort()).toEqual(["Keep", "Top"]);
    expect(index(vault)).not.toContain("Sync");
    expect(index(vault)).not.toContain("Deep");
    expect(index(vault)).toContain("[[P/notes/meetings2/Keep]]");
    expect(index(vault)).toContain("[[P/notes/Top]]");
  });

  it("deletes a folder of notes that are not in the report without needing an index", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/meetings/Sync.md", "s");
    await store.deleteFolder("notes", "meetings");
    expect(vault.getFolderByPath("P/notes/meetings")).toBeNull();
  });
});
