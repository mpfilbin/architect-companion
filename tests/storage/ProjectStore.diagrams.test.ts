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

describe("ProjectStore diagrams", () => {
  it("creates with collision suffixing and a trailing newline", async () => {
    const { env, store } = await setup();
    const first = await store.createDiagram("Checkout flow", "mermaid", "graph TD\nA-->B");
    const second = await store.createDiagram("Checkout flow", "mermaid", "graph LR");
    expect(first).toMatchObject({ fileName: "checkout-flow.mmd", title: "Checkout Flow", type: "mermaid", source: "graph TD\nA-->B\n" });
    expect(second.fileName).toBe("checkout-flow-2.mmd");
    expect(env.vault.text("P/diagrams/checkout-flow.mmd")).toBe("graph TD\nA-->B\n");
    await expect(store.createDiagram("  ", "mermaid", "x")).rejects.toThrow("Diagram name is required");
    await expect(store.createDiagram("X", "svg", "x")).rejects.toThrow("Choose a supported diagram type");
  });

  it("lists known diagram files newest first, ignoring others", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/old.puml", "@startuml\n@enduml\n");
    await env.vault.seed("P/diagrams/new.mmd", "graph TD\n");
    await env.vault.seed("P/diagrams/notes.txt", "x");
    await env.vault.seed("P/diagrams/exports/new.svg", "<svg/>");
    expect(store.listDiagrams().map((d) => [d.fileName, d.type])).toEqual([["new.mmd", "mermaid"], ["old.puml", "plantuml"]]);
  });

  it("reads, saves and deletes", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/a.d2", "a -> b\n");
    expect((await store.readDiagram("a.d2")).source).toBe("a -> b\n");
    const saved = await store.saveDiagramSource("a.d2", "a -> c");
    expect(saved.source).toBe("a -> c\n");
    expect(env.vault.text("P/diagrams/a.d2")).toBe("a -> c\n");
    await store.deleteDiagram("a.d2");
    expect(env.vault.text("P/diagrams/a.d2")).toBeUndefined();
    await expect(store.readDiagram("a.d2")).rejects.toThrow("That diagram no longer exists");
    await expect(store.saveDiagramSource("a.d2", "x")).rejects.toThrow("That diagram no longer exists");
  });

  it("validates diagram file names", async () => {
    const { store } = await setup();
    for (const bad of ["../x.puml", ".a/b.puml", "exports/b.puml", "/b.puml", ".x.puml", "a.txt"]) {
      await expect(store.readDiagram(bad), bad).rejects.toThrow("Diagram file name is not valid");
      await expect(store.saveDiagramSource(bad, "x"), bad).rejects.toThrow("Diagram file name is not valid");
      await expect(store.deleteDiagram(bad), bad).rejects.toThrow("Diagram file name is not valid");
    }
  });

  it("writes exports as text or binary, only to allowed paths", async () => {
    const { env, store } = await setup();
    await store.writeExport("diagrams/exports/a.svg", "<svg/>");
    expect(env.vault.text("P/diagrams/exports/a.svg")).toBe("<svg/>");
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await store.writeExport("Architecture report.pdf", bytes);
    expect(new Uint8Array(env.vault.binary("P/Architecture report.pdf")!)).toEqual(new Uint8Array([1, 2, 3]));
    await store.writeExport("Architecture report.pdf", new Uint8Array([9]).buffer);
    expect(new Uint8Array(env.vault.binary("P/Architecture report.pdf")!)).toEqual(new Uint8Array([9]));
    expect(store.exportExists("Architecture report.pdf")).toBe(true);
    for (const bad of ["architect.json", "diagrams/a.puml", "diagrams/exports/../../x.svg", "report-assets/.x.svg", "../x.md", "decisions/x.md"]) {
      await expect(store.writeExport(bad, "x"), bad).rejects.toThrow(/Export path is not allowed|outside the project folder/);
    }
  });
});

describe("names that differ only in case (macOS and Windows file systems treat them as one)", () => {
  it("numbers a new diagram, sketch and note next to an existing one of another case", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/Flow.mmd", "graph TD\nA-->B\n");
    expect((await store.createDiagram("flow", "mermaid", "graph LR")).fileName).toBe("flow-2.mmd");
    await env.vault.seed("P/sketches/Board.tldr", "{}");
    expect((await store.createSketch("board")).fileName).toBe("board-2.tldr");
  });

  it("refuses to create a project over a folder of another case", async () => {
    const env = makeApp();
    await env.vault.createFolder("Work");
    await env.vault.createFolder("Work/Payments");
    await expect(ProjectStore.create(env.app, "Work", "payments", "")).rejects.toThrow("already exists");
  });

  it("refuses a rename or move onto a file of another case, but not onto itself", async () => {
    const { env, store } = await setup();
    const first = await store.createDiagram("Alpha", "mermaid", "graph TD\nA-->B");
    await env.vault.seed("P/diagrams/Beta.mmd", "graph TD\nA-->B\n");
    await expect(store.renameDiagram(first.fileName, "beta")).rejects.toThrow("already exists");
    expect(await store.renameDiagram(first.fileName, "Alpha")).toBe(first.fileName);
  });
});
