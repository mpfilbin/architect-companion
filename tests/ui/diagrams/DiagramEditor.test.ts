// @vitest-environment jsdom
import { flushSync } from "svelte";
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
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

async function setup(file = "flow.puml", source = "@startuml\n@enduml\n", layout: "beside" | "below" = "beside", split: { beside?: number; below?: number } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readDiagram(file);
  const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
  const plugin = { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request), openSettings: vi.fn(), settings: { diagramEditorLayout: layout, diagramEditorSplit: { beside: split.beside ?? 0.5, below: split.below ?? 0.5 } }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const onclose = vi.fn();
  const target = render(DiagramEditor, { host, project, doc, onclose });
  return { env, project, target, onclose, request, plugin };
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

  it("opens a CRLF file with one line break per line, and the first edit adds none", async () => {
    const { env, target } = await setup("flow.mmd", "graph TD\r\n  A-->B\r\n");
    const content = target.querySelector<HTMLElement>(".ac-source .cm-content")!;
    expect(content.querySelectorAll(".cm-line")).toHaveLength(3);
    content.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.mmd")).toBe("  graph TD\n  A-->B\n"));
  });

  it("does not offer to undo a reload from disk, so a reload cannot be undone over the newer file", async () => {
    const { env, project, target } = await setup("flow.mmd", "graph TD\n");
    const content = target.querySelector<HTMLElement>(".ac-source .cm-content")!;
    content.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.mmd")).toBe("  graph TD\n"));
    await env.vault.seed("P/diagrams/flow.mmd", "graph LR\n  A-->B\n");
    await project.reload();
    await vi.waitFor(() => expect(content.textContent).toBe("graph LR  A-->B"));
    expect(undo(EditorView.findFromDOM(content)!)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(content.textContent).toBe("graph LR  A-->B");
    expect(env.vault.text("P/diagrams/flow.mmd")).toBe("graph LR\n  A-->B\n");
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

  it("marks the line a failed render is about in the source, and goes there from the error", async () => {
    const { target, request } = await setup("flow.puml", "@startuml\nA -> B\nthis is wrong ][\n@enduml\n");
    request.mockResolvedValue({ status: 400, text: "Syntax Error? (Assumed diagram type: sequence) (line: 3)", arrayBuffer: enc("") });
    const lines = () => [...target.querySelectorAll(".ac-source .cm-line")];
    await vi.waitFor(() => expect(lines()[2]?.classList.contains("ac-source-error-line")).toBe(true), { timeout: 3000 });
    expect(lines().filter((line) => line.classList.contains("ac-source-error-line"))).toHaveLength(1);
    click(target.querySelector<HTMLButtonElement>(".ac-preview-error .ac-goto-line")!);
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-content")!)!;
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(3);
    expect(view.hasFocus).toBe(true);
  });

  it("takes Find from Obsidian's hotkeys while the source has focus", async () => {
    const { env, target } = await setup("flow.dot", "digraph {\n a -> b\n}\n");
    const content = target.querySelector<HTMLElement>(".ac-source .cm-content")!;
    const keymap = (env.app as unknown as { keymap: { scopes: { press(key: string, event: KeyboardEvent, modifiers?: string[]): unknown }[] } }).keymap;
    content.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(keymap.scopes).toHaveLength(1);
    expect(keymap.scopes[0].press("f", new KeyboardEvent("keydown", { key: "f" }), ["Mod"])).toBe(false);
    expect(target.querySelector(".ac-source .cm-search")).not.toBeNull();
    content.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
    expect(keymap.scopes).toHaveLength(0);
  });

  it("copies the diagram as SVG text or a PNG image from the Diagram menu, saying so, or why not", async () => {
    stubCanvas();
    vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, Blob>) {} });
    const board = { write: vi.fn(async () => {}), writeText: vi.fn(async () => {}) };
    Object.defineProperty(navigator, "clipboard", { value: board, configurable: true });
    const { target, request } = await setup();
    choose(target, "diagram", "Copy SVG");
    await vi.waitFor(() => expect(notices).toContain("Diagram copied as SVG"));
    expect(board.writeText).toHaveBeenCalledWith("<svg/>");
    choose(target, "diagram", "Copy image");
    await vi.waitFor(() => expect(notices).toContain("Diagram copied as an image"));
    expect(board.write).toHaveBeenCalledTimes(1);
    request.mockResolvedValue({ status: 400, text: "syntax error", arrayBuffer: enc("") });
    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    choose(target, "diagram", "Copy image");
    await vi.waitFor(() => expect(notices.some((notice) => notice.startsWith("Could not copy the diagram: syntax error"))).toBe(true));
    delete (navigator as unknown as Record<string, unknown>).clipboard;
  });

  it("offers to go to the line Validate finds wrong, and marks it", async () => {
    const { target, request } = await setup("flow.dot", "digraph {\n a -> b\n b -> -> c\n}\n");
    request.mockResolvedValue({ status: 400, text: "Error: <stdin>: syntax error in line 3 near '->'", arrayBuffer: enc("") });
    choose(target, "tools", "Validate");
    await vi.waitFor(() => expect(target.querySelector(".ac-check-result .ac-goto-line")?.textContent).toBe("Go to line 3"));
    expect(target.querySelectorAll(".ac-source .cm-line")[2].classList.contains("ac-source-error-line")).toBe(true);
    click(target.querySelector<HTMLButtonElement>(".ac-check-result .ac-goto-line")!);
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-content")!)!;
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(3);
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

  it("has a menu bar with Diagram, View and Tools menus, and no loose action buttons in the header", async () => {
    const { target } = await setup();
    const bar = target.querySelector(".ac-menubar")!;
    expect(bar.getAttribute("role")).toBe("menubar");
    expect(bar.getAttribute("aria-label")).toBe("Diagram menu");
    expect([...bar.querySelectorAll(".ac-menubar-item")].map((button) => button.getAttribute("role"))).toEqual(["menuitem", "menuitem", "menuitem"]);
    expect([...bar.querySelectorAll(".ac-menubar-item")].map((button) => button.textContent?.trim())).toEqual(["Diagram", "View", "Tools"]);
    expect(target.querySelector(".ac-module-header")!.querySelectorAll("button")).toHaveLength(1);
    expect(target.querySelector(".ac-module-header .ac-actions")).toBeNull();
  });

  it("opens each menu under its button, listing what it holds, and marks the open one", async () => {
    const { target } = await setup();
    const diagram = target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!;
    expect([diagram.getAttribute("aria-haspopup"), diagram.getAttribute("aria-expanded")]).toEqual(["menu", "false"]);
    click(diagram);
    expect(menus.at(-1)!.titles).toEqual(["Export…", "Copy image", "Copy SVG", "-", "Delete diagram…"]);
    expect(menus.at(-1)!.position).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    expect(diagram.getAttribute("aria-expanded")).toBe("true");
    menus.at(-1)!.hide();
    flushSync();
    expect(diagram.getAttribute("aria-expanded")).toBe("false");
    click(target.querySelector<HTMLButtonElement>(".ac-menu-tools")!);
    expect(menus.at(-1)!.titles).toEqual(["Validate", "Format"]);
  });

  it("does not open a menu again from the click that follows closing it with the mouse", async () => {
    const { target } = await setup();
    const diagram = target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!;
    click(diagram);
    const shown = menus.length;
    menus.at(-1)!.hide(); // Obsidian hides the menu as the button goes down...
    flushSync();
    diagram.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); // ...and then the click arrives
    flushSync();
    expect(menus).toHaveLength(shown);
    expect(diagram.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the delete entry as a warning, with icons on the entries", async () => {
    const { target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!);
    const [exportItem, imageItem, svgItem, , deleteItem] = menus.at(-1)!.items;
    expect([exportItem.icon, exportItem.warning]).toEqual(["download", false]);
    expect([imageItem.icon, svgItem.icon]).toEqual(["image", "code"]);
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
    const [first, second, third] = [...target.querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];
    first.focus();
    const press = (key: string) => target.querySelector(".ac-menubar")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    press("ArrowRight");
    expect(document.activeElement).toBe(second);
    press("ArrowRight");
    expect(document.activeElement).toBe(third);
    press("ArrowRight");
    expect(document.activeElement).toBe(first);
    press("ArrowLeft");
    expect(document.activeElement).toBe(third);
    press("Tab");
    expect(document.activeElement).toBe(third);
    press("Home");
    expect(document.activeElement).toBe(first);
    press("End");
    expect(document.activeElement).toBe(third);
  });

  it("makes one menu button a Tab stop, the one in focus, and opens a menu with the down arrow", async () => {
    const { target } = await setup();
    const [first, second, third] = [...target.querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];
    expect([first, second, third].map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    second.focus();
    flushSync();
    expect([first, second, third].map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    target.querySelector(".ac-menubar")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    flushSync();
    expect(menus.at(-1)!.titles).toEqual(["Editor beside diagram", "Editor below diagram"]);
    expect(second.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps the status beside the menubar, not inside it", async () => {
    const { target, request } = await setup("flow.dot", "digraph {\n}\n");
    request.mockImplementation(() => new Promise(() => {}));
    choose(target, "tools", "Validate");
    await vi.waitFor(() => expect(target.querySelector(".ac-menubar-status")).not.toBeNull());
    expect(target.querySelector(".ac-menubar .ac-menubar-status")).toBeNull();
    expect(target.querySelector(".ac-menubar-row > .ac-menubar-status")).not.toBeNull();
  });

  describe("View menu", () => {
    const editorGrid = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-editor")!;
    const view = (target: HTMLElement) => {
      click(target.querySelector<HTMLButtonElement>(".ac-menu-view")!);
      return menus.at(-1)!;
    };

    it("offers the two layouts, with a tick on the one in use", async () => {
      const { target } = await setup();
      const menu = view(target);
      expect(menu.titles).toEqual(["Editor beside diagram", "Editor below diagram"]);
      expect(menu.items.map((item) => item.checked)).toEqual([true, false]);
    });

    it("puts the editor beside the diagram by default, source first", async () => {
      const { target } = await setup();
      expect(editorGrid(target).classList.contains("is-below")).toBe(false);
      expect([...editorGrid(target).children].map((child) => child.className.split(" ")[0])).toEqual(["ac-source", "ac-diagram-divider", "ac-diagram-preview"]);
    });

    it("moves the editor below the diagram, saves the choice and moves the tick, without remounting the editor", async () => {
      const { target, plugin } = await setup();
      const source = target.querySelector(".ac-source")!;
      view(target).choose("Editor below diagram");
      flushSync();
      expect(editorGrid(target).classList.contains("is-below")).toBe(true);
      expect(plugin.settings.diagramEditorLayout).toBe("below");
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
      expect(target.querySelector(".ac-source")).toBe(source);
      expect(view(target).items.map((item) => item.checked)).toEqual([false, true]);
    });

    it("moves it back beside the diagram", async () => {
      const { target, plugin } = await setup("flow.puml", "@startuml\n@enduml\n", "below");
      expect(editorGrid(target).classList.contains("is-below")).toBe(true);
      view(target).choose("Editor beside diagram");
      flushSync();
      expect(editorGrid(target).classList.contains("is-below")).toBe(false);
      expect(plugin.settings.diagramEditorLayout).toBe("beside");
    });

    it("does not save again when the layout in use is chosen", async () => {
      const { target, plugin } = await setup();
      view(target).choose("Editor beside diagram");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("opens a diagram in the saved layout", async () => {
      const { target } = await setup("flow.puml", "@startuml\n@enduml\n", "below");
      expect(editorGrid(target).classList.contains("is-below")).toBe(true);
      expect(view(target).items.map((item) => item.checked)).toEqual([false, true]);
    });
  });

  describe("resizing the editor", () => {
    const grid = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-editor")!;
    const divider = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-divider")!;
    const sizes = (target: HTMLElement) => grid(target).getAttribute("style");
    /** jsdom does no layout, so the editor area is given a size: 800 wide and 400 high at (100, 50). */
    const area = (target: HTMLElement) =>
      (grid(target).getBoundingClientRect = () => ({ left: 100, top: 50, width: 800, height: 400, right: 900, bottom: 450, x: 100, y: 50, toJSON() {} }) as DOMRect);
    const pointer = (el: Element, type: string, x = 0, y = 0) => {
      el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientX: x, clientY: y, button: 0, pointerId: 1 }));
      flushSync();
    };
    const key = (el: Element, name: string) => {
      const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      flushSync();
      return event;
    };

    it("has a divider between the source and the diagram, as a splitter that says how it can be used", async () => {
      const { target } = await setup();
      const bar = divider(target);
      expect([...grid(target).children].indexOf(bar)).toBe(1);
      expect(bar.getAttribute("role")).toBe("separator");
      expect(bar.getAttribute("aria-label")).toBe("Resize the editor");
      expect(bar.getAttribute("aria-orientation")).toBe("vertical");
      expect(bar.getAttribute("tabindex")).toBe("0");
      expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemin"), bar.getAttribute("aria-valuemax")]).toEqual(["50", "15", "85"]);
    });

    it("starts at the saved share for the layout in use", async () => {
      const { target } = await setup("flow.puml", "@startuml\n@enduml\n", "beside", { beside: 0.3, below: 0.7 });
      expect(sizes(target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
      expect(divider(target).getAttribute("aria-valuenow")).toBe("30");
      const below = await setup("flow.puml", "@startuml\n@enduml\n", "below", { beside: 0.3, below: 0.7 });
      expect(sizes(below.target)).toBe("--ac-source-fr: 0.7fr; --ac-preview-fr: 0.3fr;");
      expect(divider(below.target).getAttribute("aria-orientation")).toBe("horizontal");
    });

    it("follows the pointer while it is dragged, and saves the size when it is let go", async () => {
      const { target, plugin } = await setup();
      area(target);
      pointer(divider(target), "pointerdown", 500, 0);
      expect(grid(target).classList.contains("is-resizing")).toBe(true);
      pointer(divider(target), "pointermove", 340, 0);
      expect(sizes(target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
      pointer(divider(target), "pointerup");
      expect(grid(target).classList.contains("is-resizing")).toBe(false);
      expect(plugin.settings.diagramEditorSplit).toEqual({ beside: 0.3, below: 0.5 });
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("does not save when a click on the divider did not move it", async () => {
      const { target, plugin } = await setup();
      area(target);
      pointer(divider(target), "pointerdown", 500, 0);
      pointer(divider(target), "pointerup");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("says so when the settings cannot be saved, instead of failing silently", async () => {
      const { target, plugin } = await setup();
      area(target);
      plugin.saveSettings.mockRejectedValueOnce(new Error("disk full"));
      pointer(divider(target), "pointerdown", 500, 0);
      pointer(divider(target), "pointermove", 340, 0);
      pointer(divider(target), "pointerup");
      await vi.waitFor(() => expect(notices).toContain("Could not save the setting: disk full"));
    });

    it("ignores the pointer moving over the divider when it is not held, and a button other than the main one", async () => {
      const { target, plugin } = await setup();
      area(target);
      pointer(divider(target), "pointermove", 340, 0);
      expect(divider(target).getAttribute("aria-valuenow")).toBe("50");
      divider(target).dispatchEvent(Object.assign(new Event("pointerdown", { bubbles: true, cancelable: true }), { clientX: 500, clientY: 0, button: 2, pointerId: 1 }));
      flushSync();
      pointer(divider(target), "pointermove", 340, 0);
      expect(divider(target).getAttribute("aria-valuenow")).toBe("50");
      pointer(divider(target), "pointerup");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("never goes past its limits when dragged to the edge", async () => {
      const { target } = await setup();
      area(target);
      pointer(divider(target), "pointerdown", 500, 0);
      pointer(divider(target), "pointermove", -9999, 0);
      expect(divider(target).getAttribute("aria-valuenow")).toBe("15");
      pointer(divider(target), "pointermove", 9999, 0);
      expect(divider(target).getAttribute("aria-valuenow")).toBe("85");
      pointer(divider(target), "pointerup");
    });

    it("below, is dragged up and down, and the source is the lower part", async () => {
      const { target, plugin } = await setup("flow.puml", "@startuml\n@enduml\n", "below");
      area(target);
      pointer(divider(target), "pointerdown", 0, 250);
      pointer(divider(target), "pointermove", 0, 330);
      expect(sizes(target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
      pointer(divider(target), "pointerup");
      expect(plugin.settings.diagramEditorSplit).toEqual({ beside: 0.5, below: 0.3 });
    });

    it("moves with the arrow keys that point its way, saving each, and leaves other keys alone", async () => {
      const { target, plugin } = await setup();
      expect(key(divider(target), "ArrowRight").defaultPrevented).toBe(true);
      expect(divider(target).getAttribute("aria-valuenow")).toBe("52");
      key(divider(target), "ArrowLeft");
      key(divider(target), "ArrowLeft");
      expect(divider(target).getAttribute("aria-valuenow")).toBe("48");
      expect(plugin.saveSettings).toHaveBeenCalledTimes(3);
      expect(key(divider(target), "ArrowUp").defaultPrevented).toBe(false);
      expect(key(divider(target), "a").defaultPrevented).toBe(false);
      key(divider(target), "Home");
      expect(divider(target).getAttribute("aria-valuenow")).toBe("15");
      key(divider(target), "End");
      expect(divider(target).getAttribute("aria-valuenow")).toBe("85");
    });

    it("does not save when a key changes nothing", async () => {
      const { target, plugin } = await setup();
      key(divider(target), "End");
      plugin.saveSettings.mockClear();
      key(divider(target), "End");
      key(divider(target), "ArrowRight");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("goes back to the middle on a double-click, but only saves when it moved", async () => {
      const { target, plugin } = await setup("flow.puml", "@startuml\n@enduml\n", "beside", { beside: 0.3 });
      divider(target).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      flushSync();
      expect(divider(target).getAttribute("aria-valuenow")).toBe("50");
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
      divider(target).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("keeps a share for each layout, so switching does not change the other's", async () => {
      const { target, plugin } = await setup("flow.puml", "@startuml\n@enduml\n", "beside", { beside: 0.3, below: 0.7 });
      click(target.querySelector<HTMLButtonElement>(".ac-menu-view")!);
      menus.at(-1)!.choose("Editor below diagram");
      flushSync();
      expect(divider(target).getAttribute("aria-valuenow")).toBe("70");
      key(divider(target), "ArrowUp");
      expect(plugin.settings.diagramEditorSplit).toEqual({ beside: 0.3, below: 0.72 });
    });

    it("does not recreate the source or the diagram when resized", async () => {
      const { target } = await setup();
      const source = target.querySelector(".ac-source");
      const preview = target.querySelector(".ac-diagram-preview");
      key(divider(target), "ArrowRight");
      expect(target.querySelector(".ac-source")).toBe(source);
      expect(target.querySelector(".ac-diagram-preview")).toBe(preview);
    });
  });
});
