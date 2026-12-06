// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { flushSync } from "svelte";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { StencilStore } from "../../../src/storage/StencilStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

let props: {
  onChange(s: unknown): void;
  onLoadError(): void;
  licenseKey?: string;
  onLicenseBlocked(): void;
  onSelectionChange(has: boolean): void;
  mountStencilPanel(el: HTMLElement): () => void;
  menu: { onExport(): void; onDelete(): void };
} | null = null;
const island = {
  update: vi.fn(),
  exportSvg: vi.fn(async (): Promise<string | null> => "<svg/>"),
  exportPng: vi.fn(async (): Promise<ArrayBuffer | null> => new Uint8Array([1]).buffer),
  placePicture: vi.fn(() => true),
  placeShapes: vi.fn(() => true),
  captureSelection: vi.fn(async () => null),
  unmount: vi.fn(),
};
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, p: typeof props) => {
    props = p;
    return island;
  },
}));
const outside = vi.hoisted(() => ({ save: null as null | ((request: unknown) => Promise<unknown>) }));
vi.mock("../../../src/services/save-outside", async (importOriginal) => ({ ...(await importOriginal<object>()), resolveSaveOutside: () => outside.save }));
const { default: SketchEditor } = await import("../../../src/ui/sketches/SketchEditor.svelte");

beforeEach(() => {
  resetObsidianStandIn();
  vi.clearAllMocks();
  props = null;
  outside.save = null;
});
afterEach(() => vi.useRealTimers());

async function setup(initial = "{}\n", licenseKey = "") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/sketches/s.tldr", initial);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readSketch("s.tldr");
  const stencils = new StencilStore(env.app, () => "Stencils");
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: licenseKey }, stencils }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onclose = vi.fn();
  const target = render(SketchEditor, { host, project, doc, onclose });
  return { env, target, onclose, project, stencils };
}

describe("SketchEditor", () => {
  it("mounts tldraw with the license key from the plugin settings", async () => {
    await setup("{}\n", "tldraw-key");
    expect(props!.licenseKey).toBe("tldraw-key");
    unmountAll();
  });

  it("explains a canvas hidden for want of a valid license key", async () => {
    const { target } = await setup();
    expect(target.querySelector(".ac-sketch-unlicensed")).toBeNull();
    props!.onLicenseBlocked();
    await vi.waitFor(() => expect(target.querySelector(".ac-sketch-unlicensed")?.textContent).toContain("valid license key"));
    unmountAll();
  });

  it("autosaves canvas changes and flushes on unmount", async () => {
    vi.useFakeTimers();
    const { env } = await setup();
    props!.onChange({ document: { n: 1 } });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"n": 1'));
    props!.onChange({ document: { n: 2 } });
    unmountAll();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"n": 2'));
    expect(island.unmount).toHaveBeenCalled();
  });

  it("shows the load error, then asks before replacing an unreadable file; declining pauses saving", async () => {
    vi.useFakeTimers();
    const { env, target } = await setup("{broken");
    expect(target.querySelector(".ac-sketch-problem")?.textContent).toContain("This sketch file could not be opened. A blank canvas is shown instead.");
    props!.onChange({ document: {} });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace this sketch?"));
    expect(modals.at(-1)!.contentEl.textContent).toContain("This sketch couldn't be read. Saving will replace it with the current canvas.");
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await vi.waitFor(() => expect(target.querySelector(".ac-sketch-blocked")?.textContent).toContain("Changes to this sketch aren't being saved."));
    expect(env.vault.text("P/sketches/s.tldr")).toBe("{broken");
    click(target.querySelector<HTMLButtonElement>(".ac-save-anyway")!);
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"document"'));
  });

  it("saves outside the vault when asked, with no replace prompt and nothing written to the project", async () => {
    const save = vi.fn(async () => ({ status: "saved", path: "/Users/me/out/s.tldr.svg" }));
    outside.save = save;
    const { env, target } = await setup();
    await env.vault.seed("P/sketches/exports/s.tldr.svg", "old");
    props!.menu.onExport();
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(save).toHaveBeenCalledWith({ defaultName: "sketches/exports/s.tldr.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
    expect(notices).toContain("Saved to /Users/me/out/s.tldr.svg");
    expect(env.vault.text("P/sketches/exports/s.tldr.svg")).toBe("old");
    expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export sketch"]);
    expect(modals[0].isOpen).toBe(false);
  });

  it("keeps the dialog open when the Save dialog is cancelled, and says so when a save fails or there is nothing to save", async () => {
    const save = vi.fn(async (): Promise<unknown> => ({ status: "cancelled" }));
    outside.save = save;
    const { env, target } = await setup();
    props!.menu.onExport();
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(modals[0].isOpen).toBe(true);
    expect(notices).toEqual([]);

    save.mockRejectedValueOnce(new Error("Could not save the file: EACCES"));
    await settingNamed("Export").buttons[0].click();
    expect(notices).toContain("Could not save the file: EACCES");
    expect(modals[0].isOpen).toBe(true);

    save.mockClear();
    island.exportSvg.mockResolvedValueOnce(null);
    await settingNamed("Export").buttons[0].click();
    expect(notices).toContain("Draw something before exporting.");
    expect(save).not.toHaveBeenCalled();
    expect(env.app.vault.getFileByPath("P/sketches/exports/s.tldr.svg")).toBeNull();
  });

  it("says so, writes nothing and keeps the dialog open when tldraw cannot render the export", async () => {
    const { env, target } = await setup();
    island.exportPng.mockRejectedValueOnce(new Error("Canvas exceeds the maximum size"));
    props!.menu.onExport();
    settingNamed("Format").dropdowns[0].change("png");
    await settingNamed("Export").buttons[0].click();
    expect(notices).toContain("Could not export the sketch: Canvas exceeds the maximum size");
    expect(modals.at(-1)!.isOpen).toBe(true);
    expect(env.app.vault.getFileByPath("P/sketches/exports/s.tldr.png")).toBeNull();
  });

  it("offers no Save to choice where saving outside the vault is unavailable", async () => {
    const { target } = await setup();
    props!.menu.onExport();
    expect(() => settingNamed("Save to")).toThrow();
  });

  it("exports SVG and PNG into sketches/exports, refusing an empty page", async () => {
    const { env, target } = await setup();
    props!.menu.onExport();
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export sketch");
    expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (white background)", "PNG (transparent)"]);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/exports/s.tldr.svg")).toBe("<svg/>"));
    expect(notices).toContain("Sketch exported");

    resetObsidianStandIn();
    props!.menu.onExport();
    settingNamed("Format").dropdowns[0].change("png-transparent");
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.binary("P/sketches/exports/s.tldr.transparent.png")).toBeDefined());
    expect(island.exportPng).toHaveBeenCalledWith(true);

    resetObsidianStandIn();
    island.exportSvg.mockResolvedValueOnce(null);
    props!.menu.onExport();
    settingNamed("Format").dropdowns[0].change("svg");
    const exporting = settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace the existing export?"));
    await settingNamed("Replace").buttons[1].click();
    await exporting;
    expect(notices).toContain("Draw something before exporting.");
  });

  it("has no Export or Delete buttons in its header: they are in tldraw's menu", async () => {
    const { target } = await setup();
    expect(target.querySelector(".ac-export, .ac-delete, .ac-actions")).toBeNull();
    expect(Object.keys(props!.menu).sort()).toEqual(["onDelete", "onExport"]);
    expect(modals).toHaveLength(0);
    props!.menu.onExport();
    expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export sketch"]);
  });

  it("deletes after confirmation", async () => {
    const { env, target, onclose } = await setup();
    props!.menu.onDelete();
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this sketch?");
    expect(modals.at(-1)!.contentEl.textContent).toContain("The sketch file will be removed from the project folder.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(env.vault.text("P/sketches/s.tldr")).toBeUndefined();
  });

  it("reloads the canvas when the file changes on disk and the canvas is clean", async () => {
    const { env, project } = await setup();
    await env.vault.seed("P/sketches/s.tldr", '{\n  "document": {\n    "n": 5\n  }\n}\n');
    await project.reload();
    await vi.waitFor(() => expect(island.update).toHaveBeenCalledWith({ snapshot: { document: { n: 5 } } }));
  });

  /** The element the editor offers for the panel, as react/Stencils.tsx makes it inside tldraw. */
  const stencilSlot = (target: HTMLElement) => {
    const slot = target.querySelector(".ac-sketch-canvas")!.appendChild(document.createElement("div"));
    slot.className = "ac-stencil-slot";
    return slot;
  };

  it("fills the editor's stencil slot with a live panel, and empties it again", async () => {
    const { target, stencils } = await setup();
    await stencils.addItems("G", [{ name: "Lambda", kind: "picture", svg: "<svg/>", width: 10, height: 10 }]);
    expect(target.querySelector(".ac-stencils-toggle")).toBeNull(); // the button is tldraw's now
    const slot = stencilSlot(target);
    // Nothing above the slot may be needed for the panel's clicks: the editor is free to stop them there.
    slot.parentElement!.addEventListener("click", (event) => event.stopPropagation());
    const teardown = props!.mountStencilPanel(slot);
    flushSync();
    await vi.waitFor(() => expect(slot.querySelector(".ac-stencil-item")).not.toBeNull());
    const save = slot.querySelector<HTMLButtonElement>(".ac-stencil-save")!;
    expect(save.disabled).toBe(true);
    props!.onSelectionChange(true);
    flushSync();
    expect(save.disabled).toBe(false);
    click(slot.querySelector(".ac-stencil-item")!);
    await vi.waitFor(() => expect(island.placePicture).toHaveBeenCalled());
    teardown();
    flushSync();
    expect(slot.querySelector(".ac-stencil-panel")).toBeNull();
    unmountAll();
  });

  it("takes no drop on the stencil panel, and keeps tldraw from accepting one there", async () => {
    const { target, stencils } = await setup();
    const [added] = await stencils.addItems("G", [{ name: "Lambda", kind: "picture", svg: "<svg/>", width: 10, height: 10 }]);
    const slot = stencilSlot(target);
    const reachedEditor = vi.fn();
    slot.addEventListener("dragover", reachedEditor);
    slot.addEventListener("drop", reachedEditor);
    const drag = (type: string, on: Element) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: { types: ["application/x-ac-stencil"], getData: () => JSON.stringify({ group: "G", id: added.id }) } });
      on.dispatchEvent(event);
      return event;
    };
    expect(drag("dragover", slot).defaultPrevented).toBe(false); // so the browser refuses the drop
    drag("drop", slot);
    expect(drag("dragover", slot.parentElement!).defaultPrevented).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reachedEditor).not.toHaveBeenCalled();
    expect(island.placePicture).not.toHaveBeenCalled();
    unmountAll();
  });

  it("places a dropped stencil at the drop point, and ignores other drops", async () => {
    const { target, stencils } = await setup();
    const [added] = await stencils.addItems("G", [{ name: "Lambda", kind: "picture", svg: "<svg/>", width: 10, height: 10 }]);
    const canvas = target.querySelector<HTMLElement>(".ac-sketch-canvas")!;
    const drop = (types: string[], data: string) => {
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: { types, getData: () => data } });
      Object.defineProperty(event, "clientX", { value: 30 });
      Object.defineProperty(event, "clientY", { value: 40 });
      canvas.dispatchEvent(event);
    };
    drop(["application/x-ac-stencil"], JSON.stringify({ group: "G", id: added.id }));
    await vi.waitFor(() => expect(island.placePicture).toHaveBeenCalledWith({ name: "Lambda", svg: "<svg/>", width: 10, height: 10 }, { x: 30, y: 40 }));
    island.placePicture.mockClear();
    drop(["text/plain"], "hello");
    drop(["application/x-ac-stencil"], JSON.stringify({ group: "Nope", id: "x" }));
    drop(["application/x-ac-stencil"], "not json");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(island.placePicture).not.toHaveBeenCalled();
  });
});
