import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store };
}

describe("Creating a diagram", () => {
  const created = async () => {
    const { env, store } = await setup();
    const first = await store.createDiagram("Checkout flow", "mermaid", "graph TD\nA-->B");
    const second = await store.createDiagram("Checkout flow", "mermaid", "graph LR");
    return { env, store, first, second };
  };

  it("names the file after the title", async () => {
    expect((await created()).first).toMatchObject({ fileName: "checkout-flow.mmd", title: "Checkout Flow", type: "mermaid" });
  });

  it("ends the source with a newline", async () => {
    expect((await created()).first.source).toBe("graph TD\nA-->B\n");
  });

  it("writes the file", async () => {
    expect((await created()).env.vault.text("P/diagrams/checkout-flow.mmd")).toBe("graph TD\nA-->B\n");
  });

  it("suffixes the file name of a second diagram with the same title", async () => {
    expect((await created()).second.fileName).toBe("checkout-flow-2.mmd");
  });

  it("requires a name", async () => {
    const { store } = await setup();
    await expect(store.createDiagram("  ", "mermaid", "x")).rejects.toThrow("Diagram name is required");
  });

  it("requires a supported type", async () => {
    const { store } = await setup();
    await expect(store.createDiagram("X", "svg", "x")).rejects.toThrow("Choose a supported diagram type");
  });
});

describe("Listing diagrams", () => {
  it("lists known diagram files newest first, ignoring others", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/old.puml", "@startuml\n@enduml\n");
    await env.vault.seed("P/diagrams/new.mmd", "graph TD\n");
    await env.vault.seed("P/diagrams/notes.txt", "x");
    await env.vault.seed("P/diagrams/exports/new.svg", "<svg/>");
    expect(store.listDiagrams().map((d) => [d.fileName, d.type])).toEqual([["new.mmd", "mermaid"], ["old.puml", "plantuml"]]);
  });
});

describe("Reading, saving and deleting a diagram", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.env.vault.seed("P/diagrams/a.d2", "a -> b\n");
    return loaded;
  };

  it("reads its source", async () => {
    const { store } = await seeded();
    expect((await store.readDiagram("a.d2")).source).toBe("a -> b\n");
  });

  it("returns the saved source, ending with a newline", async () => {
    const { store } = await seeded();
    expect((await store.saveDiagramSource("a.d2", "a -> c")).source).toBe("a -> c\n");
  });

  it("writes the saved source", async () => {
    const { env, store } = await seeded();
    await store.saveDiagramSource("a.d2", "a -> c");
    expect(env.vault.text("P/diagrams/a.d2")).toBe("a -> c\n");
  });

  it("removes the file when deleted", async () => {
    const { env, store } = await seeded();
    await store.deleteDiagram("a.d2");
    expect(env.vault.text("P/diagrams/a.d2")).toBeUndefined();
  });

  describe("when the diagram no longer exists", () => {
    const gone = async () => {
      const loaded = await seeded();
      await loaded.store.deleteDiagram("a.d2");
      return loaded.store;
    };

    it("cannot be read", async () => {
      await expect((await gone()).readDiagram("a.d2")).rejects.toThrow("That diagram no longer exists");
    });

    it("cannot be saved", async () => {
      await expect((await gone()).saveDiagramSource("a.d2", "x")).rejects.toThrow("That diagram no longer exists");
    });
  });
});

describe("Validating a diagram file name", () => {
  const BAD = ["../x.puml", ".a/b.puml", "exports/b.puml", "/b.puml", ".x.puml", "a.txt"];

  it.each(BAD)("refuses to read %s", async (bad) => {
    const { store } = await setup();
    await expect(store.readDiagram(bad)).rejects.toThrow("Diagram file name is not valid");
  });

  it.each(BAD)("refuses to save %s", async (bad) => {
    const { store } = await setup();
    await expect(store.saveDiagramSource(bad, "x")).rejects.toThrow("Diagram file name is not valid");
  });

  it.each(BAD)("refuses to delete %s", async (bad) => {
    const { store } = await setup();
    await expect(store.deleteDiagram(bad)).rejects.toThrow("Diagram file name is not valid");
  });
});

describe("Writing an export", () => {
  it("writes text to an allowed path", async () => {
    const { env, store } = await setup();
    await store.writeExport("diagrams/exports/a.svg", "<svg/>");
    expect(env.vault.text("P/diagrams/exports/a.svg")).toBe("<svg/>");
  });

  it("writes binary data", async () => {
    const { env, store } = await setup();
    await store.writeExport("Architecture report.pdf", new Uint8Array([1, 2, 3]).buffer);
    expect(new Uint8Array(env.vault.binary("P/Architecture report.pdf")!)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("overwrites an earlier export", async () => {
    const { env, store } = await setup();
    await store.writeExport("Architecture report.pdf", new Uint8Array([1, 2, 3]).buffer);
    await store.writeExport("Architecture report.pdf", new Uint8Array([9]).buffer);
    expect(new Uint8Array(env.vault.binary("P/Architecture report.pdf")!)).toEqual(new Uint8Array([9]));
  });

  it("knows an export exists", async () => {
    const { store } = await setup();
    await store.writeExport("Architecture report.pdf", new Uint8Array([1]).buffer);
    expect(store.exportExists("Architecture report.pdf")).toBe(true);
  });

  it.each(["architect.json", "diagrams/a.puml", "diagrams/exports/../../x.svg", "report-assets/.x.svg", "../x.md", "decisions/x.md"])("refuses the path %s", async (bad) => {
    const { store } = await setup();
    await expect(store.writeExport(bad, "x")).rejects.toThrow(/Export path is not allowed|outside the project folder/);
  });
});

describe("Names that differ only in case (macOS and Windows file systems treat them as one)", () => {
  describe("when creating next to an existing one of another case", () => {
    it("numbers a new diagram", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Flow.mmd", "graph TD\nA-->B\n");
      expect((await store.createDiagram("flow", "mermaid", "graph LR")).fileName).toBe("flow-2.mmd");
    });

    it("numbers a new sketch", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/Board.tldr", "{}");
      expect((await store.createSketch("board")).fileName).toBe("board-2.tldr");
    });
  });

  describe("when creating a project over a folder of another case", () => {
    it("refuses", async () => {
      const env = makeApp();
      await env.vault.createFolder("Work");
      await env.vault.createFolder("Work/Payments");
      await expect(ProjectStore.create(env.ports, "Work", "payments", "")).rejects.toThrow("already exists");
    });
  });

  describe("when renaming onto a file of another case", () => {
    const seeded = async () => {
      const { env, store } = await setup();
      const first = await store.createDiagram("Alpha", "mermaid", "graph TD\nA-->B");
      await env.vault.seed("P/diagrams/Beta.mmd", "graph TD\nA-->B\n");
      return { store, first };
    };

    it("refuses", async () => {
      const { store, first } = await seeded();
      await expect(store.renameDiagram(first.fileName, "beta")).rejects.toThrow("already exists");
    });

    it("allows renaming onto itself", async () => {
      const { store, first } = await seeded();
      expect(await store.renameDiagram(first.fileName, "Alpha")).toBe(first.fileName);
    });
  });
});
