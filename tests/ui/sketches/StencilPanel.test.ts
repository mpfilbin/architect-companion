// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { serializeGroup } from "../../../src/domain/stencils";
import { StencilStore, type NewStencil } from "../../../src/storage/StencilStore";
import StencilPanel from "../../../src/ui/sketches/StencilPanel.svelte";
import { click, render } from "../../support/svelte";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const picture = (name: string): NewStencil => ({ name, kind: "picture", svg: "<svg/>", width: 10, height: 10 });
const shapesContent = { shapes: [] };
const shapes = (name: string): NewStencil => ({ name, kind: "shapes", content: shapesContent, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });

const DEFAULT_GROUPS: Record<string, NewStencil[]> = {
  b: [picture("Queue")],
  "My stencils": [picture("Lambda"), shapes("Order service")],
  A: Array.from({ length: 101 }, (_, i) => picture(`S${i}`)),
};

async function setup(options: { groups?: Record<string, NewStencil[]>; island?: unknown } = {}) {
  const env = makeApp();
  const store = new StencilStore(env.app, () => "Stencils");
  for (const [name, items] of Object.entries(options.groups ?? DEFAULT_GROUPS)) await store.addItems(name, items);
  const island = options.island === undefined ? { placePicture: vi.fn(() => true), placeShapes: vi.fn(() => true), captureSelection: vi.fn() } : options.island;
  const target = render(StencilPanel, { app: env.app, store, island, hasSelection: false });
  await vi.waitFor(() => expect(target.querySelector(".ac-stencil-group, .ac-stencil-empty")).not.toBeNull());
  return { env, store, island: island as { placePicture: ReturnType<typeof vi.fn>; placeShapes: ReturnType<typeof vi.fn> }, target };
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
