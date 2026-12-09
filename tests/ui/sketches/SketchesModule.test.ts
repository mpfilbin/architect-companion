// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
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

async function setup(item: string | null, seed = true, extra: Record<string, string> = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (seed) {
    await env.vault.seed("P/sketches/old.tldr", "{}\n");
    await env.vault.seed("P/sketches/new-board.tldr", "{}\n");
  }
  for (const [path, text] of Object.entries(extra)) await env.vault.seed(path, text);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, onroute, target: render(SketchesModule, { host, project, item, onroute }) };
}

describe("SketchesModule", () => {
  it("lists sketches newest first with the app's empty state", async () => {
    const { target, onroute } = await setup(null);
    const rows = [...target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row")];
    expect(rows.map((r) => r.querySelector("strong")?.textContent)).toEqual(["New Board", "Old"]);
    expect(target.textContent).toContain("No sketch open");
    expect(target.textContent).toContain("Freeform diagrams are saved as .tldr files in the project folder.");
    click(rows[1]);
    expect(onroute).toHaveBeenCalledWith("old.tldr");
  });

  it("does not call a file that isn't a .tldr sketch missing, such as a drawing a restored view still points at", async () => {
    const { target } = await setup("map.excalidraw.md");
    await vi.waitFor(() => expect(target.querySelector(".ac-warning")?.textContent).toBe("Only .tldr sketches can be opened here."));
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

describe("SketchesModule icons and folder renaming", () => {
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);

  it("shows a sketch icon before each sketch and a folder icon before each folder", async () => {
    const { target } = await setup(null);
    expect(target.querySelectorAll(".ac-sketch-row")).toHaveLength(2);
    for (const row of target.querySelectorAll(".ac-sketch-row")) {
      expect(row.querySelector(".ac-item-icon [data-icon]")!.getAttribute("data-icon")).toBe("pen-tool");
    }
  });

  it("renames a folder, keeping the sketches in it", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/Ideas/a.tldr", "{}\n");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
    const target = render(SketchesModule, { host, project, item: null, onroute: vi.fn() });
    expect(folder(target, "Ideas")!.querySelector(".ac-folder-icon [data-icon]")!.getAttribute("data-icon")).toBe("folder-open");
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename Ideas']")!);
    settingNamed("Name").texts[0].change("Plans");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "Plans")).not.toBeNull());
    expect(env.vault.text("P/sketches/Plans/a.tldr")).toBe("{}\n");
    expect(env.vault.text("P/sketches/Ideas/a.tldr")).toBeUndefined();
    expect(notices).toEqual([]);
  });

  it("moves the open sketch with its folder, and routes to the new path", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/Ideas/a.tldr", "{}\n");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
    const onroute = vi.fn();
    canvas.changed = null;
    const target = render(SketchesModule, { host, project, item: "Ideas/a.tldr", onroute });
    await vi.waitFor(() => expect(canvas.changed).not.toBeNull());
    canvas.changed!({ document: { drawn: true } });
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename Ideas']")!);
    settingNamed("Name").texts[0].change("Plans");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Plans/a.tldr"));
    expect(env.vault.text("P/sketches/Plans/a.tldr")).toContain('"drawn": true');
    expect(notices).toEqual([]);
  });
});

describe("SketchesModule renaming and deleting from the list", () => {
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes(title));
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    menus.at(-1)!.choose(entry);
    flushSync();
  }
  const canvasShown = (target: HTMLElement) => target.querySelector(".ac-sketch-host") !== null;

  it("renames a sketch from its right-click menu", async () => {
    canvas.changed = null;
    const { env, target } = await setup(null);
    choose(row(target, "Old")!, "Rename…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Rename sketch");
    expect(settingNamed("Name").texts[0].getValue()).toBe("Old");
    settingNamed("Name").texts[0].change("Context Map");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n"));
    expect(env.vault.text("P/sketches/old.tldr")).toBeUndefined();
    await vi.waitFor(() => expect(row(target, "Context Map")).toBeDefined());
    expect(notices).toEqual([]);
  });

  it("keeps the dialog open, with a reason, when the name is taken", async () => {
    const { env, target } = await setup(null);
    choose(row(target, "Old")!, "Rename…");
    settingNamed("Name").texts[0].change("New Board");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("A sketch named new-board.tldr already exists in that folder"));
    expect(modals.at(-1)!.isOpen).toBe(true);
    expect(env.vault.text("P/sketches/old.tldr")).toBe("{}\n");
  });

  it("follows the open sketch to its new path", async () => {
    const { target, onroute } = await setup("old.tldr");
    await vi.waitFor(() => expect(canvasShown(target)).toBe(true));
    choose(row(target, "Old")!, "Rename…");
    settingNamed("Name").texts[0].change("Context Map");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("context-map.tldr"));
  });

  it("deletes a sketch after asking, and closes it when it is the open one", async () => {
    const { env, target, onroute } = await setup("old.tldr");
    await vi.waitFor(() => expect(canvasShown(target)).toBe(true));
    choose(row(target, "Old")!, "Delete sketch…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this sketch?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
    expect(env.vault.text("P/sketches/old.tldr")).toBeUndefined();
    expect(env.vault.text("P/sketches/new-board.tldr")).toBe("{}\n");
  });

  it("deletes a folder and every sketch inside it, and closes the open one that was in it", async () => {
    const files = { "P/sketches/Plans/Q1/a.tldr": "{}\n", "P/sketches/Plans/b.tldr": "{}\n", "P/sketches/Keep/c.tldr": "{}\n" };
    const { env, target, onroute } = await setup("Plans/Q1/a.tldr", false, files);
    await vi.waitFor(() => expect(canvasShown(target)).toBe(true));
    choose(folder(target, "Plans")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 sketches, and any folders inside it, will be deleted too.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
    expect(env.vault.getFolderByPath("P/sketches/Plans")).toBeNull();
    expect(env.vault.text("P/sketches/Plans/Q1/a.tldr")).toBeUndefined();
    expect(env.vault.text("P/sketches/Keep/c.tldr")).toBe("{}\n");
    expect(notices).toEqual([]);
  });

  it("leaves an open sketch outside the deleted folder open", async () => {
    const { target, onroute } = await setup("Keep/c.tldr", false, { "P/sketches/Plans/b.tldr": "{}\n", "P/sketches/Keep/c.tldr": "{}\n" });
    await vi.waitFor(() => expect(canvasShown(target)).toBe(true));
    choose(folder(target, "Plans")!.querySelector(".ac-folder-header")!, "Delete folder…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "Plans")).toBeNull());
    expect(onroute).not.toHaveBeenCalled();
    expect(canvasShown(target)).toBe(true);
  });
});

describe("SketchesModule: choosing sketches for the report", () => {
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes(title))!;
  const marked = (target: HTMLElement, title: string) => row(target, title).querySelector(".ac-included-mark [data-icon='check']") !== null;
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    expect(menus.at(-1)!.items[0].title).toBe(entry);
    menus.at(-1)!.choose(entry);
    flushSync();
  }

  it("marks every sketch as in the report until a choice is made, then takes one out and puts it back from its menu", async () => {
    const { env, target } = await setup(null);
    expect([marked(target, "Old"), marked(target, "New Board")]).toEqual([true, true]);
    choose(row(target, "Old"), "Remove from report");
    await vi.waitFor(() => expect(marked(target, "Old")).toBe(false));
    expect(marked(target, "New Board")).toBe(true);
    expect(JSON.parse(env.vault.text("P/architect.json")!).report).toEqual({ sketches: ["new-board.tldr"] });
    choose(row(target, "Old"), "Include in report");
    await vi.waitFor(() => expect(marked(target, "Old")).toBe(true));
    expect(JSON.parse(env.vault.text("P/architect.json")!).report.sketches.sort()).toEqual(["new-board.tldr", "old.tldr"]);
  });
});
