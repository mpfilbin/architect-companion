// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { serializeGroup } from "../../../src/domain/stencils";
import { StencilStore, type NewStencil } from "../../../src/storage/StencilStore";
import StencilPanel from "../../../src/ui/sketches/StencilPanel.svelte";
import { pickFiles } from "../../../src/services/stencil-import";
import { click, render } from "../../support/svelte";
import { InMemoryFileSystem } from "../../support/doubles/InMemoryFileSystem";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp } from "../../support/vault";

vi.mock("../../../src/services/stencil-import", async (importOriginal) => ({ ...(await importOriginal<object>()), pickFiles: vi.fn() }));
const picked = vi.mocked(pickFiles);

beforeEach(() => {
  resetObsidianStandIn();
  picked.mockReset();
});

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
  const files = new InMemoryFileSystem();
  const store = new StencilStore(files, () => "Stencils");
  for (const [name, items] of Object.entries(options.groups ?? DEFAULT_GROUPS)) await store.addItems(name, items);
  const island = options.island === undefined ? { placePicture: vi.fn(() => true), placeShapes: vi.fn(() => true), captureSelection: vi.fn(async () => null), buildStencilContent: vi.fn(() => shapesContent), isReady: vi.fn(() => true) } : options.island;
  const target = render(StencilPanel, { store, island, hasSelection: options.hasSelection ?? false }, realUiPorts(env));
  await vi.waitFor(() => expect(target.querySelector(".ac-stencil-group, .ac-stencil-empty")).not.toBeNull());
  return { env, files, store, island: island as { placePicture: ReturnType<typeof vi.fn>; placeShapes: ReturnType<typeof vi.fn>; captureSelection: ReturnType<typeof vi.fn>; buildStencilContent: ReturnType<typeof vi.fn>; isReady: ReturnType<typeof vi.fn> }, target };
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

/** Switches to fake timers once the panel is up (setup needs real ones), restoring them when the test ends. */
function fakeTimers(): void {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
}
const groupsOf = async (store: StencilStore) => store.groups();

describe("The stencil panel's groups", () => {
  describe("when listing", () => {
    it("puts My stencils first, then groups alphabetically", async () => {
      expect(titles((await setup()).target)).toEqual(["My stencils", "A", "b"]);
    });

    it("collapses a big group", async () => {
      expect(itemsIn((await setup()).target, "A")).toHaveLength(0);
    });

    it("opens a big group when its title is clicked", async () => {
      const { target } = await setup();
      click(groupEl(target, "A").querySelector<HTMLButtonElement>(".ac-stencil-group-title")!);
      expect(itemsIn(target, "A")).toHaveLength(101);
    });

    it("keeps a small group open", async () => {
      expect(itemsIn((await setup()).target, "My stencils")).toHaveLength(2);
    });
  });

  describe("when filtering by name", () => {
    it("matches across groups", async () => {
      const { target } = await setup();
      type(target, "queue");
      expect(titles(target)).toEqual(["b"]);
    });

    it("shows only the groups that match", async () => {
      const { target } = await setup();
      type(target, "S5");
      expect(titles(target)).toEqual(["A"]);
    });

    it("opens a collapsed group that matches", async () => {
      const { target } = await setup();
      type(target, "S5");
      expect(itemsIn(target, "A").length).toBeGreaterThan(0);
    });

    it("says when nothing matches", async () => {
      const { target } = await setup();
      type(target, "zzz");
      expect(target.textContent).toContain("No stencils match");
    });
  });

  describe("when there are no stencils", () => {
    it("shows a hint", async () => {
      expect((await setup({ groups: {} })).target.textContent).toContain("No stencils yet");
    });
  });

  describe("when changed outside the panel", () => {
    const fresh = serializeGroup({ name: "Fresh", items: [{ id: "f1", name: "F", kind: "picture", svg: "<svg/>", width: 1, height: 1 }] });
    const outside = async () => {
      const world = await setup({ groups: { "My stencils": [picture("Lambda")] } });
      fakeTimers();
      world.files.seed("Stencils/new.stencils.json", fresh);
      await vi.advanceTimersByTimeAsync(300);
      return world;
    };

    it("shows a group added there", async () => {
      const { target } = await outside();
      await vi.waitFor(() => expect(titles(target)).toContain("Fresh"));
    });

    it("drops a group deleted there", async () => {
      const { store, target } = await outside();
      await vi.waitFor(() => expect(titles(target)).toContain("Fresh"));
      await store.deleteGroup("Fresh"); // as if done from another tab
      await vi.advanceTimersByTimeAsync(300);
      await vi.waitFor(() => expect(titles(target)).not.toContain("Fresh"));
    });
  });
});

describe("A stencil in the panel", () => {
  describe("when clicked", () => {
    it("places a picture", async () => {
      const { target, island } = await setup();
      click(item(target, "Lambda"));
      expect(island.placePicture).toHaveBeenCalledWith({ name: "Lambda", svg: "<svg/>", width: 10, height: 10 });
    });

    it("places saved shapes", async () => {
      const { target, island } = await setup();
      click(item(target, "Order service"));
      expect(island.placeShapes).toHaveBeenCalledWith(shapesContent);
    });

    // tldraw structuredClones the assets it is given; a Svelte $state proxy cannot be cloned.
    it("hands tldraw shapes it can clone", async () => {
      const { target, island } = await setup();
      click(item(target, "Order service"));
      expect(() => structuredClone(island.placeShapes.mock.calls[0][0])).not.toThrow();
    });
  });

  describe("when a picture is shown", () => {
    it("is a data-URL image", async () => {
      const { target } = await setup();
      expect(item(target, "Lambda").querySelector("img")!.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("is never markup", async () => {
      expect((await setup()).target.querySelector("svg")).toBeNull();
    });
  });

  describe("when dragged", () => {
    it("carries its identity", async () => {
      const { target, store } = await setup();
      const data = new Map<string, string>();
      const event = new Event("dragstart", { bubbles: true });
      Object.defineProperty(event, "dataTransfer", { value: { setData: (k: string, v: string) => data.set(k, v), effectAllowed: "" } });
      item(target, "Lambda").dispatchEvent(event);
      const lambda = (await groupsOf(store)).find((g) => g.name === "My stencils")!.items.find((i) => i.name === "Lambda")!;
      expect(JSON.parse(data.get("application/x-ac-stencil")!)).toEqual({ group: "My stencils", id: lambda.id });
    });
  });

  describe("while the editor is not ready", () => {
    it("is disabled", async () => {
      expect(item((await setup({ island: null })).target, "Lambda").disabled).toBe(true);
    });

    it("does nothing, without error, when clicked", async () => {
      const { target } = await setup({ island: null });
      click(item(target, "Lambda"));
      expect(notices).toEqual([]);
    });
  });

  describe("when renamed", () => {
    const renaming = async (to: string) => {
      const world = await setup();
      click(action(world.target, "Rename Lambda"));
      settingNamed("Name").texts[0].change(to);
      await settingNamed("Rename").buttons[0].click();
      return world;
    };

    it("takes the new name", async () => {
      const { target } = await renaming("Alpha");
      await vi.waitFor(() => expect(names(target)).toContain("Alpha"));
    });

    describe("to a name that is taken", () => {
      it("says so", async () => {
        await renaming("Order service");
        expect(notices.some((n) => n.includes("already exists"))).toBe(true);
      });

      it("keeps the old name", async () => {
        const { target } = await renaming("Order service");
        expect(names(target)).toContain("Lambda");
      });
    });
  });

  describe("when deleted", () => {
    it("goes", async () => {
      const { target } = await setup();
      click(action(target, "Delete Lambda"));
      await vi.waitFor(() => expect(names(target)).not.toContain("Lambda"));
    });
  });
});

describe("A group in the panel", () => {
  describe("when deleted", () => {
    const asked = async () => {
      const world = await setup();
      click(action(world.target, "Delete group My stencils"));
      return world;
    };

    it("names how many stencils go with it", async () => {
      await asked();
      expect(modals.at(-1)!.contentEl.textContent).toContain("2 stencils");
    });

    it("stays when cancelled", async () => {
      const { target } = await asked();
      await settingNamed("Delete").buttons[0].click();
      expect(titles(target)).toContain("My stencils");
    });

    it("goes when confirmed", async () => {
      const { target } = await asked();
      await settingNamed("Delete").buttons[1].click();
      await vi.waitFor(() => expect(titles(target)).not.toContain("My stencils"));
    });
  });

  describe("when renamed", () => {
    it("takes the new name", async () => {
      const { target } = await setup();
      click(action(target, "Rename group b"));
      settingNamed("Name").texts[0].change("Queues");
      await settingNamed("Rename").buttons[0].click();
      await vi.waitFor(() => expect(titles(target)).toContain("Queues"));
    });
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

describe("Importing a library into the panel", () => {
  /** The panel with a library file queued in the picker, and Import library pressed. */
  const importing = async (file: File, options: Parameters<typeof setup>[0] = { groups: {} }) => {
    const world = await setup(options);
    picked.mockResolvedValue([file]);
    click(button(world.target, ".ac-stencil-import"));
    return world;
  };

  describe("as pictures", () => {
    const imported = async () => {
      const world = await importing(libraryFile("AWS Architecture Icons.excalidrawlib", 3));
      await importAs("pictures");
      await vi.waitFor(() => expect(notices).toContain("Imported 3 stencils into AWS Architecture Icons"));
      return world;
    };

    it("reports it", async () => {
      await imported();
      expect(notices).toContain("Imported 3 stencils into AWS Architecture Icons");
    });

    it("saves a library as its own group", async () => {
      const { store } = await imported();
      expect((await groupsOf(store)).find((g) => g.name === "AWS Architecture Icons")!.items).toHaveLength(3);
    });

    it("shows the new group", async () => {
      const { target } = await imported();
      await vi.waitFor(() => expect(titles(target)).toContain("AWS Architecture Icons"));
    });

    it("reports skipped items", async () => {
      await importing(libraryFile("Mixed.excalidrawlib", 2, 1));
      await importAs("pictures");
      await vi.waitFor(() => expect(notices).toContain("Imported 2 of 3 stencils into Mixed; 1 skipped"));
    });

    describe("when the group already exists", () => {
      const existing = { groups: { Icons: [picture("A"), picture("B"), picture("C")] } };
      const replacing = async () => {
        const world = await importing(libraryFile("Icons.excalidrawlib", 2), existing);
        await importAs("pictures");
        await vi.waitFor(() => expect(modals.at(-1)!.contentEl.textContent).toContain("Icons"));
        return world;
      };

      it("asks before replacing it", async () => {
        await replacing();
        expect(modals.at(-1)!.contentEl.textContent).toContain("Icons");
      });

      it("keeps it when cancelled", async () => {
        const { store } = await replacing();
        await settingNamed("Replace").buttons[0].click();
        await settle();
        expect((await groupsOf(store))[0].items).toHaveLength(3);
      });

      it("replaces it when confirmed", async () => {
        const { store } = await replacing();
        await settingNamed("Replace").buttons[1].click();
        await vi.waitFor(async () => expect((await groupsOf(store))[0].items).toHaveLength(2));
      });
    });

    describe("when nothing in it can be drawn", () => {
      const empty = async () => {
        const world = await importing(libraryFile("empty.excalidrawlib", 0, 2));
        await importAs("pictures");
        await vi.waitFor(() => expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true));
        return world;
      };

      it("says so", async () => {
        await empty();
        expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true);
      });

      it("writes no file", async () => {
        expect((await empty()).files.files()).toHaveLength(0);
      });
    });
  });

  describe("when the file picker is cancelled", () => {
    const cancelled = async (selector: string) => {
      const { target } = await setup({ groups: {} });
      picked.mockResolvedValue([]);
      click(button(target, selector));
      await settle();
    };

    it.each([[".ac-stencil-import"], [".ac-stencil-add-svg"]])("does nothing for %s", async (selector) => {
      await cancelled(selector);
      expect([notices, modals]).toEqual([[], []]);
    });
  });

  describe("of a diagram", () => {
    const diagram = () => importing(diagramLibraryFile("Decision flow control.excalidrawlib"));
    const dialog = async () => {
      const world = await diagram();
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      return world;
    };

    describe("as editable shapes", () => {
      const imported = async () => {
        const world = await dialog();
        await settingNamed("Import").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control"));
        return world;
      };

      it("is suggested for diagram shapes", async () => {
        await dialog();
        expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("shapes");
      });

      it("saves saved-shapes stencils", async () => {
        const { store } = await imported();
        expect((await groupsOf(store))[0].items[0]).toMatchObject({ kind: "shapes", name: "Item 1" });
      });

      it("builds the shapes from the diagram's elements", async () => {
        const { island } = await imported();
        const spec = island.buildStencilContent.mock.calls[0][0] as { shapes: { type: string }[] };
        expect(spec.shapes.map((s) => s.type).sort()).toEqual(["arrow", "geo", "geo", "text"]);
      });

      it("binds the arrow at both ends", async () => {
        const { island } = await imported();
        expect((island.buildStencilContent.mock.calls[0][0] as { bindings: unknown[] }).bindings).toHaveLength(2);
      });
    });

    describe("when the dialog is closed", () => {
      const closed = async () => {
        const world = await dialog();
        modals[0].close();
        await settle();
        return world;
      };

      it("reports nothing", async () => {
        await closed();
        expect(notices).toEqual([]);
      });

      it("writes nothing", async () => {
        expect((await closed()).files.files()).toHaveLength(0);
      });
    });

    describe("when the editor is not ready", () => {
      const options = () => [...settingNamed("Import as").dropdowns[0].options].map(([value]) => value);

      it("offers only pictures when there is no editor", async () => {
        await importing(diagramLibraryFile("Decision flow control.excalidrawlib"), { groups: {}, island: null });
        await vi.waitFor(() => expect(modals).toHaveLength(1));
        expect(options()).toEqual(["pictures"]);
      });

      describe("while the editor exists but is not ready yet", () => {
        const waiting = async () => {
          const { island, target } = await setup({ groups: {} });
          island.isReady.mockReturnValue(false);
          picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
          click(button(target, ".ac-stencil-import"));
          await vi.waitFor(() => expect(modals).toHaveLength(1));
        };

        it("offers only pictures", async () => {
          await waiting();
          expect(options()).toEqual(["pictures"]);
        });

        it("explains why", async () => {
          await waiting();
          expect(modals[0].contentEl.textContent).toContain("Editable shapes need the sketch editor to be ready.");
        });
      });
    });

    describe("when no shapes can be built", () => {
      const refused = async () => {
        const world = await setup({ groups: {} });
        world.island.buildStencilContent.mockReturnValue(null);
        picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
        click(button(world.target, ".ac-stencil-import"));
        await importAs("shapes");
        await vi.waitFor(() => expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true));
        return world;
      };

      it("says so", async () => {
        await refused();
        expect(notices.some((n) => n.includes("nothing that can be drawn"))).toBe(true);
      });

      it("writes nothing", async () => {
        expect((await refused()).files.files()).toHaveLength(0);
      });
    });

    describe.each([["shapes"], ["both"]] as const)("when the editor stops being ready after choosing %s", (mode) => {
      const lost = async () => {
        const world = await setup({ groups: {} });
        world.island.isReady.mockReturnValueOnce(true).mockReturnValue(false);
        picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
        click(button(world.target, ".ac-stencil-import"));
        await importAs(mode);
        await vi.waitFor(() => expect(notices.some((n) => n.includes("not ready"))).toBe(true));
        return world;
      };

      it("stops with a notice", async () => {
        await lost();
        expect(notices.some((n) => n.includes("not ready"))).toBe(true);
      });

      it("writes nothing", async () => {
        expect((await lost()).files.files()).toHaveLength(0);
      });
    });

    describe("as both versions", () => {
      const both = async (island?: (i: { buildStencilContent: ReturnType<typeof vi.fn> }) => void) => {
        const world = await setup({ groups: {} });
        island?.(world.island);
        picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
        click(button(world.target, ".ac-stencil-import"));
        await importAs("both");
        return world;
      };

      describe("when both can be built", () => {
        const built = async () => {
          const world = await both();
          await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures and editable shapes)"));
          return world;
        };

        it("reports both", async () => {
          await built();
          expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures and editable shapes)");
        });

        it("shows the suggested view for a diagram library", async () => {
          expect((await groupsOf((await built()).store))[0].view).toBe("shapes");
        });

        it("pairs the picture with its shapes", async () => {
          expect((await groupsOf((await built()).store))[0].items.map((i) => [i.kind, i.pair])).toEqual([["picture", "p0"], ["shapes", "p0"]]);
        });

        it("builds the shapes", async () => {
          expect((await built()).island.buildStencilContent).toHaveBeenCalled();
        });
      });

      describe("when only pictures can be built", () => {
        const picturesOnly = async () => {
          const world = await both((island) => island.buildStencilContent.mockReturnValue(null));
          await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures only; editable shapes could not be built)"));
          return world;
        };

        it("says so", async () => {
          await picturesOnly();
          expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures only; editable shapes could not be built)");
        });

        it("sets no view", async () => {
          expect((await groupsOf((await picturesOnly()).store))[0].view).toBeUndefined();
        });

        it("saves unpaired pictures", async () => {
          expect((await groupsOf((await picturesOnly()).store))[0].items.map((i) => [i.kind, i.pair])).toEqual([["picture", undefined]]);
        });

        it("keeps the group a plain version 1 one", async () => {
          const { files } = await picturesOnly();
          expect(JSON.parse(files.text("Stencils/decision-flow-control.stencils.json")!).version).toBe(1);
        });
      });
    });
  });

  describe("of line art", () => {
    it("suggests pictures", async () => {
      const line = { ...rectElement, type: "line", points: [[0, 0], [10, 10]] };
      await importing(new File([JSON.stringify({ type: "excalidrawlib", version: 1, library: [[line, line, line, rectElement]] })], "Logos.excalidrawlib"));
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      expect(settingNamed("Import as").dropdowns[0].getValue()).toBe("pictures");
    });
  });
});

describe("Adding SVG files in the panel", () => {
  const adding = async () => {
    const world = await setup({ groups: {} });
    picked.mockResolvedValue([svgFile("Lambda.svg"), svgFile("bad.svg", "<svg")]);
    click(button(world.target, ".ac-stencil-add-svg"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    return world;
  };

  it("proposes the SVG icons group", async () => {
    await adding();
    expect(settingNamed("Group").texts[0].getValue()).toBe("SVG icons");
  });

  describe("once added", () => {
    const added = async () => {
      const world = await adding();
      await settingNamed("Add").buttons[0].click();
      await vi.waitFor(() => expect(notices).toContain("Added 1 SVG file to SVG icons; 1 skipped"));
      return world;
    };

    it("saves the good files as stencils", async () => {
      const { store } = await added();
      expect((await groupsOf(store))[0].items.map((i) => i.name)).toEqual(["Lambda"]);
    });

    it("reports what it skipped", async () => {
      await added();
      expect(notices).toContain("Added 1 SVG file to SVG icons; 1 skipped");
    });
  });
});

describe("Saving the selection from the panel", () => {
  const saving = async (capture?: unknown) => {
    const world = await setup({ groups: {}, hasSelection: true });
    world.island.captureSelection.mockResolvedValue(capture ?? { content: shapesContent, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });
    click(button(world.target, ".ac-stencil-save"));
    await vi.waitFor(() => expect(modals).toHaveLength(1));
    return world;
  };

  it("proposes My stencils", async () => {
    await saving();
    expect(settingNamed("Group").texts[0].getValue()).toBe("My stencils");
  });

  describe("once named and saved", () => {
    const saved = async () => {
      const world = await saving();
      settingNamed("Name").texts[0].change("Order service");
      await settingNamed("Save").buttons[0].click();
      await vi.waitFor(async () => expect((await groupsOf(world.store))[0]?.items).toHaveLength(1));
      return world;
    };

    it("saves editable shapes", async () => {
      expect((await groupsOf((await saved()).store))[0].items[0]).toMatchObject({ name: "Order service", kind: "shapes", width: 50 });
    });

    it("closes the dialog", async () => {
      await saved();
      expect(modals[0].isOpen).toBe(false);
    });
  });

  describe("without a name", () => {
    it("says a name is needed", async () => {
      await saving();
      await settingNamed("Save").buttons[0].click();
      expect(notices.some((n) => n.includes("name"))).toBe(true);
    });
  });

  describe("when the stencil is too large", () => {
    const large = async () => {
      const world = await saving({ content: { pad: "x".repeat(2 * 1024 * 1024) }, thumbnail: "data:image/png;base64,AA==", width: 50, height: 40 });
      settingNamed("Name").texts[0].change("Big");
      await settingNamed("Save").buttons[0].click();
      return world;
    };

    it("says so", async () => {
      await large();
      expect(notices.some((n) => n.includes("too large"))).toBe(true);
    });

    it("keeps the dialog open", async () => {
      await large();
      expect(modals[0].isOpen).toBe(true);
    });

    it("writes nothing", async () => {
      expect((await large()).files.files()).toHaveLength(0);
    });
  });

  describe("the Save selection button", () => {
    it("is disabled without a selection", async () => {
      expect(button((await setup({ groups: {}, hasSelection: false })).target, ".ac-stencil-save").disabled).toBe(true);
    });

    it("is disabled without an editor", async () => {
      expect(button((await setup({ groups: {}, hasSelection: true, island: null })).target, ".ac-stencil-save").disabled).toBe(true);
    });

    it("is enabled with both", async () => {
      expect(button((await setup({ groups: {}, hasSelection: true })).target, ".ac-stencil-save").disabled).toBe(false);
    });
  });
});

describe("The stencil panel's action buttons", () => {
  const actions = async () => [...(await setup({ groups: {} })).target.querySelectorAll<HTMLButtonElement>(".ac-stencil-actions button")];

  it("are named for their tooltips", async () => {
    expect((await actions()).map((b) => b.getAttribute("aria-label"))).toEqual(["Import library…", "Add SVG files…", "Save selection…"]);
  });

  it("are icons", async () => {
    expect((await actions()).map((b) => b.querySelector("[data-icon]")?.getAttribute("data-icon"))).toEqual(["folder-input", "image-plus", "bookmark-plus"]);
  });

  it("have no text", async () => {
    expect((await actions()).map((b) => b.textContent?.trim())).toEqual(["", "", ""]);
  });

  it("are styled as clickable icons", async () => {
    expect((await actions()).every((b) => b.classList.contains("clickable-icon"))).toBe(true);
  });
});

/** A group "Flow": a Condition pair (picture and editable shapes) and a Solo picture, showing pictures. */
async function setupFlow() {
  return setup({ groups: { Flow: [{ ...picture("Condition"), pair: "p0" }, { ...shapes("Condition"), pair: "p0" }, picture("Solo")] } });
}

/** The panel over a group file written by hand. */
async function setupWithFile(text: string) {
  const env = makeApp();
  const files = new InMemoryFileSystem().seed("Stencils/odd.stencils.json", text);
  const store = new StencilStore(files, () => "Stencils");
  const island = { placePicture: vi.fn(() => true), placeShapes: vi.fn(() => true), captureSelection: vi.fn(async () => null), buildStencilContent: vi.fn(() => shapesContent), isReady: vi.fn(() => true) };
  const target = render(StencilPanel, { store, island, hasSelection: false }, realUiPorts(env));
  await vi.waitFor(() => expect(target.querySelector(".ac-stencil-group, .ac-stencil-empty")).not.toBeNull());
  return { env, files, store, island, target };
}

const viewButton = (target: HTMLElement, group: string, view: "pictures" | "shapes") => groupEl(target, group).querySelector<HTMLButtonElement>(`.ac-stencil-view-${view}`);

describe("The stencil panel's versions", () => {
  describe("for a group without pairs", () => {
    it("shows no switch", async () => {
      const { target } = await setup({ groups: { "My stencils": [picture("Lambda")] } });
      expect(viewButton(target, "My stencils", "pictures")).toBeNull();
    });
  });

  describe("for a group with pairs", () => {
    it("lists the version of the chosen view", async () => {
      expect(names((await setupFlow()).target)).toEqual(["Condition", "Solo"]);
    });

    it("shows pictures by default", async () => {
      expect(viewButton((await setupFlow()).target, "Flow", "pictures")!.getAttribute("aria-pressed")).toBe("true");
    });

    it("does not show shapes by default", async () => {
      expect(viewButton((await setupFlow()).target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("false");
    });

    it("counts the stencils in the header", async () => {
      expect(groupEl((await setupFlow()).target, "Flow").querySelector(".ac-stencil-group-header")!.textContent).toContain("2");
    });

    describe("the switch", () => {
      it("is not in the group's header", async () => {
        expect(groupEl((await setupFlow()).target, "Flow").querySelector(".ac-stencil-group-header .ac-stencil-view")).toBeNull();
      });

      it("sits after the header", async () => {
        const group = groupEl((await setupFlow()).target, "Flow");
        const strip = group.querySelector(".ac-stencil-view")!;
        expect(group.querySelector(".ac-stencil-group-header")!.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("sits before the stencils", async () => {
        const group = groupEl((await setupFlow()).target, "Flow");
        const strip = group.querySelector(".ac-stencil-view")!;
        expect(strip.compareDocumentPosition(group.querySelector(".ac-stencil-grid")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("is hidden while the group is collapsed", async () => {
        const { target } = await setupFlow();
        click(groupEl(target, "Flow").querySelector<HTMLButtonElement>(".ac-stencil-group-title")!);
        expect(viewButton(target, "Flow", "pictures")).toBeNull();
      });

      it("returns when the group is opened again", async () => {
        const { target } = await setupFlow();
        const title = () => groupEl(target, "Flow").querySelector<HTMLButtonElement>(".ac-stencil-group-title")!;
        click(title());
        click(title());
        expect(viewButton(target, "Flow", "pictures")).not.toBeNull();
      });
    });

    describe("when the view is switched", () => {
      const switched = async () => {
        const world = await setupFlow();
        click(item(world.target, "Condition"));
        click(viewButton(world.target, "Flow", "shapes")!);
        await vi.waitFor(() => expect(viewButton(world.target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("true"));
        return world;
      };

      it("placed the picture before switching", async () => {
        expect((await switched()).island.placePicture).toHaveBeenCalledTimes(1);
      });

      it("saves the view with the group", async () => {
        const { store } = await switched();
        await vi.waitFor(async () => expect((await groupsOf(store))[0].view).toBe("shapes"));
      });

      it("lists the same names", async () => {
        expect(names((await switched()).target)).toEqual(["Condition", "Solo"]);
      });

      it("places the version it shows", async () => {
        const { target, island } = await switched();
        click(item(target, "Condition"));
        expect(island.placeShapes).toHaveBeenCalledTimes(1);
      });
    });

    describe("when searched", () => {
      it("matches only the visible version", async () => {
        const { target } = await setupFlow();
        type(target, "condition");
        expect(names(target)).toEqual(["Condition"]);
      });
    });

    describe("when a stencil is renamed", () => {
      it("renames both versions", async () => {
        const { target, store } = await setupFlow();
        click(action(target, "Rename Condition"));
        settingNamed("Name").texts[0].change("Decision");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(async () => expect((await groupsOf(store))[0].items.map((i) => i.name)).toEqual(["Decision", "Decision", "Solo"]));
      });
    });

    describe("when a stencil is deleted", () => {
      it("deletes both versions", async () => {
        const { target, store } = await setupFlow();
        click(action(target, "Delete Condition"));
        await vi.waitFor(async () => expect((await groupsOf(store))[0].items.map((i) => i.name)).toEqual(["Solo"]));
      });
    });

    describe("when the view is changed outside the panel", () => {
      it("follows it", async () => {
        const { store, target } = await setupFlow();
        fakeTimers();
        await store.setView("Flow", "shapes"); // as if from another tab
        await vi.advanceTimersByTimeAsync(300);
        await vi.waitFor(() => expect(viewButton(target, "Flow", "shapes")!.getAttribute("aria-pressed")).toBe("true"));
      });
    });
  });

  describe("for a stencil whose pair id dangles", () => {
    const odd = () => setupWithFile(serializeGroup({ name: "Odd", view: "shapes", items: [{ id: "a", name: "Lonely", kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: "p0" }] }));

    it("never hides it", async () => {
      expect(names((await odd()).target)).toEqual(["Lonely"]);
    });

    it("shows no switch for it", async () => {
      expect(viewButton((await odd()).target, "Odd", "pictures")).toBeNull();
    });

    it("leaves the file alone", async () => {
      expect((await odd()).files.files()).toHaveLength(1);
    });
  });
});
