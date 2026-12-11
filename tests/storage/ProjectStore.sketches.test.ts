import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  return { env, store: await ProjectStore.open(env.ports, "P") };
}

describe("Creating a sketch", () => {
  const created = async () => {
    const { env, store } = await setup();
    const first = await store.createSketch("Context sketch");
    const second = await store.createSketch("Context sketch");
    return { env, store, first, second };
  };

  it("creates a blank sketch file named after the title", async () => {
    expect((await created()).first).toMatchObject({ fileName: "context-sketch.tldr", title: "Context Sketch", text: "{}\n", snapshot: null });
  });

  it("reports no problem with it", async () => {
    expect((await created()).first.problem).toBeUndefined();
  });

  it("writes the file to the sketches folder", async () => {
    expect((await created()).env.vault.text("P/sketches/context-sketch.tldr")).toBe("{}\n");
  });

  it("suffixes the file name of a second sketch with the same title", async () => {
    expect((await created()).second.fileName).toBe("context-sketch-2.tldr");
  });

  it("requires a name", async () => {
    const { store } = await setup();
    await expect(store.createSketch(" ")).rejects.toThrow("Sketch name is required");
  });
});

describe("Listing sketches", () => {
  it("lists .tldr files newest first, skipping other files and exports", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/old.tldr", "{}\n");
    await env.vault.seed("P/sketches/new.tldr", "{}\n");
    await env.vault.seed("P/sketches/notes.md", "x");
    await env.vault.seed("P/sketches/exports/new.tldr.svg", "<svg/>");
    expect(store.listSketches().map((s) => s.fileName)).toEqual(["new.tldr", "old.tldr"]);
  });
});

describe("Reading a sketch", () => {
  describe("when the file is not valid JSON", () => {
    it("returns its text, with no snapshot and a problem", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/a.tldr", "{broken");
      expect(await store.readSketch("a.tldr")).toMatchObject({ text: "{broken", snapshot: null, problem: "not valid JSON" });
    });
  });

  describe("when the sketch no longer exists", () => {
    it("says so", async () => {
      const { store } = await setup();
      await expect(store.readSketch("a.tldr")).rejects.toThrow("That sketch no longer exists");
    });
  });
});

describe("Saving a sketch", () => {
  const SAVED = '{\n  "document": {}\n}\n';

  it("reports no problem", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/a.tldr", "{broken");
    expect((await store.saveSketch("a.tldr", SAVED)).problem).toBeUndefined();
  });

  it("writes the text", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/a.tldr", "{broken");
    await store.saveSketch("a.tldr", SAVED);
    expect(env.vault.text("P/sketches/a.tldr")).toBe(SAVED);
  });

  describe("when the sketch no longer exists", () => {
    it("says so", async () => {
      const { store } = await setup();
      await expect(store.saveSketch("a.tldr", "{}\n")).rejects.toThrow("That sketch no longer exists");
    });
  });
});

describe("Deleting a sketch", () => {
  it("removes it", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/a.tldr", "{}\n");
    await store.deleteSketch("a.tldr");
    await expect(store.readSketch("a.tldr")).rejects.toThrow("That sketch no longer exists");
  });
});

describe("Validating a sketch file name", () => {
  const BAD = ["../x.tldr", ".a/b.tldr", "exports/b.tldr", "/b.tldr", ".x.tldr", "a.json"];

  it.each(BAD)("refuses to read %s", async (bad) => {
    const { store } = await setup();
    await expect(store.readSketch(bad)).rejects.toThrow("Sketch file name is not valid");
  });

  it.each(BAD)("refuses to save %s", async (bad) => {
    const { store } = await setup();
    await expect(store.saveSketch(bad, "{}")).rejects.toThrow("Sketch file name is not valid");
  });

  it.each(BAD)("refuses to delete %s", async (bad) => {
    const { store } = await setup();
    await expect(store.deleteSketch(bad)).rejects.toThrow("Sketch file name is not valid");
  });
});

describe("Writing a sketch export", () => {
  describe("when the path is in sketches/exports", () => {
    it("writes it", async () => {
      const { env, store } = await setup();
      await store.writeExport("sketches/exports/a.tldr.svg", "<svg/>");
      expect(env.vault.text("P/sketches/exports/a.tldr.svg")).toBe("<svg/>");
    });
  });

  describe("when the path is elsewhere in sketches", () => {
    it("is refused", async () => {
      const { store } = await setup();
      await expect(store.writeExport("sketches/a.svg", "x")).rejects.toThrow("Export path is not allowed");
    });
  });

  describe("when the file name is hidden", () => {
    it("is refused", async () => {
      const { store } = await setup();
      await expect(store.writeExport("sketches/exports/.x.svg", "x")).rejects.toThrow("Export path is not allowed");
    });
  });
});

describe("Excalidraw plugin drawings left in sketches/", () => {
  const drawings = ["map.excalidraw.md", "legacy.excalidraw"];
  const seeded = async () => {
    const opened = await setup();
    await opened.env.vault.seed("P/sketches/board.tldr", "{}\n");
    await opened.env.vault.seed("P/sketches/map.excalidraw.md", "drawing");
    await opened.env.vault.seed("P/sketches/legacy.excalidraw", "{}");
    return opened;
  };

  it("are not listed", async () => {
    const { store } = await seeded();
    expect(store.listSketches().map((s) => s.fileName)).toEqual(["board.tldr"]);
  });

  it.each(drawings)("%s cannot be deleted", async (name) => {
    const { store } = await seeded();
    await expect(store.deleteSketch(name)).rejects.toThrow("Sketch file name is not valid");
  });

  it.each(drawings)("%s cannot be moved", async (name) => {
    const { store } = await seeded();
    await expect(store.moveSketch(name, "")).rejects.toThrow("Sketch file name is not valid");
  });

  it("are left untouched", async () => {
    const { env, store } = await seeded();
    await store.deleteSketch("map.excalidraw.md").catch(() => undefined);
    expect(env.vault.text("P/sketches/map.excalidraw.md")).toBe("drawing");
  });
});
