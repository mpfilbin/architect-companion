// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { menus, mermaidStub, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
const outside = vi.hoisted(() => ({ save: null as null | ((request: unknown) => Promise<unknown>) }));
vi.mock("../../../src/services/save-outside", async (importOriginal) => ({ ...(await importOriginal<object>()), resolveSaveOutside: () => outside.save }));
import DiagramEditor from "../../../src/ui/diagrams/DiagramEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { stubCanvas } from "../../support/canvas";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => {
  resetObsidianStandIn();
  outside.save = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Opens a menu of the bar and chooses one of its entries, as a click does. */
function choose(target: HTMLElement, menu: "diagram" | "tools", entry: string): unknown {
  click(target.querySelector<HTMLButtonElement>(`.ac-menu-${menu}`)!);
  return menus.at(-1)!.choose(entry);
}

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

async function setup(file = "flow.puml", source = "@startuml\n@enduml\n") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readDiagram(file);
  const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
  const plugin = { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request), openSettings: vi.fn() };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const onclose = vi.fn();
  const target = render(DiagramEditor, { host, project, doc, onclose });
  return { env, project, target, onclose, request };
}

describe("DiagramEditor", () => {
  it("shows the title and type, and inserts two spaces for Tab", async () => {
    const { target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Flow");
    expect(target.textContent).toContain("PlantUML");
    const text = target.querySelector<HTMLElement>(".ac-source .cm-content")!;
    expect(text.getAttribute("aria-label")).toBe("Diagram source");
    text.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(text.textContent!.startsWith("  @startuml")).toBe(true);
    expect(target.querySelector(".ac-source .ac-tok-meta")?.textContent).toBe("@startuml");
  });

  it("shows a change made on disk without saving it back", async () => {
    const { env, project, target } = await setup();
    await env.vault.seed("P/diagrams/flow.puml", "@startuml\nactor A\n@enduml\n");
    await project.reload();
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")!.textContent).toBe("@startumlactor A@enduml"));
    expect(target.querySelector(".ac-banner")).toBeNull();
    expect(env.vault.text("P/diagrams/flow.puml")).toBe("@startuml\nactor A\n@enduml\n");
  });

  it("validates on request without changing the source, and the message goes when the source changes", async () => {
    const { env, target } = await setup("flow.dot", "digraph {\na\n}\n");
    choose(target, "tools", "Validate");
    await vi.waitFor(() => expect(target.querySelector(".ac-check-result")?.textContent).toBe("Valid."));
    expect(target.querySelector(".ac-source .cm-content")!.textContent).toBe("digraph {a}");
    expect(env.vault.text("P/diagrams/flow.dot")).toBe("digraph {\na\n}\n");
    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(target.querySelector(".ac-check-result")).toBeNull();
  });

  it("formats on request, saving the result, and the message goes when the source changes again", async () => {
    const { env, target } = await setup("flow.dot", "digraph {\na\n}\n");
    choose(target, "tools", "Format");
    await vi.waitFor(() => expect(target.querySelector(".ac-check-result")?.textContent).toBe("Source formatted."));
    expect(target.querySelector(".ac-source .cm-content")!.textContent).toBe("digraph {  a}");
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.dot")).toBe("digraph {\n  a\n}\n"));

    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(target.querySelector(".ac-check-result")).toBeNull();
  });

  it("removes a success message after a short delay, but keeps an error", async () => {
    const { target, request } = await setup("flow.dot", "digraph {\n}\n");
    const message = () => target.querySelector(".ac-check-result")?.textContent;
    vi.useFakeTimers();

    choose(target, "tools", "Validate");
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(message()).toBe("Valid.");
    expect(target.querySelector(".ac-check-result")?.getAttribute("role")).toBe("status");
    await vi.advanceTimersByTimeAsync(4000);
    flushSync();
    expect(message()).toBeUndefined();

    request.mockResolvedValue({ status: 400, text: "syntax error", arrayBuffer: enc("") });
    // The Kroki client caches good renders, so only changed source reaches the server again.
    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    choose(target, "tools", "Validate");
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(10_000);
    flushSync();
    expect(message()).toContain("syntax error");
    expect(target.querySelector(".ac-check-result")?.getAttribute("role")).toBe("alert");
  });

  it("saves a diagram outside the vault when asked, without a replace prompt or a project file", async () => {
    const save = vi.fn(async () => ({ status: "saved", path: "/Users/me/out/flow.puml.svg" }));
    outside.save = save;
    const { env, target } = await setup();
    await env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
    choose(target, "diagram", "Export…");
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(save).toHaveBeenCalledWith({ defaultName: "diagrams/exports/flow.puml.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
    expect(notices).toContain("Saved to /Users/me/out/flow.puml.svg");
    expect(env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("old");
    expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export diagram"]);
  });

  it("keeps the dialog open when the Save dialog is cancelled, and nothing is written", async () => {
    outside.save = vi.fn(async () => ({ status: "cancelled" }));
    const { env, target } = await setup();
    choose(target, "diagram", "Export…");
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(modals[0].isOpen).toBe(true);
    expect(env.app.vault.getFileByPath("P/diagrams/exports/flow.puml.svg")).toBeNull();
  });

  it("exports SVG into diagrams/exports, confirming a replace", async () => {
    const { env, target } = await setup();
    choose(target, "diagram", "Export…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export diagram");
    expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (image)"]);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("<svg/>"));
    expect(notices).toContain("Diagram exported");

    resetObsidianStandIn();
    choose(target, "diagram", "Export…");
    const exporting = settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing export?"));
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await exporting;
    expect(notices).not.toContain("Diagram exported");
  });

  it("offers a Mermaid diagram a white PNG, preselected, and keeps a transparent one beside it", async () => {
    stubCanvas();
    const { env, target } = await setup("flow.mmd", "graph TD\n");
    const exported = (name: string) => env.app.vault.getFileByPath(`P/diagrams/exports/${name}`);

    choose(target, "diagram", "Export…");
    const format = settingNamed("Format").dropdowns[0];
    expect([...format.options]).toEqual([["png", "PNG (image)"], ["png-transparent", "PNG (transparent)"], ["svg", "SVG (vector)"]]);
    expect(format.getValue()).toBe("png");
    await settingNamed("Export").buttons[0].click();
    expect(exported("flow.mmd.png")).not.toBeNull();

    resetObsidianStandIn();
    choose(target, "diagram", "Export…");
    settingNamed("Format").dropdowns[0].change("png-transparent");
    await settingNamed("Export").buttons[0].click();
    expect(exported("flow.mmd.transparent.png")).not.toBeNull();
    expect(exported("flow.mmd.png")).not.toBeNull();
    expect(modals.map((modal) => modal.titleEl.textContent)).toEqual(["Export diagram"]);
  });

  it("writes nothing when Mermaid cannot render", async () => {
    vi.spyOn(mermaidStub, "render").mockRejectedValue(new Error("Parse error"));
    const { env, target } = await setup("flow.mmd", "graph TD\n");
    choose(target, "diagram", "Export…");
    await settingNamed("Export").buttons[0].click();
    expect(notices).toContain("Parse error");
    expect(env.app.vault.getFileByPath("P/diagrams/exports/flow.mmd.png")).toBeNull();
  });

  it("deletes after confirmation", async () => {
    const { env, target, onclose } = await setup();
    choose(target, "diagram", "Delete diagram…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("The source file will be removed from the project folder.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(env.vault.text("P/diagrams/flow.puml")).toBeUndefined();
  });

  it("has a menu bar with Diagram and Tools menus, and no loose action buttons in the header", async () => {
    const { target } = await setup();
    const bar = target.querySelector(".ac-menubar")!;
    expect(bar.getAttribute("role")).toBe("menubar");
    expect(bar.getAttribute("aria-label")).toBe("Diagram menu");
    expect([...bar.querySelectorAll(".ac-menubar-item")].map((button) => button.getAttribute("role"))).toEqual(["menuitem", "menuitem"]);
    expect([...bar.querySelectorAll(".ac-menubar-item")].map((button) => button.textContent?.trim())).toEqual(["Diagram", "Tools"]);
    expect(target.querySelector(".ac-module-header")!.querySelectorAll("button")).toHaveLength(1);
    expect(target.querySelector(".ac-module-header .ac-actions")).toBeNull();
  });

  it("opens each menu under its button, listing what it holds, and marks the open one", async () => {
    const { target } = await setup();
    const diagram = target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!;
    expect([diagram.getAttribute("aria-haspopup"), diagram.getAttribute("aria-expanded")]).toEqual(["menu", "false"]);
    click(diagram);
    expect(menus.at(-1)!.titles).toEqual(["Export…", "-", "Delete diagram…"]);
    expect(menus.at(-1)!.position).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    expect(diagram.getAttribute("aria-expanded")).toBe("true");
    menus.at(-1)!.hide();
    flushSync();
    expect(diagram.getAttribute("aria-expanded")).toBe("false");
    click(target.querySelector<HTMLButtonElement>(".ac-menu-tools")!);
    expect(menus.at(-1)!.titles).toEqual(["Validate", "Format"]);
  });

  it("shows the delete entry as a warning, with icons on the entries", async () => {
    const { target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!);
    const [exportItem, , deleteItem] = menus.at(-1)!.items;
    expect([exportItem.icon, exportItem.warning]).toEqual(["download", false]);
    expect([deleteItem.icon, deleteItem.warning]).toEqual(["trash-2", true]);
  });

  it("says it is validating, and turns the entry off, while a check is running", async () => {
    const { target, request } = await setup("flow.dot", "digraph {\n}\n");
    let release: (value: { status: number; text: string; arrayBuffer: ArrayBuffer }) => void = () => {};
    request.mockImplementation(() => new Promise((resolve) => (release = resolve)));
    choose(target, "tools", "Validate");
    await vi.waitFor(() => expect(target.querySelector(".ac-menubar-status")?.textContent).toBe("Validating…"));
    expect(target.querySelector(".ac-menubar-status")?.getAttribute("role")).toBe("status");
    click(target.querySelector<HTMLButtonElement>(".ac-menu-tools")!);
    expect(menus.at(-1)!.items[0].disabled).toBe(true);
    release({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") });
    await vi.waitFor(() => expect(target.querySelector(".ac-menubar-status")).toBeNull());
  });

  it("moves between the menus with the left and right arrow keys", async () => {
    const { target } = await setup();
    const [first, second] = [...target.querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];
    first.focus();
    const press = (key: string) => target.querySelector(".ac-menubar")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    press("ArrowRight");
    expect(document.activeElement).toBe(second);
    press("ArrowRight");
    expect(document.activeElement).toBe(first);
    press("ArrowLeft");
    expect(document.activeElement).toBe(second);
    press("Tab");
    expect(document.activeElement).toBe(second);
  });
});
