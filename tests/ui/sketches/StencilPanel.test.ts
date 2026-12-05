// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { serializeGroup } from "../../../src/domain/stencils";
import { StencilStore, type NewStencil } from "../../../src/storage/StencilStore";
import StencilPanel from "../../../src/ui/sketches/StencilPanel.svelte";
import { pickFiles } from "../../../src/services/stencil-import";
import { click, render } from "../../support/svelte";
import { makeApp } from "../../support/vault";

vi.mock("../../../src/services/stencil-import", async (importOriginal) => ({ ...(await importOriginal<object>()), pickFiles: vi.fn() }));
const picked = vi.mocked(pickFiles);

beforeEach(() => {
  resetObsidianStandIn();
  picked.mockReset();
});
afterEach(() => vi.useRealTimers());

const picture = (name: string): NewStencil => ({ name, kind: "picture", svg: "<svg/>", width: 10, height: 10 });
const shapesContent = { shapes: [{ id: "shape:a", props: { assetId: "asset:a" } }], bindings: [], rootShapeIds: ["shape:a"], assets: [{ id: "asset:a", props: { src: "data:image/png;base64,AA==" } }], schema: { schemaVersion: 2, sequences: {} } };
const shapes = (name: string): NewStencil => ({ name, kind: "shapes", content: shapesContent, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });

const DEFAULT_GROUPS: Record<string, NewStencil[]> = {
  b: [picture("Queue")],
  "My stencils": [picture("Lambda"), shapes("Order service")],
  A: Array.from({ length: 101 }, (_, i) => picture(`S${i}`)),
};

async function setup(options: { groups?: Record<string, NewStencil[]>; island?: unknown; hasSelection?: boolean } = {}) {
  const env = makeApp();
  const store = new StencilStore(env.app, () => "Stencils");
  for (const [name, items] of Object.entries(options.groups ?? DEFAULT_GROUPS)) await store.addItems(name, items);
  const island = options.island === undefined ? { placePicture: vi.fn(() => true), placeShapes: vi.fn(() => true), captureSelection: vi.fn(async () => null), buildStencilContent: vi.fn(() => shapesContent), isReady: vi.fn(() => true) } : options.island;
  const target = render(StencilPanel, { app: env.app, store, island, hasSelection: options.hasSelection ?? false });
  await vi.waitFor(() => expect(target.querySelector(".ac-stencil-group, .ac-stencil-empty")).not.toBeNull());
  return { env, store, island: island as { placePicture: ReturnType<typeof vi.fn>; placeShapes: ReturnType<typeof vi.fn>; captureSelection: ReturnType<typeof vi.fn>; buildStencilContent: ReturnType<typeof vi.fn>; isReady: ReturnType<typeof vi.fn> }, target };
}

const titles = (target: HTMLElement) => [...target.querySelectorAll(".ac-stencil-group-name")].map((el) => el.textContent);
const groupEl = (target: HTMLElement, name: string) => [...target.querySelectorAll<HTMLElement>(".ac-stencil-group")].find((g) => g.querySelector(".ac-stencil-group-name")?.textContent === name)!;
const itemsIn = (target: HTMLElement, name: string) => groupEl(target, name).querySelectorAll(".ac-stencil-item");
const item = (target: HTMLElement, name: string) => target.querySelector<HTMLButtonElement>(`.ac-stencil-item[aria-label="${name}"]`)!;
const action = (target: HTMLElement, label: string) => target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const names = (target: HTMLElement) => [...target.querySelectorAll(".ac-stencil-item")].map((el) => el.getAttribute("aria-label"));
function type(target: HTMLElement, text: string): void {
  const input = target.querySelector<HTMLInputElement>(".ac-stencil-search")!;
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

describe("StencilPanel", () => {
  it("lists My stencils first, then groups alphabetically, with a big group collapsed", async () => {
    const { target } = await setup();
    expect(titles(target)).toEqual(["My stencils", "A", "b"]);
    expect(itemsIn(target, "A")).toHaveLength(0);
    click(groupEl(target, "A").querySelector<HTMLButtonElement>(".ac-stencil-group-title")!);
    expect(itemsIn(target, "A")).toHaveLength(101);
    expect(itemsIn(target, "My stencils")).toHaveLength(2);
  });

  it("filters by name across groups and opens the matches", async () => {
    const { target } = await setup();
    type(target, "queue");
    expect(titles(target)).toEqual(["b"]);
    type(target, "S5");
    expect(titles(target)).toEqual(["A"]);
    expect(itemsIn(target, "A").length).toBeGreaterThan(0);
    type(target, "zzz");
    expect(target.textContent).toContain("No stencils match");
  });

  it("shows a hint when there are no stencils", async () => {
    const { target } = await setup({ groups: {} });
    expect(target.textContent).toContain("No stencils yet");
  });

  it("places a picture or saved shapes on click", async () => {
    const { target, island } = await setup();
    click(item(target, "Lambda"));
    expect(island.placePicture).toHaveBeenCalledWith({ name: "Lambda", svg: "<svg/>", width: 10, height: 10 });
    click(item(target, "Order service"));
    expect(island.placeShapes).toHaveBeenCalledWith(shapesContent);
    // tldraw structuredClones the assets it is given; a Svelte $state proxy cannot be cloned.
    expect(() => structuredClone(island.placeShapes.mock.calls[0][0])).not.toThrow();
  });

  it("shows pictures as data-URL images, never as markup", async () => {
    const { target } = await setup();
    const img = item(target, "Lambda").querySelector("img")!;
    expect(img.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(target.querySelector("svg")).toBeNull();
  });

  it("carries a stencil's identity when dragged", async () => {
    const { target, store } = await setup();
    const data = new Map<string, string>();
    const event = new Event("dragstart", { bubbles: true });
    Object.defineProperty(event, "dataTransfer", { value: { setData: (k: string, v: string) => data.set(k, v), effectAllowed: "" } });
    item(target, "Lambda").dispatchEvent(event);
    const lambda = (await store.groups()).find((g) => g.name === "My stencils")!.items.find((i) => i.name === "Lambda")!;
    expect(JSON.parse(data.get("application/x-ac-stencil")!)).toEqual({ group: "My stencils", id: lambda.id });
  });

  it("does nothing, without error, while the editor is not ready", async () => {
    const { target } = await setup({ island: null });
    expect(item(target, "Lambda").disabled).toBe(true);
    click(item(target, "Lambda"));
    expect(notices).toEqual([]);
  });

  it("renames, refusing a taken name, and deletes a stencil", async () => {
    const { target } = await setup();
    click(action(target, "Rename Lambda"));
    settingNamed("Name").texts[0].change("Alpha");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(names(target)).toContain("Alpha"));

    resetObsidianStandIn(); // settingNamed finds the first Setting with a name, so forget the first dialog
    click(action(target, "Rename Alpha"));
    settingNamed("Name").texts[0].change("Order service");
    await settingNamed("Rename").buttons[0].click();
    expect(notices.some((n) => n.includes("already exists"))).toBe(true);
    expect(names(target)).toContain("Alpha");

    click(action(target, "Delete Alpha"));
    await vi.waitFor(() => expect(names(target)).not.toContain("Alpha"));
  });

  it("deletes a group only after a confirmation that names how many stencils go", async () => {
    const { target } = await setup();
    click(action(target, "Delete group My stencils"));
    const { modals } = await import("obsidian");
    expect(modals.at(-1)!.contentEl.textContent).toContain("2 stencils");
    await settingNamed("Delete").buttons[0].click();
    expect(titles(target)).toContain("My stencils");
    resetObsidianStandIn();
    click(action(target, "Delete group My stencils"));
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(titles(target)).not.toContain("My stencils"));
  });

  it("renames a group", async () => {
    const { target } = await setup();
    click(action(target, "Rename group b"));
    settingNamed("Name").texts[0].change("Queues");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(titles(target)).toContain("Queues"));
  });

  it("follows changes made outside the panel", async () => {
    const { env, store, target } = await setup({ groups: { "My stencils": [picture("Lambda")] } });
    vi.useFakeTimers();
    await env.vault.seed("Stencils/new.stencils.json", serializeGroup({ name: "Fresh", items: [{ id: "f1", name: "F", kind: "picture", svg: "<svg/>", width: 1, height: 1 }] }));
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(titles(target)).toContain("Fresh"));
    await store.deleteGroup("Fresh"); // as if done from another tab
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(titles(target)).not.toContain("Fresh"));
  });
});

const rectElement = { id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#000000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", opacity: 100, groupIds: [], boundElements: null, isDeleted: false };
/** A library file with `count` drawable items, and `images` more that have nothing drawable. */
function libraryFile(name: string, count: number, images = 0): File {
  const items = [...Array.from({ length: count }, (_, i) => ({ id: `i${i}`, name: `Icon ${i}`, elements: [rectElement] })), ...Array.from({ length: images }, (_, i) => ({ id: `m${i}`, name: `Image ${i}`, elements: [{ ...rectElement, type: "image" }] }))];
  return new File([JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: items })], name);
}
const svgFile = (name: string, text = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') => new File([text], name);
const button = (target: HTMLElement, selector: string) => target.querySelector<HTMLButtonElement>(selector)!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
/** Waits for the Import library dialog, picks a mode, and imports. */
async function importAs(mode: "pictures" | "shapes" | "both"): Promise<void> {
  await vi.waitFor(() => expect(modals.some((m) => m.titleEl.textContent === "Import library")).toBe(true));
  settingNamed("Import as").dropdowns[0].change(mode);
  await settingNamed("Import").buttons[0].click();
}
/** A library of one decision: a diamond, an ellipse, a label and an arrow attached at both ends. */
function diagramLibraryFile(name: string): File {
  const base = { ...rectElement, strokeColor: "#c92a2a", backgroundColor: "#fff", width: 80, height: 40 };
  const elements = [
    { ...base, id: "d", type: "diamond" },
    { ...base, id: "e", type: "ellipse", x: 200 },
    { ...base, id: "t", type: "text", text: "Condition", fontSize: 16, fontFamily: 1, textAlign: "left", containerId: null },
    { ...base, id: "a", type: "arrow", x: 80, y: 20, points: [[0, 0], [120, 0]], startBinding: { elementId: "d", focus: 0, gap: 1 }, endBinding: { elementId: "e", focus: 0, gap: 1 }, startArrowhead: null, endArrowhead: "arrow" },
  ];
  return new File([JSON.stringify({ type: "excalidrawlib", version: 1, library: [elements] })], name);
}

describe("StencilPanel flows", () => {
  it("imports a whole library as its own group and reports it", async () => {
    const { target, store } = await setup({ groups: {} });
    picked.mockResolvedValue([libraryFile("AWS Architecture Icons.excalidrawlib", 3)]);
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(() => expect(notices).toContain("Imported 3 stencils into AWS Architecture Icons"));
    expect((await store.groups()).find((g) => g.name === "AWS Architecture Icons")!.items).toHaveLength(3);
    await vi.waitFor(() => expect(titles(target)).toContain("AWS Architecture Icons"));
  });

  it("reports skipped items", async () => {
    const { target } = await setup({ groups: {} });
    picked.mockResolvedValue([libraryFile("Mixed.excalidrawlib", 2, 1)]);
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(() => expect(notices).toContain("Imported 2 of 3 stencils into Mixed; 1 skipped"));
  });

  it("asks before replacing a group, and replaces only on confirm", async () => {
    const { target, store } = await setup({ groups: {} });
    picked.mockResolvedValue([libraryFile("Icons.excalidrawlib", 3)]);
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(async () => expect((await store.groups())[0]?.items).toHaveLength(3));

    resetObsidianStandIn();
    picked.mockResolvedValue([libraryFile("Icons.excalidrawlib", 2)]);
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("Icons"));
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await settle();
    expect((await store.groups())[0].items).toHaveLength(3);

    resetObsidianStandIn();
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("Icons"));
    await settingNamed("Replace").buttons[1].click();
    await vi.waitFor(async () => expect((await store.groups())[0].items).toHaveLength(2));
  });

  it("refuses a library with nothing drawable and writes no file", async () => {
    const { target, env } = await setup({ groups: {} });
    picked.mockResolvedValue([libraryFile("empty.excalidrawlib", 0, 2)]);
    click(button(target, ".ac-stencil-import"));
    await importAs("pictures");
    await vi.waitFor(() => expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true));
    expect(env.vault.getFiles()).toHaveLength(0);
  });

  it("does nothing when the file picker is cancelled", async () => {
    const { target } = await setup({ groups: {} });
    picked.mockResolvedValue([]);
    click(button(target, ".ac-stencil-import"));
    click(button(target, ".ac-stencil-add-svg"));
    await settle();
    expect(notices).toEqual([]);
    expect(modals).toHaveLength(0);
  });

  it("adds SVG files to a named group, default SVG icons, reporting what it skipped", async () => {
    const { target, store } = await setup({ groups: {} });
    picked.mockResolvedValue([svgFile("Lambda.svg"), svgFile("bad.svg", "<svg")]);
    click(button(target, ".ac-stencil-add-svg"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect(settingNamed("Group").texts[0].getValue()).toBe("SVG icons");
    await settingNamed("Add").buttons[0].click();
    await vi.waitFor(async () => expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Lambda"]));
    expect(notices).toContain("Added 1 SVG file to SVG icons; 1 skipped");
  });

  it("saves the selection as editable shapes, defaulting to My stencils", async () => {
    const { target, store, island } = await setup({ groups: {}, hasSelection: true });
    island.captureSelection.mockResolvedValue({ content: shapesContent, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });
    click(button(target, ".ac-stencil-save"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect(settingNamed("Group").texts[0].getValue()).toBe("My stencils");
    settingNamed("Name").texts[0].change("Order service");
    await settingNamed("Save").buttons[0].click();
    await vi.waitFor(async () => expect((await store.groups())[0].items[0]).toMatchObject({ name: "Order service", kind: "shapes", width: 50 }));
    expect(modals[0].isOpen).toBe(false);
  });

  it("keeps the dialog open with a message when the name is missing or the stencil is too large", async () => {
    const { target, env, island } = await setup({ groups: {}, hasSelection: true });
    island.captureSelection.mockResolvedValue({ content: { pad: "x".repeat(2 * 1024 * 1024) }, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });
    click(button(target, ".ac-stencil-save"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    await settingNamed("Save").buttons[0].click();
    expect(notices.some((n) => n.includes("name"))).toBe(true);
    settingNamed("Name").texts[0].change("Big");
    await settingNamed("Save").buttons[0].click();
    expect(notices.some((n) => n.includes("too large"))).toBe(true);
    expect(modals[0].isOpen).toBe(true);
    expect(env.vault.getFiles()).toHaveLength(0);
  });

  it("offers import, SVG files and saving as icon buttons, each named for its tooltip", async () => {
    const { target } = await setup({ groups: {} });
    const actions = [...target.querySelectorAll<HTMLButtonElement>(".ac-stencil-actions button")];
    expect(actions.map((b) => [b.getAttribute("aria-label"), b.querySelector("[data-icon]")?.getAttribute("data-icon"), b.textContent?.trim()])).toEqual([
      ["Import library…", "folder-input", ""],
      ["Add SVG files…", "image-plus", ""],
      ["Save selection…", "bookmark-plus", ""],
    ]);
    expect(actions.every((b) => b.classList.contains("clickable-icon"))).toBe(true);
  });

  it("disables Save selection without a selection or an editor", async () => {
    expect(button((await setup({ groups: {}, hasSelection: false })).target, ".ac-stencil-save").disabled).toBe(true);
    expect(button((await setup({ groups: {}, hasSelection: true, island: null })).target, ".ac-stencil-save").disabled).toBe(true);
    expect(button((await setup({ groups: {}, hasSelection: true })).target, ".ac-stencil-save").disabled).toBe(false);
  });

  it("imports a diagram library as editable shapes, as saved-shapes stencils with thumbnails", async () => {
    const { target, store, island } = await setup({ groups: {} });
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("shapes"); // suggested for diagram shapes
    await settingNamed("Import").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control"));
    expect((await store.groups())[0].items[0]).toMatchObject({ kind: "shapes", name: "Item 1" });
    const spec = island.buildStencilContent.mock.calls[0][0] as { shapes: { type: string }[]; bindings: unknown[] };
    expect(spec.shapes.map((s) => s.type).sort()).toEqual(["arrow", "geo", "geo", "text"]);
    expect(spec.bindings).toHaveLength(2);
  });

  it("suggests pictures for a library that is mostly line art", async () => {
    const { target } = await setup({ groups: {} });
    const line = { ...rectElement, type: "line", points: [[0, 0], [10, 10]] };
    picked.mockResolvedValue([new File([JSON.stringify({ type: "excalidrawlib", version: 1, library: [[line, line, line, rectElement]] })], "Logos.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("pictures");
  });

  it("stops without writing when the dialog is closed", async () => {
    const { target, env } = await setup({ groups: {} });
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    modals[0].close();
    await settle();
    expect(notices).toEqual([]);
    expect(env.vault.getFiles()).toHaveLength(0);
  });

  it("offers only pictures when the editor is not ready", async () => {
    const { target } = await setup({ groups: {}, island: null });
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect([...settingNamed("Import as").dropdowns[0].options].map(([value]) => value)).toEqual(["pictures"]);
  });

  it("refuses editable shapes when nothing can be built, writing nothing", async () => {
    const { target, env, island } = await setup({ groups: {} });
    island.buildStencilContent.mockReturnValue(null);
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await importAs("shapes");
    await vi.waitFor(() => expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true));
    expect(env.vault.getFiles()).toHaveLength(0);
  });

  it("offers only pictures while the editor exists but is not ready yet", async () => {
    const { target, island } = await setup({ groups: {} });
    island.isReady.mockReturnValue(false);
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    expect([...settingNamed("Import as").dropdowns[0].options].map(([value]) => value)).toEqual(["pictures"]);
    expect(modals[0].contentEl.textContent).toContain("Editable shapes need the sketch editor to be ready.");
  });

  it("stops with a notice, writing nothing, if the editor stops being ready after the choice", async () => {
    const { target, env, island } = await setup({ groups: {} });
    island.isReady.mockReturnValueOnce(true).mockReturnValue(false);
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await importAs("shapes");
    await vi.waitFor(() => expect(notices.some((n) => n.includes("not ready"))).toBe(true));
    expect(island.buildStencilContent).not.toHaveBeenCalled();
    expect(env.vault.getFiles()).toHaveLength(0);
  });

  it("imports both versions as one group, paired, with the suggested view", async () => {
    const { target, store, island } = await setup({ groups: {} });
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await importAs("both");
    await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures and editable shapes)"));
    const [group] = await store.groups();
    expect(group.view).toBe("shapes"); // the suggestion for a diagram library
    expect(group.items.map((i) => [i.kind, i.pair])).toEqual([["picture", "p0"], ["shapes", "p0"]]);
    expect(island.buildStencilContent).toHaveBeenCalled();
  });

  it("says so, and keeps the group a plain version 1 one, when only pictures could be built for Both", async () => {
    const { target, env, store, island } = await setup({ groups: {} });
    island.buildStencilContent.mockReturnValue(null);
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await importAs("both");
    await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures only; editable shapes could not be built)"));
    const [group] = await store.groups();
    expect(group.view).toBeUndefined();
    expect(group.items.map((i) => [i.kind, i.pair])).toEqual([["picture", undefined]]);
    expect(JSON.parse(env.vault.text("Stencils/decision-flow-control.stencils.json")!).version).toBe(1);
  });

  it("stops with a notice, writing nothing, if the editor stops being ready after choosing Both", async () => {
    const { target, env, island } = await setup({ groups: {} });
    island.isReady.mockReturnValueOnce(true).mockReturnValue(false);
    picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
    click(button(target, ".ac-stencil-import"));
    await importAs("both");
    await vi.waitFor(() => expect(notices.some((n) => n.includes("not ready"))).toBe(true));
    expect(env.vault.getFiles()).toHaveLength(0);
  });
});

/** A group "Flow": a Condition pair (picture and editable shapes) and a Solo picture, showing pictures. */
async function setupFlow() {
  return setup({ groups: { Flow: [{ ...picture("Condition"), pair: "p0" }, { ...shapes("Condition"), pair: "p0" }, picture("Solo")] } });
}

/** The panel over a group file written by hand. */
async function setupWithFile(text: string) {
  const env = makeApp();
  await env.vault.seed("Stencils/odd.stencils.json", text);
  const store = new StencilStore(env.app, () => "Stencils");
  const island = { placePicture: vi.fn(() => true), placeShapes: vi.fn(() => true), captureSelection: vi.fn(async () => null), buildStencilContent: vi.fn(() => shapesContent), isReady: vi.fn(() => true) };
  const target = render(StencilPanel, { app: env.app, store, island, hasSelection: false });
  await vi.waitFor(() => expect(target.querySelector(".ac-stencil-group, .ac-stencil-empty")).not.toBeNull());
  return { env, store, island, target };
}

const viewButton = (target: HTMLElement, group: string, view: "pictures" | "shapes") => groupEl(target, group).querySelector<HTMLButtonElement>(`.ac-stencil-view-${view}`);

describe("StencilPanel versions", () => {
  it("shows the switch only for a group with pairs, and lists the version of the chosen view", async () => {
    const { target } = await setup({ groups: { "My stencils": [picture("Lambda")] } });
    expect(viewButton(target, "My stencils", "pictures")).toBeNull();
    const flow = await setupFlow();
    expect(names(flow.target)).toEqual(["Condition", "Solo"]);
    expect(viewButton(flow.target, "Flow", "pictures")!.getAttribute("aria-pressed")).toBe("true");
    expect(viewButton(flow.target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("false");
    expect(groupEl(flow.target, "Flow").querySelector(".ac-stencil-group-header")!.textContent).toContain("2");
  });

  it("puts the switch under the group name, not in its header, and only while the group is open", async () => {
    const { target } = await setupFlow();
    const group = groupEl(target, "Flow");
    expect(group.querySelector(".ac-stencil-group-header .ac-stencil-view")).toBeNull();
    const strip = group.querySelector(".ac-stencil-view")!;
    expect(strip).not.toBeNull();
    // the strip sits between the header and the stencils
    const header = group.querySelector(".ac-stencil-group-header")!;
    const grid = group.querySelector(".ac-stencil-grid")!;
    expect(header.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(strip.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    click(group.querySelector<HTMLButtonElement>(".ac-stencil-group-title")!);
    expect(viewButton(target, "Flow", "pictures")).toBeNull();
    click(group.querySelector<HTMLButtonElement>(".ac-stencil-group-title")!);
    expect(viewButton(target, "Flow", "pictures")).not.toBeNull();
  });

  it("switches the view, saving it with the group, and places the version it shows", async () => {
    const { target, store, island } = await setupFlow();
    click(item(target, "Condition"));
    expect(island.placePicture).toHaveBeenCalledTimes(1);
    click(viewButton(target, "Flow", "shapes")!);
    await vi.waitFor(async () => expect((await store.groups())[0].view).toBe("shapes"));
    await vi.waitFor(() => expect(viewButton(target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("true"));
    expect(names(target)).toEqual(["Condition", "Solo"]);
    click(item(target, "Condition"));
    expect(island.placeShapes).toHaveBeenCalledTimes(1);
  });

  it("searches only the visible version, and renames and deletes both", async () => {
    const { target, store } = await setupFlow();
    type(target, "condition");
    expect(names(target)).toEqual(["Condition"]);
    type(target, "");
    click(action(target, "Rename Condition"));
    settingNamed("Name").texts[0].change("Decision");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(async () => expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Decision", "Decision", "Solo"]));
    click(action(target, "Delete Decision"));
    await vi.waitFor(async () => expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Solo"]));
  });

  it("follows a view change made outside the panel", async () => {
    const { store, target } = await setupFlow();
    vi.useFakeTimers();
    await store.setView("Flow", "shapes"); // as if from another tab
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(viewButton(target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("true"));
  });

  it("never hides a stencil whose pair id dangles, and shows no switch for it", async () => {
    const { env, target } = await setupWithFile(serializeGroup({ name: "Odd", view: "shapes", items: [{ id: "a", name: "Lonely", kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: "p0" }] }));
    expect(names(target)).toEqual(["Lonely"]);
    expect(viewButton(target, "Odd", "pictures")).toBeNull();
    expect(env.vault.getFiles()).toHaveLength(1);
  });
});
