import { describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { NOTES_INDEX } from "../../src/domain/notes";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { StencilStore } from "../../src/storage/StencilStore";
import { NOT_TRASHED } from "../../src/kernel/files";
import { InMemoryFileSystem } from "../support/doubles/InMemoryFileSystem";
import { makeApp, seedProject } from "../support/vault";

/**
 * Since Obsidian 1.15.1, trashFile resolves to false when the file could not be moved to the system trash, and the
 * file stays. A delete then fails, and does nothing it would do after the file is gone.
 */
async function setup() {
  const env = makeApp();
  const state = { trashWorks: true };
  const real = env.app.fileManager.trashFile.bind(env.app.fileManager);
  env.app.fileManager.trashFile = async (file) => (state.trashWorks ? real(file) : false);
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, state, meta: () => JSON.parse(env.vault.text("P/architect.json")!) };
}

describe("Deleting a decision the trash refuses", () => {
  const refused = async () => {
    const loaded = await setup();
    const old = await loaded.store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old", status: "accepted" });
    const next = await loaded.store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: old.id });
    const updated = loaded.meta().updated;
    loaded.state.trashWorks = false;
    const result = loaded.store.deleteAdr(next.fileName);
    return { ...loaded, old, next, updated, result };
  };

  it("fails, saying it was not trashed", async () => {
    await expect((await refused()).result).rejects.toThrow(NOT_TRASHED);
  });

  it("keeps the decision", async () => {
    const { env, next, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(`P/decisions/${next.fileName}`)).toBeDefined();
  });

  it("keeps what it superseded as superseded", async () => {
    const { store, old, result } = await refused();
    await result.catch(() => undefined);
    expect((await store.readAdr(old.fileName)).status).toBe("superseded");
  });

  it("leaves the project's updated time alone", async () => {
    const { meta, updated, result } = await refused();
    await result.catch(() => undefined);
    expect(meta().updated).toBe(updated);
  });

  it("does not retire its number: once the trash works, the next decision does not skip one", async () => {
    const { store, state, next, result } = await refused();
    await result.catch(() => undefined);
    state.trashWorks = true;
    await store.deleteAdr(next.fileName);
    expect((await store.saveAdr({ ...blankAdr("2026-02-03"), title: "Third" })).id).toBe("0003");
  });
});

describe("Deleting a diagram or sketch the trash refuses", () => {
  const refused = async () => {
    const loaded = await setup();
    const diagram = await loaded.store.createDiagram("Context", "mermaid", "graph TD\n");
    const sketch = await loaded.store.createSketch("Board");
    loaded.state.trashWorks = false;
    return { ...loaded, diagram, sketch };
  };

  it("fails to delete the diagram", async () => {
    const { store, diagram } = await refused();
    await expect(store.deleteDiagram(diagram.fileName)).rejects.toThrow(NOT_TRASHED);
  });

  it("fails to delete the sketch", async () => {
    const { store, sketch } = await refused();
    await expect(store.deleteSketch(sketch.fileName)).rejects.toThrow(NOT_TRASHED);
  });

  it("keeps the diagram", async () => {
    const { store, diagram } = await refused();
    await store.deleteDiagram(diagram.fileName).catch(() => undefined);
    expect(store.listDiagrams().map((d) => d.fileName)).toEqual([diagram.fileName]);
  });

  it("keeps the sketch", async () => {
    const { store, sketch } = await refused();
    await store.deleteSketch(sketch.fileName).catch(() => undefined);
    expect(store.listSketches().map((s) => s.fileName)).toEqual([sketch.fileName]);
  });
});

describe("Deleting a note the trash refuses", () => {
  const refused = async () => {
    const loaded = await setup();
    const note = await loaded.store.createNote("Kickoff", "blank");
    await loaded.store.setInReport(note.path, true);
    loaded.state.trashWorks = false;
    return { ...loaded, note, result: loaded.store.deleteNote(note.path) };
  };

  it("fails, saying it was not trashed", async () => {
    await expect((await refused()).result).rejects.toThrow(NOT_TRASHED);
  });

  it("keeps the note", async () => {
    const { env, note, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(note.path)).toBeDefined();
  });

  it("keeps its place in the report", async () => {
    const { env, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(`P/${NOTES_INDEX}`)).toContain("Kickoff");
  });
});

describe("Deleting a folder the trash refuses", () => {
  const refused = async () => {
    const loaded = await setup();
    await loaded.store.createFolder("notes", "", "Meetings");
    const note = await loaded.store.createNote("Sync", "blank", "Meetings");
    await loaded.store.setInReport(note.path, true);
    loaded.state.trashWorks = false;
    return { ...loaded, note, result: loaded.store.deleteFolder("notes", "Meetings") };
  };

  it("fails, saying it was not trashed", async () => {
    await expect((await refused()).result).rejects.toThrow(NOT_TRASHED);
  });

  it("keeps the notes in it", async () => {
    const { env, note, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(note.path)).toBeDefined();
  });

  it("keeps their report entries", async () => {
    const { env, result } = await refused();
    await result.catch(() => undefined);
    expect(env.vault.text(`P/${NOTES_INDEX}`)).toContain("Sync");
  });
});

describe("Deleting a stencil group the trash refuses", () => {
  const refused = async () => {
    const files = new InMemoryFileSystem();
    const stencils = new StencilStore(files, () => "Stencils");
    await stencils.addItems("Cloud", [{ name: "A", kind: "picture", svg: "<svg/>", width: 10, height: 10 }]);
    files.trashWorks = false;
    return { stencils, result: stencils.deleteGroup("Cloud") };
  };

  it("fails, saying it was not trashed", async () => {
    await expect((await refused()).result).rejects.toThrow(NOT_TRASHED);
  });

  it("keeps the group", async () => {
    const { stencils, result } = await refused();
    await result.catch(() => undefined);
    expect((await stencils.groups()).map((group) => group.name)).toEqual(["Cloud"]);
  });
});

describe("Deleting when an older Obsidian resolves to nothing", () => {
  it("deletes as before", async () => {
    const { env, store } = await setup();
    const diagram = await store.createDiagram("Context", "mermaid", "graph TD\n");
    env.app.fileManager.trashFile = (async (file: Parameters<typeof env.vault.delete>[0]) => void (await env.vault.delete(file))) as never;
    await store.deleteDiagram(diagram.fileName);
    expect(store.listDiagrams()).toEqual([]);
  });
});
