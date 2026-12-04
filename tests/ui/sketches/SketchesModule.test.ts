// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { EXCALIDRAW_PLUGIN_ID } from "../../../src/services/excalidraw";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

const canvas = vi.hoisted(() => ({ changed: null as ((snapshot: unknown) => void) | null }));
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: unknown, options: { onChange: (snapshot: unknown) => void }) => {
    canvas.changed = options.onChange;
    return { update: vi.fn(), exportSvg: vi.fn(), exportPng: vi.fn(), unmount: vi.fn() };
  },
}));
const { default: SketchesModule } = await import("../../../src/ui/sketches/SketchesModule.svelte");

beforeEach(() => resetObsidianStandIn());

async function setup(item: string | null, seed = true) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (seed) {
    await env.vault.seed("P/sketches/old.tldr", "{}\n");
    await env.vault.seed("P/sketches/new-board.tldr", "{}\n");
  }
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, onroute, target: render(SketchesModule, { host, project, item, onroute }) };
}

function fakeExcalidraw(env: ReturnType<typeof makeApp>) {
  const fresh = {
    create: vi.fn(async (p: { filename: string; foldername: string }) => {
      const path = `${p.foldername}/${p.filename}.excalidraw.md`;
      await env.vault.seed(path, "---\nexcalidraw-plugin: parsed\n---\n");
      return path;
    }),
    createSVG: vi.fn(async () => document.createElementNS("http://www.w3.org/2000/svg", "svg")),
    createPNG: vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array([1]).buffer })),
    destroy: vi.fn(),
  };
  const base = { ...fresh, getAPI: () => fresh, openFileInNewOrAdjacentLeaf: vi.fn() };
  (env.app as any).plugins = { getPlugin: (id: string) => (id === EXCALIDRAW_PLUGIN_ID ? { ea: base } : null) };
  return { base, fresh };
}

async function setupExcalidraw(item: string | null, withPlugin: boolean) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/sketches/board.tldr", "{}\n");
  await env.vault.seed("P/sketches/map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
  const fake = withPlugin ? fakeExcalidraw(env) : null;
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, fake, onroute, target: render(SketchesModule, { host, project, item, onroute }) };
}

describe("SketchesModule", () => {
  it("lists sketches newest first with the app's empty state", async () => {
    const { target, onroute } = await setup(null);
    const rows = [...target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row")];
    expect(rows.map((r) => r.textContent?.trim())).toEqual(["New Board", "Old"]);
    expect(target.textContent).toContain("No sketch open");
    expect(target.textContent).toContain("Freeform diagrams are saved as .tldr files in the project folder.");
    click(rows[1]);
    expect(onroute).toHaveBeenCalledWith("old.tldr");
  });

  it("says No sketches when there are none", async () => {
    const { target } = await setup(null, false);
    expect(target.textContent).toContain("No sketches");
  });

  it("creates a sketch and opens it", async () => {
    const { env, target, onroute } = await setup(null);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    settingNamed("Name").texts[0].change("Context sketch");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("context-sketch.tldr"));
    expect(env.vault.text("P/sketches/context-sketch.tldr")).toBe("{}\n");
  });

  it("opens an item, reports a missing one, and handles the New sketch route", async () => {
    const open = await setup("old.tldr");
    await vi.waitFor(() => expect(open.target.querySelector(".ac-sketch-host")).not.toBeNull());
    const missing = await setup("gone.tldr");
    await vi.waitFor(() => expect(missing.target.querySelector(".ac-warning")?.textContent).toBe("That sketch no longer exists"));
    const fresh = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New sketch"));
    expect(fresh.onroute).toHaveBeenCalledWith(null);
  });
  it("lists Excalidraw drawings with a badge, with or without the plugin", async () => {
    const { target } = await setupExcalidraw(null, false);
    const rows = [...target.querySelectorAll(".ac-sketch-row")];
    const map = rows.find((r) => r.textContent?.includes("Map"))!;
    expect(map.querySelector(".ac-file-badge")?.textContent).toBe("Excalidraw");
    expect(rows.find((r) => r.textContent?.includes("Board"))!.querySelector(".ac-file-badge")).toBeNull();
  });

  it("shows the unavailable state for an Excalidraw sketch when the plugin is missing, but still deletes", async () => {
    const { env, target, onroute } = await setupExcalidraw("map.excalidraw.md", false);
    expect(target.querySelector(".ac-excalidraw-sketch h2")?.textContent).toBe("Map");
    expect(target.textContent).toContain("Install or enable the Excalidraw plugin to edit or export this sketch.");
    expect(target.querySelector(".ac-open-excalidraw")).toBeNull();
    expect(target.querySelector(".ac-export")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/map.excalidraw.md")).toBeUndefined());
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
  });

  it("opens and exports an Excalidraw sketch through the plugin", async () => {
    const { env, fake, target } = await setupExcalidraw("map.excalidraw.md", true);
    expect(target.textContent).toContain("This sketch is edited in Excalidraw.");
    click(target.querySelector<HTMLButtonElement>(".ac-open-excalidraw")!);
    await vi.waitFor(() => expect(fake!.base.openFileInNewOrAdjacentLeaf).toHaveBeenCalled());
    expect(fake!.base.openFileInNewOrAdjacentLeaf.mock.calls[0][0].path).toBe("P/sketches/map.excalidraw.md");
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Format").dropdowns[0].change("svg");
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/exports/map.excalidraw.md.svg")).toContain("<svg"));
  });

  it("creates an Excalidraw sketch from New sketch and routes to it", async () => {
    const { env, fake, target, onroute } = await setupExcalidraw(null, true);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    settingNamed("Name").texts[0].change("Map");
    settingNamed("Editor").dropdowns[0].change("excalidraw");
    await settingNamed("Create").buttons[0].click();
    // "map" is taken by map.excalidraw.md, so the new base is map-2.
    expect(fake!.fresh.create).toHaveBeenCalledWith({ filename: "map-2", foldername: "P/sketches", onNewPane: true });
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("map-2.excalidraw.md"));
    expect(env.vault.text("P/sketches/map-2.excalidraw.md")).toBeDefined();
  });

  it("refuses to create when the plugin was removed after the dialog opened", async () => {
    const { env, fake, target, onroute } = await setupExcalidraw(null, true);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    settingNamed("Name").texts[0].change("Fresh");
    settingNamed("Editor").dropdowns[0].change("excalidraw");
    (env.app as any).plugins = { getPlugin: () => null };
    await settingNamed("Create").buttons[0].click();
    expect(fake!.fresh.create).not.toHaveBeenCalled();
    expect(onroute).not.toHaveBeenCalled();
    expect(notices).toContain("Excalidraw isn't available. Enable the Excalidraw plugin and try again.");
  });

  it("uses the plugin state at action time for Open", async () => {
    const { env, fake, target } = await setupExcalidraw("map.excalidraw.md", true);
    (env.app as any).plugins = { getPlugin: () => null };
    click(target.querySelector<HTMLButtonElement>(".ac-open-excalidraw")!);
    await new Promise((r) => setTimeout(r, 5));
    expect(fake!.base.openFileInNewOrAdjacentLeaf).not.toHaveBeenCalled();
  });

  it("mentions Excalidraw in the empty state only when it can create", async () => {
    const withIt = await setupExcalidraw(null, true);
    expect(withIt.target.textContent).toContain("With the Excalidraw plugin");
    const env = makeApp();
    await seedProject(env.vault, "P");
    (env.app as any).plugins = { getPlugin: (id: string) => (id === EXCALIDRAW_PLUGIN_ID ? { ea: {} } : null) };
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
    const target = render(SketchesModule, { host, project, item: null, onroute: vi.fn() });
    expect(target.textContent).toContain("Freeform diagrams");
    expect(target.textContent).not.toContain("With the Excalidraw plugin");
  });

  it("offers no Editor choice without the plugin", async () => {
    const { target } = await setupExcalidraw(null, false);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    expect(() => settingNamed("Editor")).toThrow();
  });
});

describe("SketchesModule folders", () => {
  function drag(el: Element, type: string): void {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    flushSync();
  }
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`)!;
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes(title))!;

  async function newFolder(target: HTMLElement, name: string): Promise<void> {
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    settingNamed("Name").texts[0].change(name);
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, name)).not.toBeNull());
  }

  it("creates a sketch in a new folder", async () => {
    const { env, target, onroute } = await setup(null, false);
    await newFolder(target, "Payments");
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New sketch in Payments']")!);
    settingNamed("Name").texts[0].change("Context");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Payments/context.tldr"));
    expect(env.vault.text("P/sketches/Payments/context.tldr")).toBe("{}\n");
  });

  it("asks Excalidraw to create in the chosen folder", async () => {
    const { env, fake, target, onroute } = await setupExcalidraw(null, true);
    await newFolder(target, "Payments");
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New sketch in Payments']")!);
    settingNamed("Name").texts[0].change("Map");
    settingNamed("Editor").dropdowns[0].change("excalidraw");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Payments/map.excalidraw.md"));
    expect(fake!.fresh.create).toHaveBeenCalledWith({ filename: "map", foldername: "P/sketches/Payments", onNewPane: true });
    expect(env.vault.text("P/sketches/Payments/map.excalidraw.md")).toBeDefined();
  });

  it("moves the open sketch with an edit that wasn't saved yet", async () => {
    const { env, target, onroute } = await setup("old.tldr");
    await newFolder(target, "Payments");
    await vi.waitFor(() => expect(canvas.changed).not.toBeNull());
    canvas.changed!({ document: { drawn: true } });
    drag(row(target, "Old"), "dragstart");
    drag(folder(target, "Payments"), "drop");
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Payments/old.tldr"));
    expect(env.vault.text("P/sketches/Payments/old.tldr")).toContain('"drawn": true');
    expect(env.vault.text("P/sketches/old.tldr")).toBeUndefined();
    expect(notices).toEqual([]);
  });
});
