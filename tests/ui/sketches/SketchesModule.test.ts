// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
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
