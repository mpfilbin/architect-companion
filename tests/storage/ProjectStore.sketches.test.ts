import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  return { env, store: await ProjectStore.open(env.app, "P") };
}

describe("ProjectStore sketches", () => {
  it("creates a blank sketch with collision suffixing", async () => {
    const { env, store } = await setup();
    const first = await store.createSketch("Context sketch");
    const second = await store.createSketch("Context sketch");
    expect(first).toMatchObject({ fileName: "context-sketch.tldr", title: "Context Sketch", text: "{}\n", snapshot: null });
    expect(first.problem).toBeUndefined();
    expect(second.fileName).toBe("context-sketch-2.tldr");
    expect(env.vault.text("P/sketches/context-sketch.tldr")).toBe("{}\n");
    await expect(store.createSketch(" ")).rejects.toThrow("Sketch name is required");
  });

  it("lists .tldr files newest first", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/old.tldr", "{}\n");
    await env.vault.seed("P/sketches/new.tldr", "{}\n");
    await env.vault.seed("P/sketches/notes.md", "x");
    await env.vault.seed("P/sketches/exports/new.tldr.svg", "<svg/>");
    expect(store.listSketches().map((s) => s.fileName)).toEqual(["new.tldr", "old.tldr"]);
  });

  it("reads, reports unreadable files, saves and deletes", async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/sketches/a.tldr", "{broken");
    const broken = await store.readSketch("a.tldr");
    expect(broken).toMatchObject({ text: "{broken", snapshot: null, problem: "not valid JSON" });
    const saved = await store.saveSketch("a.tldr", '{\n  "document": {}\n}\n');
    expect(saved.problem).toBeUndefined();
    expect(env.vault.text("P/sketches/a.tldr")).toBe('{\n  "document": {}\n}\n');
    await store.deleteSketch("a.tldr");
    await expect(store.readSketch("a.tldr")).rejects.toThrow("That sketch no longer exists");
    await expect(store.saveSketch("a.tldr", "{}\n")).rejects.toThrow("That sketch no longer exists");
  });

  it("validates sketch file names", async () => {
    const { store } = await setup();
    for (const bad of ["../x.tldr", ".a/b.tldr", "exports/b.tldr", "/b.tldr", ".x.tldr", "a.json"]) {
      await expect(store.readSketch(bad), bad).rejects.toThrow("Sketch file name is not valid");
      await expect(store.saveSketch(bad, "{}"), bad).rejects.toThrow("Sketch file name is not valid");
      await expect(store.deleteSketch(bad), bad).rejects.toThrow("Sketch file name is not valid");
    }
    expect(store.sketchFile("../x.tldr")).toBeNull();
  });

  it("allows exports into sketches/exports only", async () => {
    const { env, store } = await setup();
    await store.writeExport("sketches/exports/a.tldr.svg", "<svg/>");
    expect(env.vault.text("P/sketches/exports/a.tldr.svg")).toBe("<svg/>");
    await expect(store.writeExport("sketches/a.svg", "x")).rejects.toThrow("Export path is not allowed");
    await expect(store.writeExport("sketches/exports/.x.svg", "x")).rejects.toThrow("Export path is not allowed");
  });
});

describe("ProjectStore Excalidraw sketches", () => {
  async function open() {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/board.tldr", "{}\n");
    await env.vault.seed("P/sketches/context-map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
    await env.vault.seed("P/sketches/legacy.excalidraw", "{}");
    await env.vault.seed("P/sketches/readme.md", "# not a sketch\n");
    return { env, store: await ProjectStore.open(env.app, "P") };
  }

  it("lists both engines, with titles and engines", async () => {
    const { store } = await open();
    const listed = store.listSketches().map((s) => [s.fileName, s.title, s.engine]);
    expect(listed).toEqual(expect.arrayContaining([
      ["board.tldr", "Board", "tldraw"],
      ["context-map.excalidraw.md", "Context Map", "excalidraw"],
      ["legacy.excalidraw", "Legacy", "excalidraw"],
    ]));
    expect(listed).toHaveLength(3);
  });

  it("finds and deletes an Excalidraw sketch, but never reads it as tldraw", async () => {
    const { env, store } = await open();
    expect(store.sketchFile("context-map.excalidraw.md")?.path).toBe("P/sketches/context-map.excalidraw.md");
    await expect(store.readSketch("context-map.excalidraw.md")).rejects.toThrow();
    await store.deleteSketch("context-map.excalidraw.md");
    expect(env.vault.text("P/sketches/context-map.excalidraw.md")).toBeUndefined();
  });

  it("names the sketches folder and touches the project after an outside create", async () => {
    const { env, store } = await open();
    expect(store.sketchFolder()).toBe("P/sketches");
    const before = JSON.parse(env.vault.text("P/architect.json")!).updated;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await store.touchSketches();
    expect(JSON.parse(env.vault.text("P/architect.json")!).updated).not.toBe(before);
  });
});
