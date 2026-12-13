// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { flushSync } from "svelte";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { StencilStore } from "../../../src/storage/StencilStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { InMemoryFileSystem } from "../../support/doubles/InMemoryFileSystem";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp, seedProject } from "../../support/vault";

type IslandProps = {
  onChange(s: unknown): void;
  onLoadError(): void;
  licenseKey?: string;
  onLicenseBlocked(): void;
  onSelectionChange(has: boolean): void;
  mountStencilPanel(el: HTMLElement): () => void;
  menu: { onExport(): void; onDelete(): void };
};
// The stand-in for the tldraw island; setup() gives each test fresh ones.
const mocked = vi.hoisted(() => ({ props: null as unknown, island: null as unknown, save: null as null | ((request: unknown) => Promise<unknown>) }));
function freshIsland() {
  return {
    update: vi.fn(),
    exportSvg: vi.fn(async (): Promise<string | null> => "<svg/>"),
    exportPng: vi.fn(async (..._args: unknown[]): Promise<ArrayBuffer | null> => new Uint8Array([1]).buffer),
    placePicture: vi.fn((..._args: unknown[]) => true),
    placeShapes: vi.fn(() => true),
    captureSelection: vi.fn(async () => null),
    unmount: vi.fn(),
  };
}
vi.mock("../../../src/infrastructure/tldraw/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, p: unknown) => {
    mocked.props = p;
    return mocked.island;
  },
}));
vi.mock("../../../src/services/save-outside", async (importOriginal) => ({ ...(await importOriginal<object>()), resolveSaveOutside: () => mocked.save }));
const { default: SketchEditor } = await import("../../../src/ui/sketches/SketchEditor.svelte");

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const FILE = "P/sketches/s.tldr";
const EXPORT_SVG = "P/sketches/exports/s.tldr.svg";

async function setup(initial = "{}\n", options: { licenseKey?: string; save?: ((request: unknown) => Promise<unknown>) | null } = {}) {
  const island = freshIsland();
  mocked.island = island;
  mocked.props = null;
  mocked.save = options.save ?? null;
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, initial);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const doc = await project.store.readSketch("s.tldr");
  const stencils = new StencilStore(new InMemoryFileSystem(), () => "Stencils");
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: options.licenseKey ?? "" }, stencils }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onclose = vi.fn();
  const target = render(SketchEditor, { host, project, doc, onclose }, realUiPorts(env, host.plugin as never));
  return { env, target, onclose, project, stencils, island, props: mocked.props as IslandProps };
}

const picture = { name: "Lambda", kind: "picture" as const, svg: "<svg/>", width: 10, height: 10 };

describe("The sketch editor", () => {
  describe("when it mounts the canvas", () => {
    it("gives tldraw the license key from the plugin settings", async () => {
      expect((await setup("{}\n", { licenseKey: "tldraw-key" })).props.licenseKey).toBe("tldraw-key");
    });

    it("has no header Export, Delete or action buttons, which are in tldraw's menu", async () => {
      expect((await setup()).target.querySelector(".ac-export, .ac-delete, .ac-actions")).toBeNull();
    });

    it("gives tldraw an Export and a Delete action", async () => {
      expect(Object.keys((await setup()).props.menu).sort()).toEqual(["onDelete", "onExport"]);
    });

    it("opens no dialog by itself", async () => {
      await setup();
      expect(modals).toHaveLength(0);
    });

    it("has no stencil toggle of its own", async () => {
      expect((await setup()).target.querySelector(".ac-stencils-toggle")).toBeNull();
    });
  });

  describe("when the license key is not valid", () => {
    it("explains nothing at first", async () => {
      expect((await setup()).target.querySelector(".ac-sketch-unlicensed")).toBeNull();
    });

    it("explains the hidden canvas once tldraw reports it", async () => {
      const { target, props } = await setup();
      props.onLicenseBlocked();
      await vi.waitFor(() => expect(target.querySelector(".ac-sketch-unlicensed")?.textContent).toContain("valid license key"));
    });
  });

  describe("when the canvas changes", () => {
    beforeEach(() => vi.useFakeTimers());

    it("autosaves after a pause", async () => {
      const { env, props } = await setup();
      props.onChange({ document: { n: 1 } });
      await vi.advanceTimersByTimeAsync(700);
      await vi.waitFor(() => expect(env.vault.text(FILE)).toContain('"n": 1'));
    });

    describe("and the editor unmounts with a change pending", () => {
      const unmounted = async () => {
        const world = await setup();
        world.props.onChange({ document: { n: 2 } });
        unmountAll();
        return world;
      };

      it("flushes it", async () => {
        const { env } = await unmounted();
        await vi.waitFor(() => expect(env.vault.text(FILE)).toContain('"n": 2'));
      });

      it("unmounts tldraw", async () => {
        expect((await unmounted()).island.unmount).toHaveBeenCalled();
      });
    });
  });

  describe("when the sketch file is unreadable", () => {
    beforeEach(() => vi.useFakeTimers());

    it("shows the load error", async () => {
      const { target } = await setup("{broken");
      expect(target.querySelector(".ac-sketch-problem")?.textContent).toContain("This sketch file could not be opened. A blank canvas is shown instead.");
    });

    describe("and the canvas changes", () => {
      const asked = async () => {
        const world = await setup("{broken");
        world.props.onChange({ document: {} });
        await vi.advanceTimersByTimeAsync(700);
        await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace this sketch?"));
        return world;
      };

      it("asks before replacing it", async () => {
        await asked();
        expect(modals.at(-1)!.titleEl.textContent).toBe("Replace this sketch?");
      });

      it("explains that saving replaces it", async () => {
        await asked();
        expect(modals.at(-1)!.contentEl.textContent).toContain("This sketch couldn't be read. Saving will replace it with the current canvas.");
      });

      describe("and the user declines", () => {
        const declined = async () => {
          const world = await asked();
          await settingNamed("Replace").buttons[0].click(); // Cancel
          await vi.waitFor(() => expect(world.target.querySelector(".ac-sketch-blocked")).not.toBeNull());
          return world;
        };

        it("says saving is paused", async () => {
          expect((await declined()).target.querySelector(".ac-sketch-blocked")?.textContent).toContain("Changes to this sketch aren't being saved.");
        });

        it("leaves the file alone", async () => {
          expect((await declined()).env.vault.text(FILE)).toBe("{broken");
        });

        it("saves when Save anyway is clicked", async () => {
          const { env, target } = await declined();
          click(target.querySelector<HTMLButtonElement>(".ac-save-anyway")!);
          await vi.waitFor(() => expect(env.vault.text(FILE)).toContain('"document"'));
        });
      });
    });
  });

  describe("when the sketch is exported outside the vault", () => {
    const exported = async (save: (request: unknown) => Promise<unknown>) => {
      const world = await setup("{}\n", { save });
      await world.env.vault.seed(EXPORT_SVG, "old");
      world.props.menu.onExport();
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      return world;
    };
    const saved = () => vi.fn(async () => ({ status: "saved", path: "/Users/me/out/s.tldr.svg" }));

    it("asks the Save dialog for the SVG", async () => {
      const save = saved();
      await exported(save);
      expect(save).toHaveBeenCalledWith({ defaultName: "sketches/exports/s.tldr.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
    });

    it("says where it was saved", async () => {
      await exported(saved());
      expect(notices).toContain("Saved to /Users/me/out/s.tldr.svg");
    });

    it("writes nothing to the project", async () => {
      expect((await exported(saved())).env.vault.text(EXPORT_SVG)).toBe("old");
    });

    it("raises no replace prompt", async () => {
      await exported(saved());
      expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export sketch"]);
    });

    it("closes the dialog", async () => {
      await exported(saved());
      expect(modals[0].isOpen).toBe(false);
    });

    describe("and the Save dialog is cancelled", () => {
      it("keeps the dialog open", async () => {
        await exported(vi.fn(async () => ({ status: "cancelled" })));
        expect(modals[0].isOpen).toBe(true);
      });

      it("says nothing", async () => {
        await exported(vi.fn(async () => ({ status: "cancelled" })));
        expect(notices).toEqual([]);
      });
    });

    describe("and the save fails", () => {
      const failed = () => exported(vi.fn(async (): Promise<unknown> => { throw new Error("Could not save the file: EACCES"); }));

      it("says why", async () => {
        await failed();
        expect(notices).toContain("Could not save the file: EACCES");
      });

      it("keeps the dialog open", async () => {
        await failed();
        expect(modals[0].isOpen).toBe(true);
      });
    });

    describe("and there is nothing to save", () => {
      const empty = async () => {
        const save = vi.fn(async () => ({ status: "cancelled" }));
        const world = await setup("{}\n", { save });
        world.island.exportSvg.mockResolvedValueOnce(null);
        world.props.menu.onExport();
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        return { ...world, save };
      };

      it("says to draw something", async () => {
        await empty();
        expect(notices).toContain("Draw something before exporting.");
      });

      it("does not open the Save dialog", async () => {
        expect((await empty()).save).not.toHaveBeenCalled();
      });

      it("writes nothing", async () => {
        expect((await empty()).env.app.vault.getFileByPath(EXPORT_SVG)).toBeNull();
      });
    });
  });

  describe("when tldraw cannot render the export", () => {
    const failed = async () => {
      const world = await setup();
      world.island.exportPng.mockRejectedValueOnce(new Error("Canvas exceeds the maximum size"));
      world.props.menu.onExport();
      settingNamed("Format").dropdowns[0].change("png");
      await settingNamed("Export").buttons[0].click();
      return world;
    };

    it("says why", async () => {
      await failed();
      expect(notices).toContain("Could not export the sketch: Canvas exceeds the maximum size");
    });

    it("keeps the dialog open", async () => {
      await failed();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });

    it("writes nothing", async () => {
      expect((await failed()).env.app.vault.getFileByPath("P/sketches/exports/s.tldr.png")).toBeNull();
    });
  });

  describe("when saving outside the vault is unavailable", () => {
    it("offers no Save to choice", async () => {
      (await setup()).props.menu.onExport();
      expect(() => settingNamed("Save to")).toThrow();
    });
  });

  describe("when Export is chosen in tldraw's menu", () => {
    const opened = async () => {
      const world = await setup();
      world.props.menu.onExport();
      return world;
    };

    it("opens the Export sketch dialog", async () => {
      await opened();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Export sketch");
    });

    it("offers SVG and two PNG formats", async () => {
      await opened();
      expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (white background)", "PNG (transparent)"]);
    });

    describe("as SVG", () => {
      it("writes it into sketches/exports", async () => {
        const { env } = await opened();
        await settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(env.vault.text(EXPORT_SVG)).toBe("<svg/>"));
      });

      it("says it was exported", async () => {
        const { env } = await opened();
        await settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(env.vault.text(EXPORT_SVG)).toBe("<svg/>"));
        expect(notices).toContain("Sketch exported");
      });
    });

    describe("as a transparent PNG", () => {
      const png = async () => {
        const world = await opened();
        settingNamed("Format").dropdowns[0].change("png-transparent");
        await settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(world.env.vault.binary("P/sketches/exports/s.tldr.transparent.png")).toBeDefined());
        return world;
      };

      it("writes it into sketches/exports", async () => {
        expect((await png()).env.vault.binary("P/sketches/exports/s.tldr.transparent.png")).toBeDefined();
      });

      it("asks tldraw for transparency", async () => {
        expect((await png()).island.exportPng).toHaveBeenCalledWith(true);
      });
    });

    describe("with an empty page", () => {
      const empty = async () => {
        const world = await opened();
        world.island.exportSvg.mockResolvedValueOnce(null);
        const exporting = settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace the existing export?"));
        return { ...world, exporting };
      };

      it("asks before replacing an existing export", async () => {
        const { env, exporting } = await (async () => {
          const world = await setup();
          await world.env.vault.seed(EXPORT_SVG, "old");
          world.island.exportSvg.mockResolvedValueOnce(null);
          world.props.menu.onExport();
          const pending = settingNamed("Export").buttons[0].click();
          await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace the existing export?"));
          return { ...world, exporting: pending };
        })();
        await settingNamed("Replace").buttons[1].click();
        await exporting;
        expect(env.vault.text(EXPORT_SVG)).toBe("old");
      });

      it("refuses it, saying to draw something", async () => {
        const world = await setup();
        await world.env.vault.seed(EXPORT_SVG, "old");
        world.island.exportSvg.mockResolvedValueOnce(null);
        world.props.menu.onExport();
        const exporting = settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace the existing export?"));
        await settingNamed("Replace").buttons[1].click();
        await exporting;
        expect(notices).toContain("Draw something before exporting.");
      });
    });
  });

  describe("when Delete is chosen in tldraw's menu", () => {
    const asked = async () => {
      const world = await setup();
      world.props.menu.onDelete();
      return world;
    };

    it("asks first", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this sketch?");
    });

    it("says the file will be removed", async () => {
      await asked();
      expect(modals.at(-1)!.contentEl.textContent).toContain("The sketch file will be removed from the project folder.");
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.onclose).toHaveBeenCalled());
        return world;
      };

      it("closes", async () => {
        expect((await deleted()).onclose).toHaveBeenCalled();
      });

      it("removes the file", async () => {
        expect((await deleted()).env.vault.text(FILE)).toBeUndefined();
      });
    });
  });

  describe("when the file changes on disk and the canvas is clean", () => {
    it("reloads the canvas", async () => {
      const { env, project, island } = await setup();
      await env.vault.seed(FILE, '{\n  "document": {\n    "n": 5\n  }\n}\n');
      await project.reload();
      await vi.waitFor(() => expect(island.update).toHaveBeenCalledWith({ snapshot: { document: { n: 5 } } }));
    });
  });

  describe("the stencil panel", () => {
    /** The element the editor offers for the panel, as react/Stencils.tsx makes it inside tldraw. */
    const stencilSlot = (target: HTMLElement) => {
      const slot = target.querySelector(".ac-sketch-canvas")!.appendChild(document.createElement("div"));
      slot.className = "ac-stencil-slot";
      return slot;
    };
    const dragEvent = (type: string, types: string[], data: string, extra: object = {}) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: { types, getData: () => data } });
      for (const [key, value] of Object.entries(extra)) Object.defineProperty(event, key, { value });
      return event;
    };

    describe("when the editor offers its slot", () => {
      const mounted = async () => {
        const world = await setup();
        await world.stencils.addItems("G", [picture]);
        const slot = stencilSlot(world.target);
        // Nothing above the slot may be needed for the panel's clicks: the editor is free to stop them there.
        slot.parentElement!.addEventListener("click", (event) => event.stopPropagation());
        const teardown = world.props.mountStencilPanel(slot);
        flushSync();
        await vi.waitFor(() => expect(slot.querySelector(".ac-stencil-item")).not.toBeNull());
        return { ...world, slot, teardown };
      };

      it("fills it with the group's stencils", async () => {
        expect((await mounted()).slot.querySelector(".ac-stencil-item")).not.toBeNull();
      });

      it("cannot save a stencil without a selection", async () => {
        expect((await mounted()).slot.querySelector<HTMLButtonElement>(".ac-stencil-save")!.disabled).toBe(true);
      });

      it("can once something is selected", async () => {
        const { slot, props } = await mounted();
        props.onSelectionChange(true);
        flushSync();
        expect(slot.querySelector<HTMLButtonElement>(".ac-stencil-save")!.disabled).toBe(false);
      });

      it("places a stencil when it is clicked", async () => {
        const { slot, island } = await mounted();
        click(slot.querySelector(".ac-stencil-item")!);
        await vi.waitFor(() => expect(island.placePicture).toHaveBeenCalled());
      });

      it("empties the slot when torn down", async () => {
        const { slot, teardown } = await mounted();
        teardown();
        flushSync();
        expect(slot.querySelector(".ac-stencil-panel")).toBeNull();
      });
    });

    describe("when a stencil is dropped on the panel", () => {
      const dropped = async () => {
        const world = await setup();
        const [added] = await world.stencils.addItems("G", [picture]);
        const slot = stencilSlot(world.target);
        const reachedEditor = vi.fn();
        slot.addEventListener("dragover", reachedEditor);
        slot.addEventListener("drop", reachedEditor);
        const stencil = (type: string) => dragEvent(type, ["application/x-ac-stencil"], JSON.stringify({ group: "G", id: added.id }));
        return { ...world, slot, reachedEditor, stencil };
      };

      it("is not accepted, so the browser refuses the drop", async () => {
        const { slot, stencil } = await dropped();
        const event = stencil("dragover");
        slot.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      });

      it("is kept from tldraw, which would accept it", async () => {
        const { slot, stencil, reachedEditor } = await dropped();
        slot.dispatchEvent(stencil("drop"));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(reachedEditor).not.toHaveBeenCalled();
      });

      it("places nothing", async () => {
        const { slot, stencil, island } = await dropped();
        slot.dispatchEvent(stencil("drop"));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(island.placePicture).not.toHaveBeenCalled();
      });

      it("is accepted just above the panel", async () => {
        const { slot, stencil } = await dropped();
        const event = stencil("dragover");
        slot.parentElement!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      });
    });

    describe("when something is dropped on the canvas", () => {
      const dropOn = async () => {
        const world = await setup();
        const [added] = await world.stencils.addItems("G", [picture]);
        const canvas = world.target.querySelector<HTMLElement>(".ac-sketch-canvas")!;
        const drop = (types: string[], data: string) => canvas.dispatchEvent(dragEvent("drop", types, data, { clientX: 30, clientY: 40 }));
        return { ...world, added, drop };
      };

      it("places a stencil at the drop point", async () => {
        const { added, drop, island } = await dropOn();
        drop(["application/x-ac-stencil"], JSON.stringify({ group: "G", id: added.id }));
        await vi.waitFor(() => expect(island.placePicture).toHaveBeenCalledWith({ name: "Lambda", svg: "<svg/>", width: 10, height: 10 }, { x: 30, y: 40 }));
      });

      it.each([
        ["other data", ["text/plain"], "hello"],
        ["an unknown stencil", ["application/x-ac-stencil"], JSON.stringify({ group: "Nope", id: "x" })],
        ["stencil data that is not JSON", ["application/x-ac-stencil"], "not json"],
      ])("ignores %s", async (_name, types, data) => {
        const { drop, island } = await dropOn();
        drop(types, data);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(island.placePicture).not.toHaveBeenCalled();
      });
    });
  });
});
