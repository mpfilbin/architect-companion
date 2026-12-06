import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.app, "P");
  return { env, store };
}

describe("ProjectStore folders", () => {
  it("creates folders at any depth, even before the module folder exists", async () => {
    const { env, store } = await setup();
    expect(await store.createFolder("diagrams", "", " Payments ")).toBe("Payments");
    expect(await store.createFolder("diagrams", "Payments", "Refunds")).toBe("Payments/Refunds");
    expect(env.vault.getFolderByPath("P/diagrams/Payments/Refunds")).not.toBeNull();
    expect(store.listFolders("diagrams")).toEqual(["Payments", "Payments/Refunds"]);
    expect(store.listFolders("sketches")).toEqual([]);
  });

  it("refuses a taken name (ignoring case), a bad name and a missing parent", async () => {
    const { store } = await setup();
    await store.createFolder("sketches", "", "Payments");
    await expect(store.createFolder("sketches", "", "payments")).rejects.toThrow('"payments" already exists there');
    await expect(store.createFolder("sketches", "", "a/b")).rejects.toThrow("can't contain");
    await expect(store.createFolder("sketches", "Gone", "x")).rejects.toThrow("That folder no longer exists");
    await expect(store.createFolder("sketches", "..", "x")).rejects.toThrow("That folder no longer exists");
  });

  it("does not list exports or dot folders", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/exports/a.mmd", "x");
    await env.vault.seed("P/diagrams/.trash/b.mmd", "x");
    await env.vault.seed("P/diagrams/kept/c.mmd", "x");
    expect(store.listFolders("diagrams")).toEqual(["kept"]);
    expect(store.listDiagrams().map((d) => d.fileName)).toEqual(["kept/c.mmd"]);
    expect((await store.loadAll()).diagramCount).toBe(1);
  });

  it("creates diagrams and sketches in a folder, suffixing names per folder", async () => {
    const { env, store } = await setup();
    await store.createFolder("diagrams", "", "A");
    await store.createFolder("sketches", "", "A");
    expect((await store.createDiagram("Flow", "mermaid", "graph TD")).fileName).toBe("flow.mmd");
    expect((await store.createDiagram("Flow", "mermaid", "graph TD", "A")).fileName).toBe("A/flow.mmd");
    expect(await store.createDiagram("Flow", "mermaid", "graph TD", "A")).toMatchObject({ fileName: "A/flow-2.mmd", title: "Flow 2" });
    expect(await store.createSketch("Board", "A")).toMatchObject({ fileName: "A/board.tldr", title: "Board" });
    expect(env.vault.text("P/sketches/A/board.tldr")).toBe("{}\n");
    await expect(store.createDiagram("Flow", "mermaid", "x", "Gone")).rejects.toThrow("That folder no longer exists");
    await expect(store.createSketch("Board", "Gone")).rejects.toThrow("That folder no longer exists");
    expect((await store.loadAll()).sketchCount).toBe(1);
  });

  it("reads, saves, exports and deletes items inside folders", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/A/B/flow.mmd", "graph TD\n");
    expect((await store.readDiagram("A/B/flow.mmd")).source).toBe("graph TD\n");
    await store.saveDiagramSource("A/B/flow.mmd", "graph LR");
    expect(env.vault.text("P/diagrams/A/B/flow.mmd")).toBe("graph LR\n");
    await store.writeExport("diagrams/exports/A/B/flow.mmd.svg", "<svg/>");
    expect(env.vault.text("P/diagrams/exports/A/B/flow.mmd.svg")).toBe("<svg/>");
    await store.writeExport("report-assets/A/flow.mmd.svg", "<svg/>");
    for (const bad of ["diagrams/exports/A/.x.svg", "diagrams/exports/.A/x.svg", "diagrams/exports/A//x.svg", "diagrams/exports/A/", "sketches/exports/../x.svg"]) {
      await expect(store.writeExport(bad, "x"), bad).rejects.toThrow(/Export path is not allowed|outside the project folder/);
    }
    await store.deleteDiagram("A/B/flow.mmd");
    expect(env.vault.text("P/diagrams/A/B/flow.mmd")).toBeUndefined();
  });

  it("moves items into folders and back, without renaming or overwriting", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/flow.mmd", "top\n");
    await env.vault.seed("P/sketches/map.tldr", "drawing");
    await store.createFolder("diagrams", "", "A");
    await store.createFolder("sketches", "", "A");
    expect(await store.moveDiagram("flow.mmd", "A")).toBe("A/flow.mmd");
    expect(env.vault.text("P/diagrams/A/flow.mmd")).toBe("top\n");
    expect(env.vault.text("P/diagrams/flow.mmd")).toBeUndefined();
    expect(await store.moveDiagram("A/flow.mmd", "A")).toBe("A/flow.mmd");
    await env.vault.seed("P/diagrams/flow.mmd", "other\n");
    await expect(store.moveDiagram("A/flow.mmd", "")).rejects.toThrow("That folder already has a file named flow.mmd");
    expect(env.vault.text("P/diagrams/flow.mmd")).toBe("other\n");
    expect(await store.moveSketch("map.tldr", "A")).toBe("A/map.tldr");
    expect(await store.moveSketch("A/map.tldr", "")).toBe("map.tldr");
    await expect(store.moveSketch("map.tldr", "Gone")).rejects.toThrow("That folder no longer exists");
    await expect(store.moveSketch("map.tldr", "exports")).rejects.toThrow("That folder no longer exists");
    await expect(store.moveDiagram("gone.mmd", "A")).rejects.toThrow("That diagram no longer exists");
    await expect(store.moveDiagram("../architect.json", "A")).rejects.toThrow("Diagram file name is not valid");
  });

  describe("renameFolder", () => {
    it("renames a folder with everything in it, at any depth, and returns the new path", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "graph TD\n");
      await env.vault.seed("P/diagrams/Payments/Refunds/b.mmd", "graph LR\n");
      await env.vault.seed("P/diagrams/Other/c.mmd", "x");
      expect(await store.renameFolder("diagrams", "Payments", " Billing ")).toBe("Billing");
      expect(store.listFolders("diagrams")).toEqual(["Billing", "Billing/Refunds", "Other"]);
      expect(store.listDiagrams().map((d) => d.fileName).sort()).toEqual(["Billing/Refunds/b.mmd", "Billing/a.mmd", "Other/c.mmd"]);
      expect(env.vault.text("P/diagrams/Billing/Refunds/b.mmd")).toBe("graph LR\n");
      expect(env.vault.text("P/diagrams/Payments/a.mmd")).toBeUndefined();
      expect(await store.renameFolder("diagrams", "Billing/Refunds", "Returns")).toBe("Billing/Returns");
      expect(env.vault.text("P/diagrams/Billing/Returns/b.mmd")).toBe("graph LR\n");
    });

    it("works for sketches, and does not touch the other module", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/Ideas/a.tldr", "{}\n");
      await env.vault.seed("P/diagrams/Ideas/b.mmd", "x");
      expect(await store.renameFolder("sketches", "Ideas", "Plans")).toBe("Plans");
      expect(store.listSketches().map((s) => s.fileName)).toEqual(["Plans/a.tldr"]);
      expect(store.listFolders("diagrams")).toEqual(["Ideas"]);
    });

    it("changes nothing when the name is the same, and allows a change of case", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      expect(await store.renameFolder("diagrams", "Payments", "Payments")).toBe("Payments");
      expect(await store.renameFolder("diagrams", "Payments", " Payments ")).toBe("Payments");
      expect(await store.renameFolder("diagrams", "Payments", "payments")).toBe("payments");
      expect(env.vault.text("P/diagrams/payments/a.mmd")).toBe("x");
    });

    it("refuses a name another folder or file already has (ignoring case), a bad name, and a folder that is gone", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      await env.vault.seed("P/diagrams/Billing/b.mmd", "x");
      await env.vault.seed("P/diagrams/notes.mmd", "x");
      await expect(store.renameFolder("diagrams", "Payments", "billing")).rejects.toThrow('"billing" already exists there');
      await expect(store.renameFolder("diagrams", "Payments", "notes.mmd")).rejects.toThrow("already exists there");
      await expect(store.renameFolder("diagrams", "Payments", "a/b")).rejects.toThrow("can't contain");
      await expect(store.renameFolder("diagrams", "Payments", "  ")).rejects.toThrow("Folder name is required");
      await expect(store.renameFolder("diagrams", "Payments", ".x")).rejects.toThrow("start or end with a dot");
      await expect(store.renameFolder("diagrams", "Gone", "x")).rejects.toThrow("That folder no longer exists");
      expect(env.vault.text("P/diagrams/Payments/a.mmd")).toBe("x");
    });

    it("cannot rename the top level or reach outside the module", async () => {
      const { store } = await setup();
      await expect(store.renameFolder("diagrams", "", "x")).rejects.toThrow("That folder no longer exists");
      await expect(store.renameFolder("diagrams", "..", "x")).rejects.toThrow("That folder no longer exists");
      await expect(store.renameFolder("diagrams", "../sketches", "x")).rejects.toThrow("That folder no longer exists");
    });

    it("reserves exports at the top level only", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/Inner/a.mmd", "x");
      await expect(store.renameFolder("diagrams", "Payments", "exports")).rejects.toThrow("reserved");
      expect(await store.renameFolder("diagrams", "Payments/Inner", "exports")).toBe("Payments/exports");
    });
  });
});

describe("ProjectStore renaming and deleting", () => {
  describe("renameDiagram and renameSketch", () => {
    it("renames a diagram from its new title, keeping its folder and type, and returns the new path", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/old.puml", "@startuml\n@enduml\n");
      expect(await store.renameDiagram("Payments/old.puml", " Refund Flow ")).toBe("Payments/refund-flow.puml");
      expect(env.vault.text("P/diagrams/Payments/refund-flow.puml")).toBe("@startuml\n@enduml\n");
      expect(env.vault.text("P/diagrams/Payments/old.puml")).toBeUndefined();
      expect(store.listDiagrams().map((d) => [d.fileName, d.title, d.type])).toEqual([["Payments/refund-flow.puml", "Refund Flow", "plantuml"]]);
    });

    it("renames a sketch the same way", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/old.tldr", "{}\n");
      expect(await store.renameSketch("old.tldr", "Context Map")).toBe("context-map.tldr");
      expect(env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n");
      expect(store.listSketches().map((s) => s.fileName)).toEqual(["context-map.tldr"]);
    });

    it("changes nothing when the new title gives the same file name", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/old-flow.mmd", "graph TD\n");
      expect(await store.renameDiagram("old-flow.mmd", "Old  Flow")).toBe("old-flow.mmd");
      expect(env.vault.text("P/diagrams/old-flow.mmd")).toBe("graph TD\n");
    });

    it("refuses a name that is taken, a blank one, and a file that is gone", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/a.mmd", "a");
      await env.vault.seed("P/diagrams/b.mmd", "b");
      await env.vault.seed("P/sketches/a.tldr", "{}\n");
      await env.vault.seed("P/sketches/b.tldr", "{}\n");
      await expect(store.renameDiagram("a.mmd", "B")).rejects.toThrow("A diagram named b.mmd already exists in that folder");
      await expect(store.renameSketch("a.tldr", "b")).rejects.toThrow("A sketch named b.tldr already exists in that folder");
      await expect(store.renameDiagram("a.mmd", "  ")).rejects.toThrow("Diagram name is required");
      await expect(store.renameSketch("a.tldr", "")).rejects.toThrow("Sketch name is required");
      await expect(store.renameDiagram("gone.mmd", "x")).rejects.toThrow();
      await expect(store.renameSketch("../x.tldr", "x")).rejects.toThrow();
      expect(env.vault.text("P/diagrams/a.mmd")).toBe("a");
    });

    it("lets the same title be used in another folder", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/a.mmd", "a");
      await env.vault.seed("P/diagrams/Other/b.mmd", "b");
      expect(await store.renameDiagram("Other/b.mmd", "A")).toBe("Other/a.mmd");
    });
  });

  describe("deleteFolder", () => {
    it("deletes the folder with every diagram and folder inside it, and nothing else", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      await env.vault.seed("P/diagrams/Payments/Refunds/b.mmd", "x");
      await env.vault.seed("P/diagrams/Payments/Refunds/Deep/c.puml", "x");
      await env.vault.seed("P/diagrams/Payments2/d.mmd", "x");
      await env.vault.seed("P/diagrams/top.mmd", "x");
      await env.vault.seed("P/sketches/Payments/s.tldr", "{}\n");
      await store.deleteFolder("diagrams", "Payments");
      expect(store.listFolders("diagrams")).toEqual(["Payments2"]);
      expect(store.listDiagrams().map((d) => d.fileName).sort()).toEqual(["Payments2/d.mmd", "top.mmd"]);
      expect(env.vault.getFolderByPath("P/diagrams/Payments")).toBeNull();
      expect(env.vault.text("P/diagrams/Payments/Refunds/Deep/c.puml")).toBeUndefined();
      expect(store.listSketches().map((s) => s.fileName)).toEqual(["Payments/s.tldr"]);
    });

    it("deletes a nested folder and leaves its parent", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/Ideas/Old/a.tldr", "{}\n");
      await env.vault.seed("P/sketches/Ideas/b.tldr", "{}\n");
      await store.deleteFolder("sketches", "Ideas/Old");
      expect(store.listFolders("sketches")).toEqual(["Ideas"]);
      expect(store.listSketches().map((s) => s.fileName)).toEqual(["Ideas/b.tldr"]);
    });

    it("deletes an empty folder", async () => {
      const { store } = await setup();
      await store.createFolder("diagrams", "", "Empty");
      await store.deleteFolder("diagrams", "Empty");
      expect(store.listFolders("diagrams")).toEqual([]);
    });

    it("refuses the top level, a folder that is gone, and a bad path", async () => {
      const { store } = await setup();
      await expect(store.deleteFolder("diagrams", "")).rejects.toThrow("That folder no longer exists");
      await expect(store.deleteFolder("diagrams", "Gone")).rejects.toThrow("That folder no longer exists");
      await expect(store.deleteFolder("diagrams", "../x")).rejects.toThrow("That folder no longer exists");
    });
  });
});

describe("ProjectStore folder contents and the exports name", () => {
  it("counts every file in a folder, at any depth, whatever its kind", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/notes/Research/a.md", "x");
    await env.vault.seed("P/notes/Research/diagram.png", "x");
    await env.vault.seed("P/notes/Research/Deep/sketch.excalidraw.md", "x");
    await env.vault.seed("P/notes/Other/b.md", "x");
    await env.vault.seed("P/notes/Research2/c.md", "x");
    expect(store.folderFileCount("notes", "Research")).toBe(3);
    expect(store.folderFileCount("notes", "Research/Deep")).toBe(1);
    await store.createFolder("notes", "", "Empty");
    expect(store.folderFileCount("notes", "Empty")).toBe(0);
  });

  it("treats exports as an ordinary folder name in notes, and still reserves it for diagrams and sketches", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/notes/exports/meeting.md", "x");
    expect(store.listFolders("notes")).toEqual(["exports"]);
    expect(await store.createFolder("notes", "", "archive")).toBe("archive");
    expect(await store.createFolder("notes", "exports", "inner")).toBe("exports/inner");
    expect(await store.renameFolder("notes", "exports", "Exports2")).toBe("Exports2");
    expect(await store.renameFolder("notes", "archive", "exports")).toBe("exports");
    await expect(store.createFolder("diagrams", "", "exports")).rejects.toThrow("reserved for exported files");
    await expect(store.createFolder("sketches", "", "Exports")).rejects.toThrow("reserved for exported files");
    await env.vault.seed("P/diagrams/exports/a.mmd", "x");
    expect(store.listFolders("diagrams")).toEqual([]);
  });

  it("creates, moves into and deletes a notes folder called exports", async () => {
    const { env, store } = await setup();
    await store.createFolder("notes", "", "exports");
    const note = await store.createNote("Plan", "meeting", "exports");
    expect(note.path).toBe("P/notes/exports/Plan.md");
    await env.vault.seed("P/notes/Loose.md", "x");
    expect(await store.moveNote("P/notes/Loose.md", "exports")).toBe("P/notes/exports/Loose.md");
    await store.deleteFolder("notes", "exports");
    expect(env.vault.getFolderByPath("P/notes/exports")).toBeNull();
  });
});
