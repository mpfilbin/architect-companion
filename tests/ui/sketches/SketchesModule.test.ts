import { StencilStore } from "../../../src/storage/StencilStore";
import { InMemoryFileSystem } from "../../support/doubles/InMemoryFileSystem";
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp, seedProject } from "../../support/vault";

const canvas = vi.hoisted(() => ({ changed: null as ((snapshot: unknown) => void) | null }));
vi.mock("../../../src/infrastructure/tldraw/mountSketch", () => ({
  mountSketch: (_el: unknown, options: { onChange: (snapshot: unknown) => void }) => {
    canvas.changed = options.onChange;
    return { update: vi.fn(), exportSvg: vi.fn(), exportPng: vi.fn(), unmount: vi.fn() };
  },
}));
const { default: SketchesModule } = await import("../../../src/ui/sketches/SketchesModule.svelte");

beforeEach(() => resetObsidianStandIn());

const SKETCHES = { "P/sketches/old.tldr": "{}\n", "P/sketches/new-board.tldr": "{}\n" };

/** The module over a project holding `files` (the two default sketches unless given). */
async function setup(item: string | null, files: Record<string, string> = SKETCHES) {
  canvas.changed = null;
  const env = makeApp();
  await seedProject(env.vault, "P");
  for (const [path, text] of Object.entries(files)) await env.vault.seed(path, text);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: "" }, stencils: new StencilStore(new InMemoryFileSystem(), () => "Stencils") }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, onroute, target: render(SketchesModule, { host, project, item, onroute }, realUiPorts(env, host.plugin as never)) };
}

const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
const row = (target: HTMLElement, title: string) => [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes(title));
const canvasShown = (target: HTMLElement) => target.querySelector(".ac-sketch-host") !== null;
const warning = (target: HTMLElement) => target.querySelector(".ac-warning")?.textContent;

/** Right-clicks `el` and picks `entry` from the menu that opens. */
function choose(el: Element, entry: string): void {
  resetObsidianStandIn();
  el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
  flushSync();
  menus.at(-1)!.choose(entry);
  flushSync();
}
function drag(el: Element, type: string): void {
  el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  flushSync();
}

describe("The sketches module", () => {
  describe("when no sketch is open", () => {
    it("lists sketches newest first", async () => {
      const { target } = await setup(null);
      expect([...target.querySelectorAll(".ac-sketch-row strong")].map((s) => s.textContent)).toEqual(["New Board", "Old"]);
    });

    it("says no sketch is open", async () => {
      expect((await setup(null)).target.textContent).toContain("No sketch open");
    });

    it("says where sketches are saved", async () => {
      expect((await setup(null)).target.textContent).toContain("Freeform diagrams are saved as .tldr files in the project folder.");
    });

    it("opens a sketch from its row", async () => {
      const { target, onroute } = await setup(null);
      click(row(target, "Old")!);
      expect(onroute).toHaveBeenCalledWith("old.tldr");
    });

    it("says No sketches when there are none", async () => {
      expect((await setup(null, {})).target.textContent).toContain("No sketches");
    });

    it("shows a sketch icon before each sketch", async () => {
      const { target } = await setup(null);
      const icons = [...target.querySelectorAll(".ac-sketch-row")].map((r) => r.querySelector(".ac-item-icon [data-icon]")!.getAttribute("data-icon"));
      expect(icons).toEqual(["pen-tool", "pen-tool"]);
    });
  });

  describe("when it is opened on an item", () => {
    it("shows the canvas for a sketch that exists", async () => {
      const { target } = await setup("old.tldr");
      await vi.waitFor(() => expect(canvasShown(target)).toBe(true));
    });

    it("reports a missing sketch", async () => {
      const { target } = await setup("gone.tldr");
      await vi.waitFor(() => expect(warning(target)).toBe("That sketch no longer exists"));
    });

    it("does not call a file that is not a sketch missing", async () => {
      const { target } = await setup("map.excalidraw.md");
      await vi.waitFor(() => expect(warning(target)).toBe("Only .tldr sketches can be opened here."));
    });

    describe("and the item is the New sketch route", () => {
      it("asks for the new sketch's name", async () => {
        await setup("");
        await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New sketch"));
      });

      it("returns to the list", async () => {
        const { onroute } = await setup("");
        await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null));
      });

      it("offers no editor choice", async () => {
        await setup("");
        await vi.waitFor(() => expect(modals).toHaveLength(1));
        expect(() => settingNamed("Editor")).toThrow();
      });
    });
  });

  describe("when a sketch is created", () => {
    const created = async () => {
      const world = await setup(null);
      click(world.target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
      settingNamed("Name").texts[0].change("Context sketch");
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("opens it", async () => {
      expect((await created()).onroute).toHaveBeenCalledWith("context-sketch.tldr");
    });

    it("writes an empty sketch", async () => {
      expect((await created()).env.vault.text("P/sketches/context-sketch.tldr")).toBe("{}\n");
    });
  });

  describe("folders", () => {
    async function newFolder(target: HTMLElement, name: string): Promise<void> {
      resetObsidianStandIn();
      click(target.querySelector("[aria-label='New folder']")!);
      settingNamed("Name").texts[0].change(name);
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(folder(target, name)).not.toBeNull());
    }

    describe("when a sketch is created in a new folder", () => {
      const created = async () => {
        const world = await setup(null, {});
        await newFolder(world.target, "Payments");
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='New sketch in Payments']")!);
        settingNamed("Name").texts[0].change("Context");
        await settingNamed("Create").buttons[0].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
        return world;
      };

      it("opens it in the folder", async () => {
        expect((await created()).onroute).toHaveBeenCalledWith("Payments/context.tldr");
      });

      it("writes it there", async () => {
        expect((await created()).env.vault.text("P/sketches/Payments/context.tldr")).toBe("{}\n");
      });
    });

    describe("when the open sketch, with an unsaved edit, is dragged into a folder", () => {
      const moved = async () => {
        const world = await setup("old.tldr");
        await newFolder(world.target, "Payments");
        await vi.waitFor(() => expect(canvas.changed).not.toBeNull());
        canvas.changed!({ document: { drawn: true } });
        drag(row(world.target, "Old")!, "dragstart");
        drag(folder(world.target, "Payments")!, "drop");
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
        return world;
      };

      it("routes to the new path", async () => {
        expect((await moved()).onroute).toHaveBeenCalledWith("Payments/old.tldr");
      });

      it("takes the unsaved edit along", async () => {
        expect((await moved()).env.vault.text("P/sketches/Payments/old.tldr")).toContain('"drawn": true');
      });

      it("leaves nothing at the old path", async () => {
        expect((await moved()).env.vault.text("P/sketches/old.tldr")).toBeUndefined();
      });

      it("raises no notice", async () => {
        await moved();
        expect(notices).toEqual([]);
      });
    });

    describe("when a folder is listed", () => {
      it("shows a folder icon", async () => {
        const { target } = await setup(null, { "P/sketches/Ideas/a.tldr": "{}\n" });
        expect(folder(target, "Ideas")!.querySelector(".ac-folder-icon [data-icon]")!.getAttribute("data-icon")).toBe("folder-open");
      });
    });

    describe("when a folder is renamed", () => {
      const renamed = async () => {
        const world = await setup(null, { "P/sketches/Ideas/a.tldr": "{}\n" });
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='Rename Ideas']")!);
        settingNamed("Name").texts[0].change("Plans");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(folder(world.target, "Plans")).not.toBeNull());
        return world;
      };

      it("keeps the sketches in it", async () => {
        expect((await renamed()).env.vault.text("P/sketches/Plans/a.tldr")).toBe("{}\n");
      });

      it("leaves nothing under the old name", async () => {
        expect((await renamed()).env.vault.text("P/sketches/Ideas/a.tldr")).toBeUndefined();
      });

      it("raises no notice", async () => {
        await renamed();
        expect(notices).toEqual([]);
      });
    });

    describe("when the folder holding the open sketch is renamed", () => {
      const renamed = async () => {
        const world = await setup("Ideas/a.tldr", { "P/sketches/Ideas/a.tldr": "{}\n" });
        await vi.waitFor(() => expect(canvas.changed).not.toBeNull());
        canvas.changed!({ document: { drawn: true } });
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='Rename Ideas']")!);
        settingNamed("Name").texts[0].change("Plans");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
        return world;
      };

      it("routes to the new path", async () => {
        expect((await renamed()).onroute).toHaveBeenCalledWith("Plans/a.tldr");
      });

      it("takes the unsaved edit along", async () => {
        expect((await renamed()).env.vault.text("P/sketches/Plans/a.tldr")).toContain('"drawn": true');
      });

      it("raises no notice", async () => {
        await renamed();
        expect(notices).toEqual([]);
      });
    });

    describe("when a folder is deleted", () => {
      const files = { "P/sketches/Plans/Q1/a.tldr": "{}\n", "P/sketches/Plans/b.tldr": "{}\n", "P/sketches/Keep/c.tldr": "{}\n" };
      const asked = async (item: string) => {
        const world = await setup(item, files);
        await vi.waitFor(() => expect(canvasShown(world.target)).toBe(true));
        choose(folder(world.target, "Plans")!.querySelector(".ac-folder-header")!, "Delete folder…");
        return world;
      };

      it("says its sketches and folders go too", async () => {
        await asked("Plans/Q1/a.tldr");
        expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 sketches, and any folders inside it, will be deleted too.");
      });

      describe("and confirmed", () => {
        const deleted = async (item: string) => {
          const world = await asked(item);
          await settingNamed("Delete").buttons[1].click();
          await vi.waitFor(() => expect(world.env.vault.getFolderByPath("P/sketches/Plans")).toBeNull());
          return world;
        };

        it("closes the open sketch when it was inside", async () => {
          const { onroute } = await deleted("Plans/Q1/a.tldr");
          expect(onroute).toHaveBeenCalledWith(null);
        });

        it("removes the sketches inside, however deep", async () => {
          expect((await deleted("Plans/Q1/a.tldr")).env.vault.text("P/sketches/Plans/Q1/a.tldr")).toBeUndefined();
        });

        it("keeps other folders", async () => {
          expect((await deleted("Plans/Q1/a.tldr")).env.vault.text("P/sketches/Keep/c.tldr")).toBe("{}\n");
        });

        it("raises no notice", async () => {
          await deleted("Plans/Q1/a.tldr");
          expect(notices).toEqual([]);
        });

        it("leaves an open sketch outside it open", async () => {
          const { target } = await deleted("Keep/c.tldr");
          expect(canvasShown(target)).toBe(true);
        });

        it("does not route away from an open sketch outside it", async () => {
          expect((await deleted("Keep/c.tldr")).onroute).not.toHaveBeenCalled();
        });
      });
    });
  });

  describe("when a sketch is renamed from its menu", () => {
    const asked = async (item: string | null = null) => {
      const world = await setup(item);
      if (item) await vi.waitFor(() => expect(canvasShown(world.target)).toBe(true));
      choose(row(world.target, "Old")!, "Rename…");
      return world;
    };

    it("asks in a Rename sketch dialog", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Rename sketch");
    });

    it("starts from the current name", async () => {
      await asked();
      expect(settingNamed("Name").texts[0].getValue()).toBe("Old");
    });

    describe("and confirmed", () => {
      const renamed = async (item: string | null = null) => {
        const world = await asked(item);
        settingNamed("Name").texts[0].change("Context Map");
        await settingNamed("Rename").buttons[0].click();
        return world;
      };

      it("writes it under the new name", async () => {
        const { env } = await renamed();
        await vi.waitFor(() => expect(env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n"));
      });

      it("leaves nothing under the old name", async () => {
        const { env } = await renamed();
        await vi.waitFor(() => expect(env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n"));
        expect(env.vault.text("P/sketches/old.tldr")).toBeUndefined();
      });

      it("lists it under the new name", async () => {
        const { target } = await renamed();
        await vi.waitFor(() => expect(row(target, "Context Map")).toBeDefined());
      });

      it("raises no notice", async () => {
        const { env } = await renamed();
        await vi.waitFor(() => expect(env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n"));
        expect(notices).toEqual([]);
      });

      it("routes the open sketch to its new path", async () => {
        const { onroute } = await renamed("old.tldr");
        await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("context-map.tldr"));
      });
    });

    describe("and the name is taken", () => {
      const taken = async () => {
        const world = await asked();
        settingNamed("Name").texts[0].change("New Board");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("A sketch named new-board.tldr already exists in that folder"));
        return world;
      };

      it("says why", async () => {
        await taken();
        expect(notices).toContain("A sketch named new-board.tldr already exists in that folder");
      });

      it("keeps the dialog open", async () => {
        await taken();
        expect(modals.at(-1)!.isOpen).toBe(true);
      });

      it("leaves the sketch as it was", async () => {
        expect((await taken()).env.vault.text("P/sketches/old.tldr")).toBe("{}\n");
      });
    });
  });

  describe("when a sketch is deleted from its menu", () => {
    const asked = async () => {
      const world = await setup("old.tldr");
      await vi.waitFor(() => expect(canvasShown(world.target)).toBe(true));
      choose(row(world.target, "Old")!, "Delete sketch…");
      return world;
    };

    it("asks first", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this sketch?");
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalledWith(null));
        return world;
      };

      it("closes the open sketch", async () => {
        expect((await deleted()).onroute).toHaveBeenCalledWith(null);
      });

      it("removes the file", async () => {
        expect((await deleted()).env.vault.text("P/sketches/old.tldr")).toBeUndefined();
      });

      it("keeps the other sketches", async () => {
        expect((await deleted()).env.vault.text("P/sketches/new-board.tldr")).toBe("{}\n");
      });
    });
  });

  describe("choosing sketches for the report", () => {
    const marked = (target: HTMLElement, title: string) => row(target, title)!.querySelector(".ac-included-mark [data-icon='check']") !== null;
    const reportSketches = (env: Awaited<ReturnType<typeof setup>>["env"]) => JSON.parse(env.vault.text("P/architect.json")!).report?.sketches;

    it("marks every sketch as in the report until a choice is made", async () => {
      const { target } = await setup(null);
      expect([marked(target, "Old"), marked(target, "New Board")]).toEqual([true, true]);
    });

    it("offers to remove a sketch from the report first", async () => {
      const { target } = await setup(null);
      resetObsidianStandIn();
      row(target, "Old")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      flushSync();
      expect(menus.at(-1)!.items[0].title).toBe("Remove from report");
    });

    describe("when one is removed", () => {
      const removed = async () => {
        const world = await setup(null);
        choose(row(world.target, "Old")!, "Remove from report");
        await vi.waitFor(() => expect(marked(world.target, "Old")).toBe(false));
        return world;
      };

      it("unmarks it", async () => {
        expect(marked((await removed()).target, "Old")).toBe(false);
      });

      it("keeps the others marked", async () => {
        expect(marked((await removed()).target, "New Board")).toBe(true);
      });

      it("saves the choice", async () => {
        expect(reportSketches((await removed()).env)).toEqual(["new-board.tldr"]);
      });

      describe("and put back", () => {
        it("marks it again", async () => {
          const { target } = await removed();
          choose(row(target, "Old")!, "Include in report");
          await vi.waitFor(() => expect(marked(target, "Old")).toBe(true));
        });

        it("saves both", async () => {
          const { env, target } = await removed();
          choose(row(target, "Old")!, "Include in report");
          await vi.waitFor(() => expect(marked(target, "Old")).toBe(true));
          expect([...reportSketches(env)].sort()).toEqual(["new-board.tldr", "old.tldr"]);
        });
      });
    });
  });
});
