import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { NOTES_INDEX } from "../../src/domain/notes";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

const EMPTY_INDEX = "---\nlinked: []\nreport: []\n---\n";
const INDEX_PATH = `P/${NOTES_INDEX}`;
const REPORT = "Architecture report.md";

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { ...env, store, index: () => env.vault.text(INDEX_PATH) ?? "" };
}

describe("Listing notes", () => {
  describe("when notes are at any depth", () => {
    const listed = async () => {
      const { vault, store } = await setup();
      await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
      await vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
      await vault.seed("P/notes/.hidden.md", "x");
      await vault.seed(INDEX_PATH, EMPTY_INDEX);
      await vault.seed("P/notes/diagram.png", "x");
      return store.listNotes();
    };

    it("lists project notes, without the index, dot files or other files", async () => {
      expect((await listed()).notes.map((n) => [n.title, n.folder, n.source])).toEqual([
        ["Sync", "meetings", "project"],
        ["Kickoff", "", "project"],
      ]);
    });

    it("reports none missing", async () => {
      expect((await listed()).missing).toEqual([]);
    });
  });

  describe("when the folder holds Excalidraw drawings", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
      await loaded.vault.seed("P/notes/Drawing.excalidraw.md", "compressed scene");
      await loaded.vault.seed("Team/Board.excalidraw.md", "compressed scene");
      await loaded.vault.seed("Team/Weekly.md", "# Weekly\n");
      return loaded;
    };

    it("does not treat them as notes", async () => {
      const { store } = await seeded();
      expect((await store.listNotes()).notes.map((n) => n.title)).toEqual(["Kickoff"]);
    });

    it("does not offer them to link", async () => {
      const { store } = await seeded();
      expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/Weekly.md"]);
    });

    it("refuses to link one", async () => {
      const { store } = await seeded();
      await expect(store.linkNote("Team/Board.excalidraw.md")).rejects.toThrow("That note no longer exists");
    });
  });

  describe("when the index cannot be parsed", () => {
    const broken = async () => {
      const loaded = await setup();
      await loaded.vault.seed(INDEX_PATH, "---\nlinked: [unclosed\n---\n");
      await loaded.vault.seed("Team/B.md", "b");
      return loaded;
    };

    it("treats it as empty", async () => {
      const { store } = await broken();
      expect((await store.listNotes()).notes).toEqual([]);
    });

    it("reports a problem", async () => {
      const { store } = await broken();
      await store.listNotes();
      expect(store.problems().map((p) => p.file)).toContain(NOTES_INDEX);
    });

    it("refuses to write it", async () => {
      const { store } = await broken();
      await expect(store.linkNote("Team/B.md")).rejects.toThrow(`${NOTES_INDEX} could not be read; fix or remove it before saving`);
    });
  });
});

describe("Counting notes", () => {
  it("counts project notes and resolved linked notes in the snapshot", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.linkNote("Team/B.md");
    expect((await store.loadAll()).noteCount).toBe(2);
  });
});

describe("Creating a note", () => {
  describe("when it uses a template", () => {
    it("names it readably", async () => {
      const { store } = await setup();
      expect((await store.createNote("Platform sync", "meeting")).path).toBe("P/notes/Platform sync.md");
    });

    it("fills it from the template", async () => {
      const { vault, store } = await setup();
      await store.createNote("Platform sync", "meeting");
      expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
    });
  });

  describe("when the name clashes", () => {
    it("suffixes the path", async () => {
      const { store } = await setup();
      await store.createNote("Platform sync", "meeting");
      expect((await store.createNote("Platform sync", "blank")).path).toBe("P/notes/Platform sync 2.md");
    });

    it("makes a blank note a heading with its title", async () => {
      const { vault, store } = await setup();
      await store.createNote("Platform sync", "meeting");
      await store.createNote("Platform sync", "blank");
      expect(vault.text("P/notes/Platform sync 2.md")).toBe("# Platform sync\n");
    });
  });

  describe("when the name is the index's own", () => {
    it("never creates the note at the index path", async () => {
      const { store } = await setup();
      expect((await store.createNote("_index", "blank")).path).toBe("P/notes/_index 2.md");
    });

    it("writes no index when there was none", async () => {
      const { store, vault } = await setup();
      await store.createNote("_index", "blank");
      expect(vault.text(INDEX_PATH)).toBeUndefined();
    });

    it("leaves an existing index as it was", async () => {
      const { store, vault } = await setup();
      await vault.seed(INDEX_PATH, EMPTY_INDEX);
      await store.createNote("_index", "blank");
      expect(vault.text(INDEX_PATH)).toBe(EMPTY_INDEX);
    });
  });

  describe("when a same-named note is created after a note was linked", () => {
    const created = async () => {
      const { vault, store, index } = await setup();
      await vault.seed("Projects/Kickoff.md", "# Kickoff\n");
      await store.linkNote("Projects/Kickoff.md");
      await store.setInReport("Projects/Kickoff.md", true);
      const indexBefore = index();
      await store.createNote("Kickoff", "blank");
      return { store, indexBefore, listed: await store.listNotes() };
    };

    it("stores the linked note's full path in the index", async () => {
      expect((await created()).indexBefore).toContain('"[[Projects/Kickoff]]"');
    });

    it("keeps the linked note, in the report", async () => {
      expect((await created()).listed.notes.find((n) => n.source === "linked")).toMatchObject({ path: "Projects/Kickoff.md", inReport: true });
    });

    it("lists the new note, not in the report", async () => {
      expect((await created()).listed.notes.find((n) => n.source === "project")).toMatchObject({ path: "P/notes/Kickoff.md", inReport: false });
    });

    it("reports none missing", async () => {
      expect((await created()).listed.missing).toEqual([]);
    });

    it("reports only the linked note", async () => {
      const { store } = await created();
      expect((await store.reportNotes(REPORT)).map((n) => n.path)).toEqual(["Projects/Kickoff.md"]);
    });
  });
});

describe("Linking a note", () => {
  const linked = async () => {
    const loaded = await setup();
    await loaded.vault.seed("Team/Weekly.md", "# Weekly\n");
    await loaded.store.linkNote("Team/Weekly.md");
    return loaded;
  };

  it("adds it to the index", async () => {
    expect((await linked()).index()).toContain('linked:\n  - "[[Team/Weekly]]"');
  });

  it("marks the index as managed", async () => {
    expect((await linked()).index()).toContain("This file is managed by Architect Companion.");
  });

  it("lists it, resolved", async () => {
    const { store } = await linked();
    expect((await store.listNotes()).notes.find((n) => n.source === "linked")).toMatchObject({ path: "Team/Weekly.md", title: "Weekly", folder: "Team" });
  });

  it("adds it only once when linked again", async () => {
    const { store, index } = await linked();
    await store.linkNote("Team/Weekly.md");
    expect((index().match(/Weekly/g) ?? []).length).toBe(1);
  });

  it("refuses a note inside the project", async () => {
    const { store } = await setup();
    await expect(store.linkNote("P/notes/x.md")).rejects.toThrow("Choose a note outside this project");
  });

  it("refuses a note that does not exist", async () => {
    const { store } = await setup();
    await expect(store.linkNote("Nope.md")).rejects.toThrow("That note no longer exists");
  });
});

describe("Linking a note whose name a link cannot hold", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.vault.seed("Team/C# guidelines.md", "c");
    await loaded.vault.seed("Team/Plain.md", "p");
    await loaded.vault.seed("P/notes/Q|A.md", "q");
    return loaded;
  };

  it("does not offer it as a link candidate", async () => {
    const { store } = await seeded();
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/Plain.md"]);
  });

  it("refuses to link it, saying to rename it", async () => {
    const { store } = await seeded();
    await expect(store.linkNote("Team/C# guidelines.md")).rejects.toThrow("has characters a link cannot hold (# ^ [ ] |); rename it first");
  });

  it("refuses to put it in the report", async () => {
    const { store } = await seeded();
    await expect(store.setInReport("P/notes/Q|A.md", true)).rejects.toThrow("rename it first");
  });

  it("leaves the index's lists empty", async () => {
    const { store, index } = await seeded();
    await store.linkNote("Team/C# guidelines.md").catch(() => undefined);
    await store.setInReport("P/notes/Q|A.md", true).catch(() => undefined);
    expect([index().includes("linked: []"), index().includes("report: []")]).toEqual([true, true]);
  });
});

describe("Offering link candidates", () => {
  it("offers notes outside the project that are not already linked", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/B.md", "b");
    await vault.seed("Team/C.md", "c");
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/pic.png", "x");
    await store.linkNote("Team/B.md");
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/C.md"]);
  });
});

describe("Missing linked notes", () => {
  describe("when a linked note is gone", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.vault.seed(INDEX_PATH, '---\nlinked:\n  - "[[Gone]]"\nreport:\n  - "[[Gone]]"\n---\nBody\n');
      return loaded;
    };

    it("is reported as missing", async () => {
      const { store } = await seeded();
      expect((await store.listNotes()).missing).toEqual([{ entry: "[[Gone]]", linkpath: "Gone", inReport: true }]);
    });

    it("is no longer reported once its entry is removed", async () => {
      const { store } = await seeded();
      await store.unlinkNote("[[Gone]]");
      expect((await store.listNotes()).missing).toEqual([]);
    });

    it("is gone from the index once removed", async () => {
      const { store, index } = await seeded();
      await store.unlinkNote("[[Gone]]");
      expect(index()).not.toContain("Gone");
    });

    it("leaves the index's body alone", async () => {
      const { store, index } = await seeded();
      await store.unlinkNote("[[Gone]]");
      expect(index()).toContain("Body\n");
    });
  });

  describe("when report-only entries are unresolved", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.vault.seed(INDEX_PATH, '---\nlinked:\n  - "[[Gone]]"\nreport:\n  - "[[Gone|Old]]"\n  - "[[Deleted]]"\n  - "[[Deleted]]"\n---\n');
      return loaded;
    };

    it("reports each once", async () => {
      const { store } = await seeded();
      expect((await store.listNotes()).missing).toEqual([
        { entry: "[[Gone]]", linkpath: "Gone", inReport: true },
        { entry: "[[Deleted]]", linkpath: "Deleted", inReport: true },
      ]);
    });

    it("removes one by its entry, leaving the other", async () => {
      const { store } = await seeded();
      await store.unlinkNote("[[Deleted]]");
      expect((await store.listNotes()).missing).toEqual([{ entry: "[[Gone]]", linkpath: "Gone", inReport: true }]);
    });

    it("drops the entry from the index", async () => {
      const { store, index } = await seeded();
      await store.unlinkNote("[[Deleted]]");
      expect(index()).not.toContain("Deleted");
    });
  });
});

describe("Putting notes in the report", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.vault.seed("P/notes/A.md", "a");
    await loaded.vault.seed("Team/B.md", "b");
    await loaded.store.linkNote("Team/B.md");
    await loaded.store.setInReport("P/notes/A.md", true);
    await loaded.store.setInReport("Team/B.md", true);
    return loaded;
  };

  it("marks both notes as in the report", async () => {
    const { store } = await seeded();
    expect((await store.listNotes()).notes.filter((n) => n.inReport).map((n) => n.title).sort()).toEqual(["A", "B"]);
  });

  it("keeps their order in the report", async () => {
    const { store } = await seeded();
    expect((await store.reportNotes(REPORT)).map((n) => n.title)).toEqual(["A", "B"]);
  });

  it("takes a note out when asked", async () => {
    const { store } = await seeded();
    await store.setInReport("P/notes/A.md", false);
    expect((await store.reportNotes(REPORT)).map((n) => n.title)).toEqual(["B"]);
  });

  it("takes a note out of the report when it is unlinked", async () => {
    const { store } = await seeded();
    await store.setInReport("P/notes/A.md", false);
    await store.unlinkNote("Team/B.md");
    expect((await store.listNotes()).notes.some((n) => n.inReport)).toBe(false);
  });

  it("unlinking leaves only the project note listed", async () => {
    const { store } = await seeded();
    await store.unlinkNote("Team/B.md");
    expect((await store.listNotes()).notes.map((n) => n.title)).toEqual(["A"]);
  });

  describe("when the note is not a project or linked note", () => {
    const refused = async () => {
      const loaded = await setup();
      await loaded.vault.seed("Elsewhere/Private.md", "private");
      return { ...loaded, result: loaded.store.setInReport("Elsewhere/Private.md", true) };
    };

    it("refuses", async () => {
      await expect((await refused()).result).rejects.toThrow("That note no longer exists");
    });

    it("does not add it to the index", async () => {
      const { index, result } = await refused();
      await result.catch(() => undefined);
      expect(index()).not.toContain("Private");
    });
  });

  describe("when a project note is put in", () => {
    it("adds it to the index", async () => {
      const { vault, store, index } = await setup();
      await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
      await store.setInReport("P/notes/Kickoff.md", true);
      expect(index()).toContain("Kickoff");
    });
  });

  describe("when the index has hand-written entries", () => {
    const written = async () => {
      const { vault, store, index } = await setup();
      await vault.seed("P/notes/A.md", "a");
      await vault.seed(INDEX_PATH, '---\nlinked: []\nreport:\n  - "Notes/B.md"\n  - 42\n---\nBody\n');
      await store.setInReport("P/notes/A.md", true);
      return index();
    };

    it("adds the new entry", async () => {
      expect(await written()).toContain("[[P/notes/A]]");
    });

    it("keeps a hand-written path", async () => {
      expect(await written()).toContain("Notes/B.md");
    });

    it("keeps a hand-written number", async () => {
      expect(await written()).toContain("42");
    });

    it("keeps the body", async () => {
      expect(await written()).toContain("Body\n");
    });
  });
});

describe("Building the report's notes", () => {
  it("returns entries with link text relative to the report, and missing entries", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "alpha");
    await vault.seed(INDEX_PATH, '---\nlinked: []\nreport:\n  - "[[A]]"\n  - "[[Gone]]"\n---\n');
    expect(await store.reportNotes(REPORT)).toEqual([
      { title: "A", missing: false, linktext: "A", path: "P/notes/A.md", markdown: "alpha" },
      { title: "Gone", missing: true, linktext: "Gone", path: null, markdown: "" },
    ]);
  });
});

describe("Deleting a note", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.vault.seed("P/notes/A.md", "a");
    await loaded.vault.seed("Team/B.md", "b");
    await loaded.store.setInReport("P/notes/A.md", true);
    return loaded;
  };

  describe("when it is a project note", () => {
    it("deletes it", async () => {
      const { vault, store } = await seeded();
      await store.deleteNote("P/notes/A.md");
      expect(vault.getFileByPath("P/notes/A.md")).toBeNull();
    });

    it("drops it from the report", async () => {
      const { store, index } = await seeded();
      await store.deleteNote("P/notes/A.md");
      expect(index()).not.toContain("P/notes/A");
    });
  });

  describe("when it is outside the project", () => {
    it("refuses", async () => {
      const { store } = await seeded();
      await expect(store.deleteNote("Team/B.md")).rejects.toThrow("That note no longer exists");
    });
  });

  describe("when it is the index", () => {
    it("refuses", async () => {
      const { store } = await seeded();
      await expect(store.deleteNote(INDEX_PATH)).rejects.toThrow("That note no longer exists");
    });
  });
});

describe("Reading a note", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.vault.seed("P/notes/A.md", "alpha");
    await loaded.vault.seed("Elsewhere/C.md", "secret");
    return loaded;
  };

  it("reads a project note", async () => {
    const { store } = await seeded();
    expect(await store.readNote("P/notes/A.md")).toBe("alpha");
  });

  it("refuses a note elsewhere in the vault", async () => {
    const { store } = await seeded();
    await expect(store.readNote("Elsewhere/C.md")).rejects.toThrow("That note no longer exists");
  });

  it("finds no file for a note elsewhere in the vault", async () => {
    const { store } = await seeded();
    expect(store.noteFile("Elsewhere/C.md")).toBeNull();
  });

  describe("when a linked note's listing was overtaken by an older one", () => {
    const overtaken = async () => {
      const { vault, store } = await setup();
      await vault.seed("Team/B.md", "beta");
      await store.linkNote("Team/B.md");
      const fresh = await store.listNotes();
      // An overlapping, older listing finishes last and leaves the shared cache without the new link.
      await store.unlinkNote("Team/B.md");
      vi.spyOn(store, "listNotes").mockResolvedValueOnce(fresh);
      return store;
    };

    it("is not found from the shared cache", async () => {
      expect((await overtaken()).noteFile("Team/B.md")).toBeNull();
    });

    it("is read from its own listing", async () => {
      expect(await (await overtaken()).readNote("Team/B.md")).toBe("beta");
    });
  });
});

describe("Creating a note in a folder", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.store.createFolder("notes", "", "meetings");
    return loaded;
  };

  it("puts it in the folder", async () => {
    const { store } = await seeded();
    expect(await store.createNote("Platform sync", "meeting", "meetings")).toMatchObject({ path: "P/notes/meetings/Platform sync.md", title: "Platform sync", folder: "meetings" });
  });

  it("fills it from the template", async () => {
    const { vault, store } = await seeded();
    await store.createNote("Platform sync", "meeting", "meetings");
    expect(vault.text("P/notes/meetings/Platform sync.md")).toContain("## Agenda");
  });

  it("suffixes a name that clashes within the folder", async () => {
    const { store } = await seeded();
    await store.createNote("Platform sync", "meeting", "meetings");
    expect((await store.createNote("Platform sync", "meeting", "meetings")).path).toBe("P/notes/meetings/Platform sync 2.md");
  });

  it("avoids the index's own name at the top level", async () => {
    const { store } = await seeded();
    expect((await store.createNote("_index", "meeting")).path).toBe("P/notes/_index 2.md");
  });

  it("refuses a folder that is gone", async () => {
    const { store } = await seeded();
    await expect(store.createNote("x", "meeting", "gone")).rejects.toThrow("That folder no longer exists");
  });
});

describe("Listing the notes folders", () => {
  it("lists them at any depth, including ones just created", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/a/b/c.md", "x");
    await store.createFolder("notes", "a", "d");
    expect(store.listFolders("notes")).toEqual(["a", "a/b", "a/d"]);
  });

  it("lists none for another module", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/a/b/c.md", "x");
    expect(store.listFolders("diagrams")).toEqual([]);
  });
});

describe("Renaming a note", () => {
  describe("when it is in a folder and in the report", () => {
    const renamed = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/meetings/Sync.md", "s");
      await loaded.vault.seed("P/notes/Other.md", "o");
      await loaded.store.setInReport("P/notes/meetings/Sync.md", true);
      await loaded.store.setInReport("P/notes/Other.md", true);
      return { ...loaded, path: await loaded.store.renameNote("P/notes/meetings/Sync.md", " Weekly  sync ") };
    };

    it("names it from its title, keeping its folder", async () => {
      expect((await renamed()).path).toBe("P/notes/meetings/Weekly sync.md");
    });

    it("moves the content", async () => {
      expect((await renamed()).vault.text("P/notes/meetings/Weekly sync.md")).toBe("s");
    });

    it("leaves nothing under the old name", async () => {
      expect((await renamed()).vault.getFileByPath("P/notes/meetings/Sync.md")).toBeNull();
    });

    it("keeps it in the report, in order", async () => {
      const { store } = await renamed();
      expect((await store.reportNotes(REPORT)).map((n) => [n.title, n.missing])).toEqual([["Weekly sync", false], ["Other", false]]);
    });

    it("updates its entry in the index", async () => {
      expect((await renamed()).index()).toContain("[[P/notes/meetings/Weekly sync]]");
    });

    it("leaves no stale entry", async () => {
      expect((await renamed()).index()).not.toContain("Sync]]");
    });
  });

  describe("when the name is unchanged", () => {
    it("renames nothing", async () => {
      const { vault, store } = await setup();
      await vault.seed("P/notes/A.md", "a");
      expect(await store.renameNote("P/notes/A.md", "A")).toBe("P/notes/A.md");
    });
  });

  describe("when the name is not usable", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/A.md", "a");
      await loaded.vault.seed("P/notes/B.md", "b");
      await loaded.vault.seed("Team/C.md", "c");
      return loaded;
    };

    it.each([
      ["is taken", "B", "A note named B.md already exists in that folder"],
      ["is blank", "  ", "Note name is required"],
      ["is the index's", "_index", "already exists in that folder"],
    ])("refuses a name that %s", async (_why, name, message) => {
      const { store } = await seeded();
      await expect(store.renameNote("P/notes/A.md", name)).rejects.toThrow(message);
    });

    it("refuses a note that is not a project note", async () => {
      const { store } = await seeded();
      await expect(store.renameNote("Team/C.md", "D")).rejects.toThrow("That note no longer exists");
    });

    it("leaves the note as it was", async () => {
      const { vault, store } = await seeded();
      await store.renameNote("P/notes/A.md", "B").catch(() => undefined);
      expect(vault.text("P/notes/A.md")).toBe("a");
    });
  });
});

describe("Moving a note", () => {
  describe("when it is in the report", () => {
    const moved = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/A.md", "a");
      await loaded.store.createFolder("notes", "", "archive");
      await loaded.store.setInReport("P/notes/A.md", true);
      return { ...loaded, path: await loaded.store.moveNote("P/notes/A.md", "archive") };
    };

    it("returns the new path", async () => {
      expect((await moved()).path).toBe("P/notes/archive/A.md");
    });

    it("moves the content", async () => {
      expect((await moved()).vault.text("P/notes/archive/A.md")).toBe("a");
    });

    it("follows it in the index", async () => {
      expect((await moved()).index()).toContain("[[P/notes/archive/A]]");
    });

    it("stays put when moved to where it is", async () => {
      const { store } = await moved();
      expect(await store.moveNote("P/notes/archive/A.md", "archive")).toBe("P/notes/archive/A.md");
    });

    it("moves back to the top level, and its entry follows", async () => {
      const { store, index } = await moved();
      expect(await store.moveNote("P/notes/archive/A.md", "")).toBe("P/notes/A.md");
      expect(index()).toContain("[[P/notes/A]]");
    });
  });

  describe("when it cannot move", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/A.md", "a");
      await loaded.vault.seed("P/notes/archive/A.md", "other");
      await loaded.vault.seed("Team/C.md", "c");
      return loaded;
    };

    it("refuses a name that is already there", async () => {
      const { store } = await seeded();
      await expect(store.moveNote("P/notes/A.md", "archive")).rejects.toThrow("That folder already has a file named A.md");
    });

    it("refuses a folder that is gone", async () => {
      const { store } = await seeded();
      await expect(store.moveNote("P/notes/A.md", "gone")).rejects.toThrow("That folder no longer exists");
    });

    it("refuses a note that is not a project note", async () => {
      const { store } = await seeded();
      await expect(store.moveNote("Team/C.md", "archive")).rejects.toThrow("That note no longer exists");
    });
  });
});

describe("Renaming a notes folder", () => {
  const renamed = async () => {
    const loaded = await setup();
    await loaded.vault.seed("P/notes/meetings/Sync.md", "s");
    await loaded.vault.seed("P/notes/meetings/old/Deep.md", "d");
    await loaded.vault.seed("P/notes/Top.md", "t");
    for (const path of ["P/notes/meetings/Sync.md", "P/notes/meetings/old/Deep.md", "P/notes/Top.md"]) await loaded.store.setInReport(path, true);
    return { ...loaded, path: await loaded.store.renameFolder("notes", "meetings", "calls") };
  };

  it("returns the new path", async () => {
    expect((await renamed()).path).toBe("calls");
  });

  it("moves the notes at any depth", async () => {
    expect((await renamed()).vault.text("P/notes/calls/old/Deep.md")).toBe("d");
  });

  it("keeps every note in the report", async () => {
    const { store } = await renamed();
    expect((await store.reportNotes(REPORT)).map((n) => [n.title, n.missing]).sort()).toEqual([["Deep", false], ["Sync", false], ["Top", false]]);
  });

  it.each(["[[P/notes/calls/Sync]]", "[[P/notes/calls/old/Deep]]", "[[P/notes/Top]]"])("has the entry %s in the index", async (entry) => {
    expect((await renamed()).index()).toContain(entry);
  });

  it("leaves no entry under the old folder", async () => {
    expect((await renamed()).index()).not.toContain("meetings");
  });
});

describe("Deleting a notes folder", () => {
  describe("when its notes are in the report", () => {
    const deleted = async () => {
      const loaded = await setup();
      await loaded.vault.seed("P/notes/meetings/Sync.md", "s");
      await loaded.vault.seed("P/notes/meetings/old/Deep.md", "d");
      await loaded.vault.seed("P/notes/meetings2/Keep.md", "k");
      await loaded.vault.seed("P/notes/Top.md", "t");
      for (const path of ["P/notes/meetings/Sync.md", "P/notes/meetings/old/Deep.md", "P/notes/meetings2/Keep.md", "P/notes/Top.md"]) await loaded.store.setInReport(path, true);
      await loaded.store.deleteFolder("notes", "meetings");
      return loaded;
    };

    it("removes the folder", async () => {
      expect((await deleted()).vault.getFolderByPath("P/notes/meetings")).toBeNull();
    });

    it("removes the notes deep inside", async () => {
      expect((await deleted()).vault.text("P/notes/meetings/old/Deep.md")).toBeUndefined();
    });

    it("leaves the other notes", async () => {
      const { store } = await deleted();
      expect((await store.listNotes()).notes.map((n) => n.title).sort()).toEqual(["Keep", "Top"]);
    });

    it("drops their report entries", async () => {
      const { index } = await deleted();
      expect([index().includes("Sync"), index().includes("Deep")]).toEqual([false, false]);
    });

    it("keeps the other entries", async () => {
      const { index } = await deleted();
      expect([index().includes("[[P/notes/meetings2/Keep]]"), index().includes("[[P/notes/Top]]")]).toEqual([true, true]);
    });
  });

  describe("when its notes are not in the report", () => {
    it("deletes it without needing an index", async () => {
      const { vault, store } = await setup();
      await vault.seed("P/notes/meetings/Sync.md", "s");
      await store.deleteFolder("notes", "meetings");
      expect(vault.getFolderByPath("P/notes/meetings")).toBeNull();
    });
  });
});
