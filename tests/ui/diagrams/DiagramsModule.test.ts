// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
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

async function setup(item: string | null, enabled = false, settings = { enabled, url: "https://kroki.io" }) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/old.puml", "@startuml\n@enduml\n");
  await env.vault.seed("P/diagrams/new-flow.mmd", "graph TD\n");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const plugin = { kroki: new KrokiClient(() => settings, vi.fn()), openSettings: vi.fn() };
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
