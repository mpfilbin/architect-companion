// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { EditorView } from "@codemirror/view";
import { BLANK_STARTER_ID, DIAGRAM_STARTERS } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
import DiagramsModule from "../../../src/ui/diagrams/DiagramsModule.svelte";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(item: string | null, enabled = false, settings = { enabled, url: "https://kroki.io" }, seeds: Record<string, string> = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/old.puml", "@startuml\n@enduml\n");
  await env.vault.seed("P/diagrams/new-flow.mmd", "graph TD\n");
  for (const [path, text] of Object.entries(seeds)) await env.vault.seed(path, text);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const plugin = { kroki: new KrokiClient(() => settings, vi.fn()), openSettings: vi.fn(), settings: { diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  const target = render(DiagramsModule, { host, project, item, onroute });
  return { env, target, onroute };
}

describe("DiagramsModule", () => {
  it("lists diagrams newest first and shows the Kroki-off empty state", async () => {
    const { target, onroute } = await setup(null);
    const rows = [...target.querySelectorAll(".ac-diagram-row")].map((r) => r.textContent);
    expect(rows[0]).toContain("New Flow");
    expect(rows[0]).toContain("Mermaid");
    expect(rows[1]).toContain("PlantUML");
    expect(target.textContent).toContain("No diagram open");
    expect(target.textContent).toContain("Mermaid renders here. Other diagram types render through Kroki, which is off; enable it in settings.");
    click(target.querySelectorAll<HTMLButtonElement>(".ac-diagram-row")[1]);
    expect(onroute).toHaveBeenCalledWith("old.puml");
  });

  it("marks the module so the editor and preview can fill it", async () => {
    const { target } = await setup(null);
    expect(target.querySelector(".ac-split.ac-diagrams > .ac-diagram-main")).not.toBeNull();
  });

  it("uses the app's empty-state text when Kroki is on", async () => {
    const { target } = await setup(null, true);
    expect(target.textContent).toContain("Text diagrams render through Kroki. The source file in the project folder is what you keep.");
  });

  it("updates the empty-state text when Kroki is turned on and the window regains focus", async () => {
    const settings = { enabled: false, url: "https://kroki.io" };
    const { target } = await setup(null, false, settings);
    expect(target.textContent).toContain("which is off; enable it in settings.");
    settings.enabled = true;
    window.dispatchEvent(new Event("focus"));
    flushSync();
    expect(target.textContent).toContain("Text diagrams render through Kroki. The source file in the project folder is what you keep.");
  });

  it("collapses and expands the list", async () => {
    const { target } = await setup(null);
    click(target.querySelector<HTMLButtonElement>("[aria-label='Collapse diagram list']")!);
    expect(target.querySelector(".ac-diagram-row")).toBeNull();
    click(target.querySelector<HTMLButtonElement>("[aria-label='Expand diagram list']")!);
    expect(target.querySelector(".ac-diagram-row")).not.toBeNull();
  });

  it("creates a diagram from a starter and opens it", async () => {
    const { env, target, onroute } = await setup(null);
    click(target.querySelector<HTMLButtonElement>(".ac-new-diagram")!);
    settingNamed("Name").texts[0].change("Checkout flow");
    const starter = DIAGRAM_STARTERS[0];
    settingNamed("Starter").dropdowns[0].change(starter.id);
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalled());
    const fileName = onroute.mock.calls.at(-1)![0] as string;
    expect(env.vault.text(`P/diagrams/${fileName}`)).toBe(starter.source.endsWith("\n") ? starter.source : `${starter.source}\n`);
  });

  it("creates a blank diagram in the chosen syntax", async () => {
    const { env, target, onroute } = await setup(null);
    click(target.querySelector<HTMLButtonElement>(".ac-new-diagram")!);
    settingNamed("Name").texts[0].change("Payment flow");
    settingNamed("Syntax").dropdowns[0].change("mermaid");
    settingNamed("Starter").dropdowns[0].change(BLANK_STARTER_ID);
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("payment-flow.mmd"));
    expect(env.vault.text("P/diagrams/payment-flow.mmd")).toBe("flowchart LR\n");
  });

  it("opens an item in the editor, and reports a missing one", async () => {
    const open = await setup("old.puml");
    await vi.waitFor(() => expect(open.target.querySelector(".ac-source .cm-content")).not.toBeNull());
    const missing = await setup("gone.puml");
    await vi.waitFor(() => expect(missing.target.querySelector(".ac-warning")?.textContent).toBe("That diagram no longer exists"));
  });

  it("opens the New diagram modal when routed with item \"\"", async () => {
    const { onroute } = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New diagram"));
    expect(onroute).toHaveBeenCalledWith(null);
  });
});

describe("DiagramsModule folders", () => {
  function drag(el: Element, type: string): void {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    flushSync();
  }
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`)!;
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")].find((r) => r.textContent?.includes(title))!;

  async function newFolder(target: HTMLElement, name: string): Promise<void> {
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    settingNamed("Name").texts[0].change(name);
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, name)).not.toBeNull());
  }

  it("creates a folder, then a diagram inside it from the folder's + button", async () => {
    const { env, target, onroute } = await setup(null);
    await newFolder(target, "Payments");
    expect(env.vault.getFolderByPath("P/diagrams/Payments")).not.toBeNull();
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New diagram in Payments']")!);
    expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("Payments");
    settingNamed("Name").texts[0].change("Refunds");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Payments/refunds.puml"));
    expect(env.vault.text("P/diagrams/Payments/refunds.puml")).toBeDefined();
    expect(folder(target, "Payments").textContent).toContain("Refunds");
  });

  it("moves a dragged diagram into a folder without touching the route", async () => {
    const { env, target, onroute } = await setup(null);
    await newFolder(target, "Payments");
    drag(row(target, "Old"), "dragstart");
    drag(folder(target, "Payments"), "drop");
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/Payments/old.puml")).toBe("@startuml\n@enduml\n"));
    await vi.waitFor(() => expect(folder(target, "Payments").textContent).toContain("Old"));
    expect(onroute).not.toHaveBeenCalled();
  });

  it("moves the open diagram with its latest edit, and routes to the new path", async () => {
    const { env, target, onroute } = await setup("old.puml");
    await newFolder(target, "Payments");
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-editor")!)!;
    view.dispatch({ changes: { from: 0, insert: "' edited\n" } });
    drag(row(target, "Old"), "dragstart");
    drag(folder(target, "Payments"), "drop");
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Payments/old.puml"));
    expect(env.vault.text("P/diagrams/Payments/old.puml")).toBe("' edited\n@startuml\n@enduml\n");
    expect(env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    expect(notices).toEqual([]);
  });

  it("puts the open diagram back, with a reason, when it can't be moved", async () => {
    const { env, target, onroute } = await setup("old.puml");
    await env.vault.seed("P/diagrams/Payments/old.puml", "taken\n");
    await newFolder(target, "Other");
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    // The seeded copy in Payments is also titled "Old": drag the top-level one.
    drag(target.querySelector(".ac-diagram-list > .ac-diagram-row[draggable]:last-of-type")!, "dragstart");
    drag(folder(target, "Payments"), "drop");
    await vi.waitFor(() => expect(notices).toContain("That folder already has a file named old.puml"));
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    expect(env.vault.text("P/diagrams/old.puml")).toBe("@startuml\n@enduml\n");
    expect(onroute).not.toHaveBeenCalled();
  });
});

describe("DiagramsModule icons and folder renaming", () => {
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  const seeds = { "P/diagrams/Payments/in.puml": "@startuml\n@enduml\n", "P/diagrams/Payments/Refunds/deep.mmd": "graph TD\n" };
  const dialog = () => settingNamed("Name");
  async function rename(target: HTMLElement, label: string, name: string): Promise<void> {
    resetObsidianStandIn();
    click(target.querySelector(`[aria-label='Rename ${label}']`)!);
    dialog().texts[0].change(name);
    await settingNamed("Rename").buttons[0].click();
  }

  it("shows a diagram icon before each diagram and a folder icon before each folder", async () => {
    const { target } = await setup(null, false, undefined, seeds);
    const icons = (el: Element | null) => [...(el?.querySelectorAll("[data-icon]") ?? [])].map((i) => i.getAttribute("data-icon"));
    for (const row of target.querySelectorAll(".ac-diagram-row")) expect(icons(row.querySelector(".ac-item-icon"))[0]).toBe("workflow");
    expect(icons(folder(target, "Payments")!.querySelector(".ac-folder-icon"))).toEqual(["folder-open"]);
  });

  it("opens a dialog on the folder's own name, which renames the folder and everything in it", async () => {
    const { env, target, onroute } = await setup(null, false, undefined, seeds);
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename Payments']")!);
    expect(modals[0].titleEl.textContent).toBe("Rename Payments");
    expect(dialog().texts[0].getValue()).toBe("Payments");
    dialog().texts[0].change("Billing");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "Billing")).not.toBeNull());
    expect(folder(target, "Payments")).toBeNull();
    expect(env.vault.text("P/diagrams/Billing/in.puml")).toBe("@startuml\n@enduml\n");
    expect(env.vault.text("P/diagrams/Billing/Refunds/deep.mmd")).toBe("graph TD\n");
    expect(env.vault.text("P/diagrams/Payments/in.puml")).toBeUndefined();
    expect(folder(target, "Billing")!.textContent).toContain("Refunds");
    expect(modals[0].isOpen).toBe(false);
    expect(onroute).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("renames a nested folder by its own name only", async () => {
    const { env, target } = await setup(null, false, undefined, seeds);
    await rename(target, "Payments / Refunds", "Returns");
    await vi.waitFor(() => expect(folder(target, "Payments / Returns")).not.toBeNull());
    expect(env.vault.text("P/diagrams/Payments/Returns/deep.mmd")).toBe("graph TD\n");
  });

  it("keeps the open diagram open: it follows its folder to the new name", async () => {
    const { env, target, onroute } = await setup("Payments/in.puml", false, undefined, seeds);
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-editor")!)!;
    view.dispatch({ changes: { from: 0, insert: "' edited\n" } });
    await rename(target, "Payments", "Billing");
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Billing/in.puml"));
    expect(env.vault.text("P/diagrams/Billing/in.puml")).toBe("' edited\n@startuml\n@enduml\n");
    expect(env.vault.text("P/diagrams/Payments/in.puml")).toBeUndefined();
    expect(notices).toEqual([]);
  });

  it("does not disturb a diagram that is open outside the folder", async () => {
    const { target, onroute } = await setup("old.puml", false, undefined, seeds);
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    await rename(target, "Payments", "Billing");
    await vi.waitFor(() => expect(folder(target, "Billing")).not.toBeNull());
    expect(onroute).not.toHaveBeenCalled();
    expect(target.querySelector(".ac-source .cm-content")).not.toBeNull();
  });

  it("keeps a folder that was closed closed under its new name, with its closed subfolders", async () => {
    const { target } = await setup(null, false, undefined, seeds);
    click(folder(target, "Payments")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
    expect(folder(target, "Payments")!.querySelector(".ac-folder-toggle")!.getAttribute("aria-expanded")).toBe("false");
    await rename(target, "Payments", "Billing");
    await vi.waitFor(() => expect(folder(target, "Billing")).not.toBeNull());
    expect(folder(target, "Billing")!.querySelector(".ac-folder-toggle")!.getAttribute("aria-expanded")).toBe("false");
    expect(folder(target, "Billing")!.querySelector(".ac-folder-icon [data-icon]")!.getAttribute("data-icon")).toBe("folder");
  });

  it("keeps the dialog open and says why when the name is taken, leaving everything where it is", async () => {
    const { env, target } = await setup(null, false, undefined, { ...seeds, "P/diagrams/Billing/x.mmd": "x" });
    await rename(target, "Payments", "billing");
    await vi.waitFor(() => expect(notices).toContain('"billing" already exists there'));
    expect(modals[0].isOpen).toBe(true);
    expect(env.vault.text("P/diagrams/Payments/in.puml")).toBe("@startuml\n@enduml\n");
    expect(folder(target, "Payments")).not.toBeNull();
  });

  it("puts the open diagram back when the rename fails", async () => {
    const { target, onroute } = await setup("Payments/in.puml", false, undefined, { ...seeds, "P/diagrams/Billing/x.mmd": "x" });
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    await rename(target, "Payments", "Billing");
    await vi.waitFor(() => expect(notices).toContain('"Billing" already exists there'));
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    expect(onroute).not.toHaveBeenCalled();
  });

  it("closes without changing anything when the name is left as it is", async () => {
    const { env, target } = await setup(null, false, undefined, seeds);
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename Payments']")!);
    await settingNamed("Rename").buttons[0].click();
    expect(modals[0].isOpen).toBe(false);
    expect(notices).toEqual([]);
    expect(env.vault.text("P/diagrams/Payments/in.puml")).toBe("@startuml\n@enduml\n");
  });

  it("marks the name red for one a folder cannot have, and keeps Enter working as Rename", async () => {
    const { env, target } = await setup(null, false, undefined, seeds);
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename Payments']")!);
    const input = dialog().texts[0].inputEl as HTMLInputElement;
    expect(input.classList.contains("ac-invalid")).toBe(false);
    for (const bad of ["", "a/b", ".hidden", "trailing."]) {
      dialog().texts[0].change(bad);
      expect(input.classList.contains("ac-invalid"), JSON.stringify(bad)).toBe(true);
    }
    dialog().texts[0].change("Billing");
    expect(input.classList.contains("ac-invalid")).toBe(false);
    modals[0].scope.press("Enter", { target: input });
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/Billing/in.puml")).toBeDefined());
  });
});

describe("DiagramsModule renaming and deleting from the list", () => {
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")].find((r) => r.textContent?.includes(title))!;
  const seeds = { "P/diagrams/Payments/in.puml": "@startuml\n@enduml\n", "P/diagrams/Payments/Refunds/deep.mmd": "graph TD\n", "P/diagrams/Payments2/keep.mmd": "graph TD\n" };
  /** Right-clicks `el` and chooses an entry of the menu that opens. */
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    menus.at(-1)!.choose(entry);
    flushSync();
  }
  const editorShown = (target: HTMLElement) => target.querySelector(".ac-source .cm-content") !== null;

  it("renames a diagram from its right-click menu, keeping its type and folder", async () => {
    const { env, target, onroute } = await setup(null);
    choose(row(target, "Old"), "Rename…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Rename diagram");
    expect(settingNamed("Name").texts[0].getValue()).toBe("Old");
    settingNamed("Name").texts[0].change("Checkout Flow");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/checkout-flow.puml")).toBe("@startuml\n@enduml\n"));
    expect(env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    await vi.waitFor(() => expect(row(target, "Checkout Flow")).toBeDefined());
    expect(modals.at(-1)!.isOpen).toBe(false);
    expect(onroute).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("keeps the dialog open, with a reason, when the name is taken or blank", async () => {
    const { env, target } = await setup(null, false, undefined, { "P/diagrams/taken.puml": "x" });
    choose(row(target, "Old"), "Rename…");
    const input = settingNamed("Name").texts[0];
    input.change("Taken");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("A diagram named taken.puml already exists in that folder"));
    expect(modals.at(-1)!.isOpen).toBe(true);
    input.change("  ");
    expect((input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(true);
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("Diagram name is required"));
    expect(env.vault.text("P/diagrams/old.puml")).toBe("@startuml\n@enduml\n");
  });

  it("keeps the open diagram open and its latest edit when it is renamed: it follows to the new path", async () => {
    const { env, target, onroute } = await setup("old.puml");
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-editor")!)!;
    view.dispatch({ changes: { from: 0, insert: "' edited\n" } });
    choose(row(target, "Old"), "Rename…");
    settingNamed("Name").texts[0].change("Checkout");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("checkout.puml"));
    expect(env.vault.text("P/diagrams/checkout.puml")).toBe("' edited\n@startuml\n@enduml\n");
    expect(env.vault.text("P/diagrams/old.puml")).toBeUndefined();
  });

  it("puts the open diagram back when the rename fails, and when the name is unchanged", async () => {
    const { target, onroute } = await setup("old.puml", false, undefined, { "P/diagrams/taken.puml": "x" });
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    choose(row(target, "Old"), "Rename…");
    settingNamed("Name").texts[0].change("Taken");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("A diagram named taken.puml already exists in that folder"));
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    expect(onroute).not.toHaveBeenCalled();
    resetObsidianStandIn();
    choose(row(target, "Old"), "Rename…");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.isOpen).toBe(false));
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    expect(onroute).not.toHaveBeenCalled();
  });

  it("deletes a diagram after asking, and leaves the open one alone", async () => {
    const { env, target, onroute } = await setup("new-flow.mmd");
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    choose(row(target, "Old"), "Delete diagram…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this diagram?");
    expect(modals.at(-1)!.contentEl.textContent).toContain('"Old" will be removed from the project folder.');
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/old.puml")).toBeUndefined());
    await vi.waitFor(() => expect(row(target, "Old")).toBeUndefined());
    expect(env.vault.text("P/diagrams/new-flow.mmd")).toBe("graph TD\n");
    expect(onroute).not.toHaveBeenCalled();
    expect(editorShown(target)).toBe(true);
  });

  it("deletes nothing when the question is cancelled", async () => {
    const { env, target } = await setup(null);
    choose(row(target, "Old"), "Delete diagram…");
    await settingNamed("Delete").buttons[0].click();
    expect(env.vault.text("P/diagrams/old.puml")).toBe("@startuml\n@enduml\n");
    expect(row(target, "Old")).toBeDefined();
  });

  it("closes the open diagram when it is the one deleted, without saving it back", async () => {
    const { env, target, onroute } = await setup("old.puml");
    await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-editor")!)!;
    view.dispatch({ changes: { from: 0, insert: "' edited\n" } });
    choose(row(target, "Old"), "Delete diagram…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
    expect(env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    expect(notices).toEqual([]);
  });

  it("deletes a folder with everything in it after saying how much that is, and nothing outside it", async () => {
    const { env, target, onroute } = await setup(null, false, undefined, seeds);
    choose(folder(target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete Payments?");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 diagrams, and any folders inside it, will be deleted too.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "Payments")).toBeNull());
    expect(env.vault.getFolderByPath("P/diagrams/Payments")).toBeNull();
    expect(env.vault.text("P/diagrams/Payments/Refunds/deep.mmd")).toBeUndefined();
    expect(env.vault.text("P/diagrams/Payments2/keep.mmd")).toBe("graph TD\n");
    expect(env.vault.text("P/diagrams/old.puml")).toBe("@startuml\n@enduml\n");
    expect(folder(target, "Payments2")).not.toBeNull();
    expect(onroute).not.toHaveBeenCalled();
  });

  it("deletes a nested folder only, and says so for an empty one and for one diagram", async () => {
    const { env, target } = await setup(null, false, undefined, { ...seeds, "P/diagrams/Empty/.keep": "" });
    await env.vault.createFolder("P/diagrams/Blank");
    resetObsidianStandIn();
    choose(folder(target, "Payments / Refunds")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 diagram, and any folders inside it, will be deleted too.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "Payments / Refunds")).toBeNull());
    expect(folder(target, "Payments")).not.toBeNull();
    expect(env.vault.text("P/diagrams/Payments/in.puml")).toBe("@startuml\n@enduml\n");
    choose(folder(target, "Blank")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("It is empty.");
  });

  it("closes the open diagram when its folder is deleted, and leaves one outside the folder open", async () => {
    const inside = await setup("Payments/Refunds/deep.mmd", false, undefined, seeds);
    await vi.waitFor(() => expect(editorShown(inside.target)).toBe(true));
    choose(folder(inside.target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(inside.onroute).toHaveBeenCalledWith(null));
    expect(inside.env.vault.text("P/diagrams/Payments/Refunds/deep.mmd")).toBeUndefined();
    expect(notices).toEqual([]);

    const outside = await setup("old.puml", false, undefined, seeds);
    await vi.waitFor(() => expect(editorShown(outside.target)).toBe(true));
    choose(folder(outside.target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(outside.target, "Payments")).toBeNull());
    expect(outside.onroute).not.toHaveBeenCalled();
    expect(editorShown(outside.target)).toBe(true);
  });

  it("forgets that a deleted folder was closed, so a new folder of the same name starts open", async () => {
    const { target } = await setup(null, false, undefined, seeds);
    click(folder(target, "Payments")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
    choose(folder(target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "Payments")).toBeNull());
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    settingNamed("Name").texts[0].change("Payments");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "Payments")).not.toBeNull());
    expect(folder(target, "Payments")!.querySelector(".ac-folder-toggle")!.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("DiagramsModule rename left as it is, and folders with other files", () => {
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")].find((r) => r.textContent?.includes(title))!;
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    menus.at(-1)!.choose(entry);
    flushSync();
  }

  it("does not touch a file whose name is not a slug when Rename is pressed with the name as it was", async () => {
    const { env, target, onroute } = await setup(null, false, undefined, { "P/diagrams/My Flow.mmd": "graph TD\n" });
    choose(row(target, "My Flow"), "Rename…");
    expect(settingNamed("Name").texts[0].getValue()).toBe("My Flow");
    await settingNamed("Rename").buttons[0].click();
    expect(modals.at(-1)!.isOpen).toBe(false);
    expect(env.vault.text("P/diagrams/My Flow.mmd")).toBe("graph TD\n");
    expect(env.vault.text("P/diagrams/my-flow.mmd")).toBeUndefined();
    expect(onroute).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
  });

  it("leaves the open editor alone when the name is as it was", async () => {
    const { target, onroute } = await setup("My Flow.mmd", false, undefined, { "P/diagrams/My Flow.mmd": "graph TD\n" });
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    const editor = target.querySelector(".ac-source");
    choose(row(target, "My Flow"), "Rename…");
    settingNamed("Name").texts[0].change("  My Flow  ");
    await settingNamed("Rename").buttons[0].click();
    expect(modals.at(-1)!.isOpen).toBe(false);
    expect(target.querySelector(".ac-source")).toBe(editor);
    expect(onroute).not.toHaveBeenCalled();
  });

  it("says how many other files go with a folder, and still calls a truly empty one empty", async () => {
    const { target } = await setup(null, false, undefined, { "P/diagrams/Payments/in.puml": "@startuml\n@enduml\n", "P/diagrams/Payments/readme.txt": "x", "P/diagrams/Payments/pic.png": "x" });
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    settingNamed("Name").texts[0].change("Blank");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "Blank")).not.toBeNull());
    choose(folder(target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 diagram and 2 other files, and any folders inside it, will be deleted too.");
    choose(folder(target, "Blank")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("It is empty.");
  });
});

describe("DiagramsModule: choosing diagrams for the report", () => {
  const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")].find((r) => r.textContent?.includes(title))!;
  const marked = (target: HTMLElement, title: string) => row(target, title).querySelector(".ac-included-mark [data-icon='check']") !== null;
  function rightClick(el: Element): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
  }
  function choose(el: Element, entry: string): void {
    rightClick(el);
    menus.at(-1)!.choose(entry);
    flushSync();
  }

  it("marks every diagram as in the report until a choice is made, then takes one out and puts it back from its menu", async () => {
    const { env, target } = await setup(null);
    expect([marked(target, "Old"), marked(target, "New Flow")]).toEqual([true, true]);
    rightClick(row(target, "Old"));
    expect(menus.at(-1)!.items.map((item) => item.title)).toEqual(["Remove from report", "Rename…", "Delete diagram…"]);
    choose(row(target, "Old"), "Remove from report");
    await vi.waitFor(() => expect(marked(target, "Old")).toBe(false));
    expect(marked(target, "New Flow")).toBe(true);
    expect(JSON.parse(env.vault.text("P/architect.json")!).report).toEqual({ diagrams: ["new-flow.mmd"] });
    rightClick(row(target, "Old"));
    expect(menus.at(-1)!.items[0].title).toBe("Include in report");
    choose(row(target, "Old"), "Include in report");
    await vi.waitFor(() => expect(marked(target, "Old")).toBe(true));
    expect(JSON.parse(env.vault.text("P/architect.json")!).report.diagrams.sort()).toEqual(["new-flow.mmd", "old.puml"]);
  });

  it("marks only the diagrams on the saved list, and says so to screen readers", async () => {
    const { target } = await setup(null, false, undefined, { "P/architect.json": JSON.stringify({ schemaVersion: 1, name: "P", report: { diagrams: ["old.puml"] } }) });
    expect(marked(target, "Old")).toBe(true);
    expect(row(target, "Old").querySelector(".ac-visually-hidden")?.textContent?.trim()).toBe("In report:");
    expect(marked(target, "New Flow")).toBe(false);
    expect(row(target, "New Flow").querySelector(".ac-visually-hidden")).toBeNull();
  });
});
