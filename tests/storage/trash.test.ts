import { beforeEach, describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { NOTES_INDEX } from "../../src/domain/notes";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { StencilStore } from "../../src/storage/StencilStore";
import { NOT_TRASHED } from "../../src/storage/trash";
import { makeApp, seedProject } from "../support/vault";

/**
 * Since Obsidian 1.15.1, trashFile resolves to false when the file could not be moved to the system trash, and the
 * file stays. A delete then fails, and does nothing it would do after the file is gone.
 */
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;
let trashWorks = true;

beforeEach(async () => {
  env = makeApp();
  trashWorks = true;
  const real = env.app.fileManager.trashFile.bind(env.app.fileManager);
  env.app.fileManager.trashFile = async (file) => (trashWorks ? real(file) : false);
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

const meta = () => JSON.parse(env.vault.text("P/architect.json")!);

describe("a delete that the trash refuses", () => {
  it("keeps a decision, its number, and what it superseded", async () => {
    const old = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old", status: "accepted" });
    const next = await store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: old.id });
    const updated = meta().updated;
    trashWorks = false;
    await expect(store.deleteAdr(next.fileName)).rejects.toThrow(NOT_TRASHED);
    expect(env.vault.text(`P/decisions/${next.fileName}`)).toBeDefined();
    expect((await store.readAdr(old.fileName)).status).toBe("superseded");
    expect(meta().updated).toBe(updated);
    // The number was not retired: once the trash works, the decision goes and the next one does not skip a number.
    trashWorks = true;
    await store.deleteAdr(next.fileName);
    expect((await store.saveAdr({ ...blankAdr("2026-02-03"), title: "Third" })).id).toBe("0003");
  });

  it("keeps a diagram and a sketch", async () => {
    const diagram = await store.createDiagram("Context", "mermaid", "graph TD\n");
    const sketch = await store.createSketch("Board");
    trashWorks = false;
    await expect(store.deleteDiagram(diagram.fileName)).rejects.toThrow(NOT_TRASHED);
    await expect(store.deleteSketch(sketch.fileName)).rejects.toThrow(NOT_TRASHED);
    expect(store.listDiagrams().map((d) => d.fileName)).toEqual([diagram.fileName]);
    expect(store.listSketches().map((s) => s.fileName)).toEqual([sketch.fileName]);
  });

  it("keeps a note and its place in the report", async () => {
    const note = await store.createNote("Kickoff", "blank");
    await store.setInReport(note.path, true);
    trashWorks = false;
    await expect(store.deleteNote(note.path)).rejects.toThrow(NOT_TRASHED);
    expect(env.vault.text(note.path)).toBeDefined();
    expect(env.vault.text(`P/${NOTES_INDEX}`)).toContain("Kickoff");
  });

  it("keeps a folder, and the report entries of the notes in it", async () => {
    await store.createFolder("notes", "", "Meetings");
    const note = await store.createNote("Sync", "blank", "Meetings");
    await store.setInReport(note.path, true);
    trashWorks = false;
    await expect(store.deleteFolder("notes", "Meetings")).rejects.toThrow(NOT_TRASHED);
    expect(env.vault.text(note.path)).toBeDefined();
    expect(env.vault.text(`P/${NOTES_INDEX}`)).toContain("Sync");
  });

  it("keeps a stencil group", async () => {
    const stencils = new StencilStore(env.app, () => "Stencils");
    await stencils.addItems("Cloud", [{ name: "A", kind: "picture", svg: "<svg/>", width: 10, height: 10 }]);
    trashWorks = false;
    await expect(stencils.deleteGroup("Cloud")).rejects.toThrow(NOT_TRASHED);
    expect((await stencils.groups()).map((group) => group.name)).toEqual(["Cloud"]);
  });

  it("deletes as before when the trash works, and when an older Obsidian resolves to nothing", async () => {
    const diagram = await store.createDiagram("Context", "mermaid", "graph TD\n");
    env.app.fileManager.trashFile = (async (file: Parameters<typeof env.vault.delete>[0]) => void (await env.vault.delete(file))) as never;
    await store.deleteDiagram(diagram.fileName);
    expect(store.listDiagrams()).toEqual([]);
  });
});
