// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { EditorView } from "@codemirror/view";
import { BLANK_STARTER_ID, DIAGRAM_STARTERS } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import DiagramsModule from "../../../src/ui/diagrams/DiagramsModule.svelte";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(item: string | null, enabled = false, settings = { enabled, url: "https://kroki.io" }, seeds: Record<string, string> = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/old.puml", "@startuml\n@enduml\n");
  await env.vault.seed("P/diagrams/new-flow.mmd", "graph TD\n");
  for (const [path, text] of Object.entries(seeds)) await env.vault.seed(path, text);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const plugin = { kroki: new KrokiClient(() => settings, vi.fn()), openSettings: vi.fn(), settings: { diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  const target = render(DiagramsModule, { host, project, item, onroute }, realUiPorts(env, plugin));
  return { env, target, onroute };
}

type World = Awaited<ReturnType<typeof setup>>;

const rowOf = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")].find((r) => r.textContent?.includes(title))!;
const folderOf = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
const editorShown = (target: HTMLElement) => target.querySelector(".ac-source .cm-content") !== null;
const OLD = "@startuml\n@enduml\n";
const nameInput = () => settingNamed("Name").texts[0];

function drag(el: Element, type: string): void {
  el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  flushSync();
}
/** Right-clicks `el`, which opens its menu. */
function rightClick(el: Element): void {
  resetObsidianStandIn();
  el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
  flushSync();
}
/** Right-clicks `el` and chooses an entry of the menu that opens. */
function choose(el: Element, entry: string): void {
  rightClick(el);
  menus.at(-1)!.choose(entry);
  flushSync();
}
/** Creates a folder through the New folder dialog. */
async function newFolder(target: HTMLElement, name: string): Promise<void> {
  resetObsidianStandIn();
  click(target.querySelector("[aria-label='New folder']")!);
  nameInput().change(name);
  await settingNamed("Create").buttons[0].click();
  await vi.waitFor(() => expect(folderOf(target, name)).not.toBeNull());
}
/** Waits for the open diagram's editor, and types an edit into it. */
async function edit(target: HTMLElement): Promise<void> {
  await vi.waitFor(() => expect(editorShown(target)).toBe(true));
  const view = EditorView.findFromDOM(target.querySelector<HTMLElement>(".ac-source .cm-editor")!)!;
  view.dispatch({ changes: { from: 0, insert: "' edited\n" } });
}

describe("The diagrams module's list", () => {
  const rows = async () => [...(await setup(null)).target.querySelectorAll(".ac-diagram-row")].map((r) => r.textContent);

  it("lists the newest diagram first", async () => {
    expect((await rows())[0]).toContain("New Flow");
  });

  it("names a diagram's syntax", async () => {
    expect((await rows())[0]).toContain("Mermaid");
  });

  it("lists the older diagram after it", async () => {
    expect((await rows())[1]).toContain("PlantUML");
  });

  it("opens a diagram when its row is clicked", async () => {
    const { target, onroute } = await setup(null);
    click(target.querySelectorAll<HTMLButtonElement>(".ac-diagram-row")[1]);
    expect(onroute).toHaveBeenCalledWith("old.puml");
  });

  it("marks the module so the editor and preview can fill it", async () => {
    expect((await setup(null)).target.querySelector(".ac-split.ac-diagrams > .ac-diagram-main")).not.toBeNull();
  });

  describe("when no diagram is open", () => {
    it("says so", async () => {
      expect((await setup(null)).target.textContent).toContain("No diagram open");
    });

    it("says Kroki is off when it is", async () => {
      expect((await setup(null)).target.textContent).toContain("Mermaid renders here. Other diagram types render through Kroki, which is off; enable it in settings.");
    });

    it("uses the app's empty-state text when Kroki is on", async () => {
      expect((await setup(null, true)).target.textContent).toContain("Text diagrams render through Kroki. The source file in the project folder is what you keep.");
    });

    it("updates that text when Kroki is turned on and the window regains focus", async () => {
      const settings = { enabled: false, url: "https://kroki.io" };
      const { target } = await setup(null, false, settings);
      settings.enabled = true;
      window.dispatchEvent(new Event("focus"));
      flushSync();
      expect(target.textContent).toContain("Text diagrams render through Kroki. The source file in the project folder is what you keep.");
    });
  });

  describe("when collapsed", () => {
    it("hides the rows", async () => {
      const { target } = await setup(null);
      click(target.querySelector<HTMLButtonElement>("[aria-label='Collapse diagram list']")!);
      expect(target.querySelector(".ac-diagram-row")).toBeNull();
    });

    it("shows them again when expanded", async () => {
      const { target } = await setup(null);
      click(target.querySelector<HTMLButtonElement>("[aria-label='Collapse diagram list']")!);
      click(target.querySelector<HTMLButtonElement>("[aria-label='Expand diagram list']")!);
      expect(target.querySelector(".ac-diagram-row")).not.toBeNull();
    });
  });

  describe("when a diagram is created from a starter", () => {
    const starter = DIAGRAM_STARTERS[0];
    const created = async () => {
      const world = await setup(null);
      click(world.target.querySelector<HTMLButtonElement>(".ac-new-diagram")!);
      nameInput().change("Checkout flow");
      settingNamed("Starter").dropdowns[0].change(starter.id);
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("writes the starter's source", async () => {
      const { env, onroute } = await created();
      expect(env.vault.text(`P/diagrams/${onroute.mock.calls.at(-1)![0] as string}`)).toBe(starter.source.endsWith("\n") ? starter.source : `${starter.source}\n`);
    });

    it("opens it", async () => {
      expect((await created()).onroute).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a blank diagram is created in the chosen syntax", () => {
    const created = async () => {
      const world = await setup(null);
      click(world.target.querySelector<HTMLButtonElement>(".ac-new-diagram")!);
      nameInput().change("Payment flow");
      settingNamed("Syntax").dropdowns[0].change("mermaid");
      settingNamed("Starter").dropdowns[0].change(BLANK_STARTER_ID);
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("opens it under a name made from the title", async () => {
      expect((await created()).onroute).toHaveBeenCalledWith("payment-flow.mmd");
    });

    it("writes a blank flowchart", async () => {
      expect((await created()).env.vault.text("P/diagrams/payment-flow.mmd")).toBe("flowchart LR\n");
    });
  });

  describe("when opened on an item", () => {
    it("shows the editor", async () => {
      const { target } = await setup("old.puml");
      await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")).not.toBeNull());
    });

    it("reports a missing one", async () => {
      const { target } = await setup("gone.puml");
      await vi.waitFor(() => expect(target.querySelector(".ac-warning")?.textContent).toBe("That diagram no longer exists"));
    });
  });

  describe("when routed with an empty item", () => {
    it("opens the New diagram dialog", async () => {
      await setup("");
      await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New diagram"));
    });

    it("clears the route", async () => {
      const { onroute } = await setup("");
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
    });
  });
});

describe("The diagrams module's folders", () => {
  describe("when a folder is created, and a diagram made inside it", () => {
    const inside = async () => {
      const world = await setup(null);
      await newFolder(world.target, "Payments");
      resetObsidianStandIn();
      click(world.target.querySelector("[aria-label='New diagram in Payments']")!);
      return world;
    };
    const created = async () => {
      const world = await inside();
      nameInput().change("Refunds");
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("makes the folder in the project", async () => {
      const { env, target } = await setup(null);
      await newFolder(target, "Payments");
      expect(env.vault.getFolderByPath("P/diagrams/Payments")).not.toBeNull();
    });

    it("proposes that folder from its + button", async () => {
      await inside();
      expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("Payments");
    });

    it("opens the new diagram in it", async () => {
      expect((await created()).onroute).toHaveBeenCalledWith("Payments/refunds.puml");
    });

    it("writes its file in the folder", async () => {
      expect((await created()).env.vault.text("P/diagrams/Payments/refunds.puml")).toBeDefined();
    });

    it("lists it under the folder", async () => {
      const { target } = await created();
      expect(folderOf(target, "Payments")!.textContent).toContain("Refunds");
    });
  });

  describe("when a diagram is dragged into a folder", () => {
    const dropped = async () => {
      const world = await setup(null);
      await newFolder(world.target, "Payments");
      drag(rowOf(world.target, "Old"), "dragstart");
      drag(folderOf(world.target, "Payments")!, "drop");
      await vi.waitFor(() => expect(world.env.vault.text("P/diagrams/Payments/old.puml")).toBe(OLD));
      return world;
    };

    it("moves its file", async () => {
      expect((await dropped()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    });

    it("lists it under the folder", async () => {
      const { target } = await dropped();
      await vi.waitFor(() => expect(folderOf(target, "Payments")!.textContent).toContain("Old"));
    });

    it("leaves the route alone", async () => {
      expect((await dropped()).onroute).not.toHaveBeenCalled();
    });
  });

  describe("when the open diagram is dragged into a folder", () => {
    const moved = async () => {
      const world = await setup("old.puml");
      await newFolder(world.target, "Payments");
      await edit(world.target);
      drag(rowOf(world.target, "Old"), "dragstart");
      drag(folderOf(world.target, "Payments")!, "drop");
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("routes to the new path", async () => {
      expect((await moved()).onroute).toHaveBeenCalledWith("Payments/old.puml");
    });

    it("moves it with its latest edit", async () => {
      expect((await moved()).env.vault.text("P/diagrams/Payments/old.puml")).toBe("' edited\n@startuml\n@enduml\n");
    });

    it("leaves nothing at the old path", async () => {
      expect((await moved()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    });

    it("raises no notice", async () => {
      await moved();
      expect(notices).toEqual([]);
    });
  });

  describe("when the open diagram cannot be moved", () => {
    const failed = async () => {
      const world = await setup("old.puml");
      await world.env.vault.seed("P/diagrams/Payments/old.puml", "taken\n");
      await newFolder(world.target, "Other");
      await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      // The seeded copy in Payments is also titled "Old": drag the top-level one.
      drag(world.target.querySelector(".ac-diagram-list > .ac-diagram-row[draggable]:last-of-type")!, "dragstart");
      drag(folderOf(world.target, "Payments")!, "drop");
      await vi.waitFor(() => expect(notices).toContain("That folder already has a file named old.puml"));
      return world;
    };

    it("says why", async () => {
      await failed();
      expect(notices).toContain("That folder already has a file named old.puml");
    });

    it("puts the open diagram back", async () => {
      const { target } = await failed();
      await vi.waitFor(() => expect(editorShown(target)).toBe(true));
    });

    it("leaves its file where it was", async () => {
      expect((await failed()).env.vault.text("P/diagrams/old.puml")).toBe(OLD);
    });

    it("leaves the route alone", async () => {
      expect((await failed()).onroute).not.toHaveBeenCalled();
    });
  });
});

describe("The diagrams module's icons and folder renaming", () => {
  const seeds = { "P/diagrams/Payments/in.puml": OLD, "P/diagrams/Payments/Refunds/deep.mmd": "graph TD\n" };
  const withFolders = (item: string | null = null, extra: Record<string, string> = {}) => setup(item, false, undefined, { ...seeds, ...extra });
  const dataIcons = (el: Element | null) => [...(el?.querySelectorAll("[data-icon]") ?? [])].map((i) => i.getAttribute("data-icon"));
  async function rename(target: HTMLElement, label: string, name: string): Promise<void> {
    resetObsidianStandIn();
    click(target.querySelector(`[aria-label='Rename ${label}']`)!);
    nameInput().change(name);
    await settingNamed("Rename").buttons[0].click();
  }

  describe("the icons", () => {
    it("shows a diagram icon before each diagram", async () => {
      const { target } = await withFolders();
      expect([...target.querySelectorAll(".ac-diagram-row")].map((row) => dataIcons(row.querySelector(".ac-item-icon"))[0])).toEqual(["workflow", "workflow", "workflow", "workflow"]);
    });

    it("shows a folder icon before each folder", async () => {
      const { target } = await withFolders();
      expect(dataIcons(folderOf(target, "Payments")!.querySelector(".ac-folder-icon"))).toEqual(["folder-open"]);
    });
  });

  describe("when a folder's rename dialog opens", () => {
    const opened = async () => {
      const world = await withFolders();
      resetObsidianStandIn();
      click(world.target.querySelector("[aria-label='Rename Payments']")!);
      return world;
    };

    it("is titled for the folder", async () => {
      await opened();
      expect(modals[0].titleEl.textContent).toBe("Rename Payments");
    });

    it("starts on the folder's own name", async () => {
      await opened();
      expect(nameInput().getValue()).toBe("Payments");
    });

    describe("and the folder is renamed", () => {
      const renamed = async () => {
        const world = await opened();
        nameInput().change("Billing");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(folderOf(world.target, "Billing")).not.toBeNull());
        return world;
      };

      it("takes the new name", async () => {
        expect(folderOf((await renamed()).target, "Payments")).toBeNull();
      });

      it("moves what is in it", async () => {
        expect((await renamed()).env.vault.text("P/diagrams/Billing/in.puml")).toBe(OLD);
      });

      it("moves what is inside its subfolders", async () => {
        expect((await renamed()).env.vault.text("P/diagrams/Billing/Refunds/deep.mmd")).toBe("graph TD\n");
      });

      it("leaves nothing at the old path", async () => {
        expect((await renamed()).env.vault.text("P/diagrams/Payments/in.puml")).toBeUndefined();
      });

      it("lists the subfolder under it", async () => {
        expect(folderOf((await renamed()).target, "Billing")!.textContent).toContain("Refunds");
      });

      it("closes the dialog", async () => {
        await renamed();
        expect(modals[0].isOpen).toBe(false);
      });

      it("leaves the route alone", async () => {
        expect((await renamed()).onroute).not.toHaveBeenCalled();
      });

      it("raises no notice", async () => {
        await renamed();
        expect(notices).toEqual([]);
      });
    });
  });

  describe("when a nested folder is renamed", () => {
    const renamed = async () => {
      const world = await withFolders();
      await rename(world.target, "Payments / Refunds", "Returns");
      await vi.waitFor(() => expect(folderOf(world.target, "Payments / Returns")).not.toBeNull());
      return world;
    };

    it("changes only its own name", async () => {
      expect(folderOf((await renamed()).target, "Payments / Returns")).not.toBeNull();
    });

    it("moves its diagrams", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Payments/Returns/deep.mmd")).toBe("graph TD\n");
    });
  });

  describe("when the open diagram is in the folder", () => {
    const renamed = async () => {
      const world = await withFolders("Payments/in.puml");
      await edit(world.target);
      await rename(world.target, "Payments", "Billing");
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("follows its folder to the new name", async () => {
      expect((await renamed()).onroute).toHaveBeenCalledWith("Billing/in.puml");
    });

    it("keeps its latest edit", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Billing/in.puml")).toBe("' edited\n@startuml\n@enduml\n");
    });

    it("leaves nothing at the old path", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Payments/in.puml")).toBeUndefined();
    });

    it("raises no notice", async () => {
      await renamed();
      expect(notices).toEqual([]);
    });
  });

  describe("when the open diagram is outside the folder", () => {
    const renamed = async () => {
      const world = await withFolders("old.puml");
      await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      await rename(world.target, "Payments", "Billing");
      await vi.waitFor(() => expect(folderOf(world.target, "Billing")).not.toBeNull());
      return world;
    };

    it("leaves the route alone", async () => {
      expect((await renamed()).onroute).not.toHaveBeenCalled();
    });

    it("keeps its editor open", async () => {
      expect(editorShown((await renamed()).target)).toBe(true);
    });
  });

  describe("when the folder was closed", () => {
    const renamed = async () => {
      const world = await withFolders();
      click(folderOf(world.target, "Payments")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
      await rename(world.target, "Payments", "Billing");
      await vi.waitFor(() => expect(folderOf(world.target, "Billing")).not.toBeNull());
      return world;
    };

    it("stays closed under its new name", async () => {
      expect(folderOf((await renamed()).target, "Billing")!.querySelector(".ac-folder-toggle")!.getAttribute("aria-expanded")).toBe("false");
    });

    it("keeps its closed subfolders closed", async () => {
      expect(folderOf((await renamed()).target, "Billing")!.querySelector(".ac-folder-icon [data-icon]")!.getAttribute("data-icon")).toBe("folder");
    });
  });

  describe("when the name is taken", () => {
    const taken = async (item: string | null = null) => {
      const world = await withFolders(item, { "P/diagrams/Billing/x.mmd": "x" });
      if (item) await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      await rename(world.target, "Payments", "billing");
      await vi.waitFor(() => expect(notices).toContain('"billing" already exists there'));
      return world;
    };

    it("says why", async () => {
      await taken();
      expect(notices).toContain('"billing" already exists there');
    });

    it("keeps the dialog open", async () => {
      await taken();
      expect(modals[0].isOpen).toBe(true);
    });

    it("leaves everything where it is", async () => {
      expect((await taken()).env.vault.text("P/diagrams/Payments/in.puml")).toBe(OLD);
    });

    it("keeps the folder under its old name", async () => {
      expect(folderOf((await taken()).target, "Payments")).not.toBeNull();
    });

    describe("while a diagram in it is open", () => {
      it("puts the open diagram back", async () => {
        const { target } = await taken("Payments/in.puml");
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
      });

      it("leaves the route alone", async () => {
        const { target, onroute } = await taken("Payments/in.puml");
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
        expect(onroute).not.toHaveBeenCalled();
      });
    });
  });

  describe("when the name is left as it is", () => {
    const unchanged = async () => {
      const world = await withFolders();
      resetObsidianStandIn();
      click(world.target.querySelector("[aria-label='Rename Payments']")!);
      await settingNamed("Rename").buttons[0].click();
      return world;
    };

    it("closes the dialog", async () => {
      await unchanged();
      expect(modals[0].isOpen).toBe(false);
    });

    it("raises no notice", async () => {
      await unchanged();
      expect(notices).toEqual([]);
    });

    it("changes nothing", async () => {
      expect((await unchanged()).env.vault.text("P/diagrams/Payments/in.puml")).toBe(OLD);
    });
  });

  describe("the name box", () => {
    const opened = async () => {
      const world = await withFolders();
      resetObsidianStandIn();
      click(world.target.querySelector("[aria-label='Rename Payments']")!);
      return { ...world, input: nameInput().inputEl as HTMLInputElement };
    };

    it("is plain at first", async () => {
      expect((await opened()).input.classList.contains("ac-invalid")).toBe(false);
    });

    it.each([[""], ["a/b"], [".hidden"], ["trailing."]])("is marked red for %j, which a folder cannot be called", async (bad) => {
      const { input } = await opened();
      nameInput().change(bad);
      expect(input.classList.contains("ac-invalid")).toBe(true);
    });

    it("is plain again for a good name", async () => {
      const { input } = await opened();
      nameInput().change("a/b");
      nameInput().change("Billing");
      expect(input.classList.contains("ac-invalid")).toBe(false);
    });

    it("keeps Enter working as Rename", async () => {
      const { env, input } = await opened();
      nameInput().change("Billing");
      modals[0].scope.press("Enter", { target: input });
      await vi.waitFor(() => expect(env.vault.text("P/diagrams/Billing/in.puml")).toBeDefined());
    });
  });
});

describe("Renaming and deleting from the diagrams list", () => {
  const seeds = { "P/diagrams/Payments/in.puml": OLD, "P/diagrams/Payments/Refunds/deep.mmd": "graph TD\n", "P/diagrams/Payments2/keep.mmd": "graph TD\n" };
  const withFolders = (item: string | null = null) => setup(item, false, undefined, seeds);
  const header = (target: HTMLElement, name: string) => folderOf(target, name)!.querySelector(".ac-folder-header")!;

  describe("when a diagram is renamed from its menu", () => {
    const opened = async () => {
      const world = await setup(null);
      choose(rowOf(world.target, "Old"), "Rename…");
      return world;
    };
    const renamed = async () => {
      const world = await opened();
      nameInput().change("Checkout Flow");
      await settingNamed("Rename").buttons[0].click();
      await vi.waitFor(() => expect(world.env.vault.text("P/diagrams/checkout-flow.puml")).toBe(OLD));
      return world;
    };

    it("is titled Rename diagram", async () => {
      await opened();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Rename diagram");
    });

    it("starts on the diagram's title", async () => {
      await opened();
      expect(nameInput().getValue()).toBe("Old");
    });

    it("keeps its type and folder, writing the new name", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/checkout-flow.puml")).toBe(OLD);
    });

    it("leaves nothing at the old path", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    });

    it("lists it under the new name", async () => {
      const { target } = await renamed();
      await vi.waitFor(() => expect(rowOf(target, "Checkout Flow")).toBeDefined());
    });

    it("closes the dialog", async () => {
      await renamed();
      expect(modals.at(-1)!.isOpen).toBe(false);
    });

    it("leaves the route alone", async () => {
      expect((await renamed()).onroute).not.toHaveBeenCalled();
    });

    it("raises no notice", async () => {
      await renamed();
      expect(notices).toEqual([]);
    });
  });

  describe("when the new name is taken or blank", () => {
    const opened = async () => {
      const world = await setup(null, false, undefined, { "P/diagrams/taken.puml": "x" });
      choose(rowOf(world.target, "Old"), "Rename…");
      return { ...world, input: nameInput() };
    };

    describe("when taken", () => {
      const taken = async () => {
        const world = await opened();
        world.input.change("Taken");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("A diagram named taken.puml already exists in that folder"));
        return world;
      };

      it("says why", async () => {
        await taken();
        expect(notices).toContain("A diagram named taken.puml already exists in that folder");
      });

      it("keeps the dialog open", async () => {
        await taken();
        expect(modals.at(-1)!.isOpen).toBe(true);
      });

      it("leaves the diagram where it is", async () => {
        expect((await taken()).env.vault.text("P/diagrams/old.puml")).toBe(OLD);
      });
    });

    describe("when blank", () => {
      it("is marked red", async () => {
        const { input } = await opened();
        input.change("  ");
        expect((input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(true);
      });

      it("says a name is required", async () => {
        const { input } = await opened();
        input.change("  ");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("Diagram name is required"));
      });

      it("leaves the diagram where it is", async () => {
        const { env, input } = await opened();
        input.change("  ");
        await settingNamed("Rename").buttons[0].click();
        expect(env.vault.text("P/diagrams/old.puml")).toBe(OLD);
      });
    });
  });

  describe("when the open diagram is renamed", () => {
    const renamed = async () => {
      const world = await setup("old.puml");
      await edit(world.target);
      choose(rowOf(world.target, "Old"), "Rename…");
      nameInput().change("Checkout");
      await settingNamed("Rename").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("follows to the new path", async () => {
      expect((await renamed()).onroute).toHaveBeenCalledWith("checkout.puml");
    });

    it("keeps its latest edit", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/checkout.puml")).toBe("' edited\n@startuml\n@enduml\n");
    });

    it("leaves nothing at the old path", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
    });
  });

  describe("when renaming the open diagram does not go through", () => {
    describe("because the name is taken", () => {
      const failed = async () => {
        const world = await setup("old.puml", false, undefined, { "P/diagrams/taken.puml": "x" });
        await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
        choose(rowOf(world.target, "Old"), "Rename…");
        nameInput().change("Taken");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("A diagram named taken.puml already exists in that folder"));
        return world;
      };

      it("puts the open diagram back", async () => {
        const { target } = await failed();
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
      });

      it("leaves the route alone", async () => {
        const { target, onroute } = await failed();
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
        expect(onroute).not.toHaveBeenCalled();
      });
    });

    describe("because the name is unchanged", () => {
      const unchanged = async () => {
        const world = await setup("old.puml");
        await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
        choose(rowOf(world.target, "Old"), "Rename…");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(modals.at(-1)!.isOpen).toBe(false));
        return world;
      };

      it("keeps the editor", async () => {
        const { target } = await unchanged();
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
      });

      it("leaves the route alone", async () => {
        const { target, onroute } = await unchanged();
        await vi.waitFor(() => expect(editorShown(target)).toBe(true));
        expect(onroute).not.toHaveBeenCalled();
      });
    });
  });

  describe("when a diagram is deleted", () => {
    const asked = async (item: string | null = null) => {
      const world = await setup(item);
      if (item) await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      choose(rowOf(world.target, "Old"), "Delete diagram…");
      return world;
    };

    it("asks first", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this diagram?");
    });

    it("says what will be removed", async () => {
      await asked();
      expect(modals.at(-1)!.contentEl.textContent).toContain('"Old" will be removed from the project folder.');
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked("new-flow.mmd");
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.env.vault.text("P/diagrams/old.puml")).toBeUndefined());
        return world;
      };

      it("removes its file", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
      });

      it("removes its row", async () => {
        const { target } = await deleted();
        await vi.waitFor(() => expect(rowOf(target, "Old")).toBeUndefined());
      });

      it("leaves the open diagram's file alone", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/new-flow.mmd")).toBe("graph TD\n");
      });

      it("leaves the route alone", async () => {
        expect((await deleted()).onroute).not.toHaveBeenCalled();
      });

      it("leaves the open diagram's editor open", async () => {
        expect(editorShown((await deleted()).target)).toBe(true);
      });
    });

    describe("and cancelled", () => {
      const cancelled = async () => {
        const world = await asked();
        await settingNamed("Delete").buttons[0].click();
        return world;
      };

      it("deletes nothing", async () => {
        expect((await cancelled()).env.vault.text("P/diagrams/old.puml")).toBe(OLD);
      });

      it("keeps its row", async () => {
        expect(rowOf((await cancelled()).target, "Old")).toBeDefined();
      });
    });

    describe("and it is the open diagram", () => {
      const deleted = async () => {
        const world = await setup("old.puml");
        await edit(world.target);
        choose(rowOf(world.target, "Old"), "Delete diagram…");
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalledWith(null));
        return world;
      };

      it("closes it", async () => {
        expect((await deleted()).onroute).toHaveBeenCalledWith(null);
      });

      it("does not save it back", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/old.puml")).toBeUndefined();
      });

      it("raises no notice", async () => {
        await deleted();
        expect(notices).toEqual([]);
      });
    });
  });

  describe("when a folder is deleted", () => {
    const asked = async (item: string | null = null) => {
      const world = await withFolders(item);
      if (item) await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      choose(header(world.target, "Payments"), "Delete folder…");
      return world;
    };

    it("asks first", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete Payments?");
    });

    it("says how much goes with it", async () => {
      await asked();
      expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 diagrams, and any folders inside it, will be deleted too.");
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(folderOf(world.target, "Payments")).toBeNull());
        return world;
      };

      it("removes the folder", async () => {
        expect((await deleted()).env.vault.getFolderByPath("P/diagrams/Payments")).toBeNull();
      });

      it("removes what is inside its subfolders", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/Payments/Refunds/deep.mmd")).toBeUndefined();
      });

      it("leaves a folder that only shares its prefix", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/Payments2/keep.mmd")).toBe("graph TD\n");
      });

      it("shows that folder still", async () => {
        expect(folderOf((await deleted()).target, "Payments2")).not.toBeNull();
      });

      it("leaves diagrams outside it", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/old.puml")).toBe(OLD);
      });

      it("leaves the route alone", async () => {
        expect((await deleted()).onroute).not.toHaveBeenCalled();
      });
    });

    describe("while the open diagram is inside it", () => {
      const deleted = async () => {
        const world = await setup("Payments/Refunds/deep.mmd", false, undefined, seeds);
        await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
        choose(header(world.target, "Payments"), "Delete folder…");
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalledWith(null));
        return world;
      };

      it("closes it", async () => {
        expect((await deleted()).onroute).toHaveBeenCalledWith(null);
      });

      it("removes its file", async () => {
        expect((await deleted()).env.vault.text("P/diagrams/Payments/Refunds/deep.mmd")).toBeUndefined();
      });

      it("raises no notice", async () => {
        await deleted();
        expect(notices).toEqual([]);
      });
    });

    describe("while the open diagram is outside it", () => {
      const deleted = async () => {
        const world = await setup("old.puml", false, undefined, seeds);
        await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
        choose(header(world.target, "Payments"), "Delete folder…");
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(folderOf(world.target, "Payments")).toBeNull());
        return world;
      };

      it("leaves the route alone", async () => {
        expect((await deleted()).onroute).not.toHaveBeenCalled();
      });

      it("leaves the editor open", async () => {
        expect(editorShown((await deleted()).target)).toBe(true);
      });
    });
  });

  describe("when a nested folder is deleted", () => {
    const deleted = async () => {
      const world = await withFolders();
      choose(header(world.target, "Payments / Refunds"), "Delete folder…");
      return world;
    };

    it("says how many diagrams go, in the singular for one", async () => {
      await deleted();
      expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 diagram, and any folders inside it, will be deleted too.");
    });

    describe("and confirmed", () => {
      const confirmed = async () => {
        const world = await deleted();
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(folderOf(world.target, "Payments / Refunds")).toBeNull());
        return world;
      };

      it("keeps its parent folder", async () => {
        expect(folderOf((await confirmed()).target, "Payments")).not.toBeNull();
      });

      it("keeps the parent's diagrams", async () => {
        expect((await confirmed()).env.vault.text("P/diagrams/Payments/in.puml")).toBe(OLD);
      });
    });
  });

  describe("when an empty folder is deleted", () => {
    it("says it is empty", async () => {
      const world = await withFolders();
      await newFolder(world.target, "Blank");
      choose(header(world.target, "Blank"), "Delete folder…");
      expect(modals.at(-1)!.contentEl.textContent).toContain("It is empty.");
    });
  });

  describe("when a closed folder is deleted and one of the same name is made", () => {
    it("starts open, as the old one's closed state is forgotten", async () => {
      const { target } = await withFolders();
      click(folderOf(target, "Payments")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
      choose(header(target, "Payments"), "Delete folder…");
      await settingNamed("Delete").buttons[1].click();
      await vi.waitFor(() => expect(folderOf(target, "Payments")).toBeNull());
      await newFolder(target, "Payments");
      expect(folderOf(target, "Payments")!.querySelector(".ac-folder-toggle")!.getAttribute("aria-expanded")).toBe("true");
    });
  });
});

describe("Renaming a diagram without changing it, and folders with other files", () => {
  describe("when Rename is pressed with the name as it was", () => {
    const pressed = async () => {
      const world = await setup(null, false, undefined, { "P/diagrams/My Flow.mmd": "graph TD\n" });
      choose(rowOf(world.target, "My Flow"), "Rename…");
      return world;
    };

    it("starts on the diagram's title", async () => {
      await pressed();
      expect(nameInput().getValue()).toBe("My Flow");
    });

    describe("and pressed", () => {
      const done = async () => {
        const world = await pressed();
        await settingNamed("Rename").buttons[0].click();
        return world;
      };

      it("closes the dialog", async () => {
        await done();
        expect(modals.at(-1)!.isOpen).toBe(false);
      });

      it("does not touch a file whose name is not a slug", async () => {
        expect((await done()).env.vault.text("P/diagrams/My Flow.mmd")).toBe("graph TD\n");
      });

      it("does not write a slugged copy", async () => {
        expect((await done()).env.vault.text("P/diagrams/my-flow.mmd")).toBeUndefined();
      });

      it("leaves the route alone", async () => {
        expect((await done()).onroute).not.toHaveBeenCalled();
      });

      it("raises no notice", async () => {
        await done();
        expect(notices).toEqual([]);
      });
    });
  });

  describe("when the open diagram's name is only padded with spaces", () => {
    const renamed = async () => {
      const world = await setup("My Flow.mmd", false, undefined, { "P/diagrams/My Flow.mmd": "graph TD\n" });
      await vi.waitFor(() => expect(editorShown(world.target)).toBe(true));
      const editor = world.target.querySelector(".ac-source");
      choose(rowOf(world.target, "My Flow"), "Rename…");
      nameInput().change("  My Flow  ");
      await settingNamed("Rename").buttons[0].click();
      return { ...world, editor };
    };

    it("closes the dialog", async () => {
      await renamed();
      expect(modals.at(-1)!.isOpen).toBe(false);
    });

    it("leaves the open editor alone", async () => {
      const { target, editor } = await renamed();
      expect(target.querySelector(".ac-source")).toBe(editor);
    });

    it("leaves the route alone", async () => {
      expect((await renamed()).onroute).not.toHaveBeenCalled();
    });
  });

  describe("when a folder holds other files", () => {
    const files = { "P/diagrams/Payments/in.puml": OLD, "P/diagrams/Payments/readme.txt": "x", "P/diagrams/Payments/pic.png": "x" };

    it("says how many go with it", async () => {
      const { target } = await setup(null, false, undefined, files);
      choose(folderOf(target, "Payments")!.querySelector(".ac-folder-header")!, "Delete folder…");
      expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 diagram and 2 other files, and any folders inside it, will be deleted too.");
    });

    it("still calls a truly empty one empty", async () => {
      const { target } = await setup(null, false, undefined, files);
      await newFolder(target, "Blank");
      choose(folderOf(target, "Blank")!.querySelector(".ac-folder-header")!, "Delete folder…");
      expect(modals.at(-1)!.contentEl.textContent).toContain("It is empty.");
    });
  });
});

describe("Choosing diagrams for the report", () => {
  const marked = (target: HTMLElement, title: string) => rowOf(target, title).querySelector(".ac-included-mark [data-icon='check']") !== null;
  const savedReport = (env: World["env"]) => JSON.parse(env.vault.text("P/architect.json")!).report;

  describe("until a choice is made", () => {
    it("marks every diagram as in the report", async () => {
      const { target } = await setup(null);
      expect([marked(target, "Old"), marked(target, "New Flow")]).toEqual([true, true]);
    });

    it("offers to remove one from the report in its menu", async () => {
      const { target } = await setup(null);
      rightClick(rowOf(target, "Old"));
      expect(menus.at(-1)!.items.map((item) => item.title)).toEqual(["Remove from report", "Rename…", "Delete diagram…"]);
    });
  });

  describe("when one is removed from the report", () => {
    const removed = async () => {
      const world = await setup(null);
      choose(rowOf(world.target, "Old"), "Remove from report");
      await vi.waitFor(() => expect(marked(world.target, "Old")).toBe(false));
      return world;
    };

    it("unmarks it", async () => {
      expect(marked((await removed()).target, "Old")).toBe(false);
    });

    it("keeps the other marked", async () => {
      expect(marked((await removed()).target, "New Flow")).toBe(true);
    });

    it("saves the list of the others", async () => {
      expect(savedReport((await removed()).env)).toEqual({ diagrams: ["new-flow.mmd"] });
    });

    it("offers to include it again", async () => {
      const { target } = await removed();
      rightClick(rowOf(target, "Old"));
      expect(menus.at(-1)!.items[0].title).toBe("Include in report");
    });

    describe("and put back", () => {
      const included = async () => {
        const world = await removed();
        choose(rowOf(world.target, "Old"), "Include in report");
        await vi.waitFor(() => expect(marked(world.target, "Old")).toBe(true));
        return world;
      };

      it("marks it again", async () => {
        expect(marked((await included()).target, "Old")).toBe(true);
      });

      it("saves both", async () => {
        expect(savedReport((await included()).env).diagrams.sort()).toEqual(["new-flow.mmd", "old.puml"]);
      });
    });
  });

  describe("when a list is saved", () => {
    const listed = () => setup(null, false, undefined, { "P/architect.json": JSON.stringify({ schemaVersion: 1, name: "P", report: { diagrams: ["old.puml"] } }) });

    it("marks the diagrams on it", async () => {
      expect(marked((await listed()).target, "Old")).toBe(true);
    });

    it("says so to screen readers", async () => {
      expect(rowOf((await listed()).target, "Old").querySelector(".ac-visually-hidden")?.textContent?.trim()).toBe("In report:");
    });

    it("leaves the others unmarked", async () => {
      expect(marked((await listed()).target, "New Flow")).toBe(false);
    });

    it("says nothing to screen readers about them", async () => {
      expect(rowOf((await listed()).target, "New Flow").querySelector(".ac-visually-hidden")).toBeNull();
    });
  });
});
