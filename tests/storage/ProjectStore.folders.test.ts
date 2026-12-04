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
    expect(await store.createSketch("Board", "A")).toMatchObject({ fileName: "A/board.tldr", title: "Board", engine: "tldraw" });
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
    await env.vault.seed("P/sketches/map.excalidraw.md", "drawing");
    await store.createFolder("diagrams", "", "A");
    await store.createFolder("sketches", "", "A");
    expect(await store.moveDiagram("flow.mmd", "A")).toBe("A/flow.mmd");
    expect(env.vault.text("P/diagrams/A/flow.mmd")).toBe("top\n");
    expect(env.vault.text("P/diagrams/flow.mmd")).toBeUndefined();
    expect(await store.moveDiagram("A/flow.mmd", "A")).toBe("A/flow.mmd");
    await env.vault.seed("P/diagrams/flow.mmd", "other\n");
    await expect(store.moveDiagram("A/flow.mmd", "")).rejects.toThrow("That folder already has a file named flow.mmd");
    expect(env.vault.text("P/diagrams/flow.mmd")).toBe("other\n");
    expect(await store.moveSketch("map.excalidraw.md", "A")).toBe("A/map.excalidraw.md");
    expect(await store.moveSketch("A/map.excalidraw.md", "")).toBe("map.excalidraw.md");
    await expect(store.moveSketch("map.excalidraw.md", "Gone")).rejects.toThrow("That folder no longer exists");
    await expect(store.moveSketch("map.excalidraw.md", "exports")).rejects.toThrow("That folder no longer exists");
    await expect(store.moveDiagram("gone.mmd", "A")).rejects.toThrow("That diagram no longer exists");
    await expect(store.moveDiagram("../architect.json", "A")).rejects.toThrow("Diagram file name is not valid");
  });
});
