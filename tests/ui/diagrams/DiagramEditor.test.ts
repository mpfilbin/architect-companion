// @vitest-environment jsdom
import { flushSync } from "svelte";
import { undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { menus, mermaidStub, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
const outside = vi.hoisted(() => ({ save: null as null | ((request: unknown) => Promise<unknown>) }));
vi.mock("../../../src/services/save-outside", async (importOriginal) => ({ ...(await importOriginal<object>()), resolveSaveOutside: () => outside.save }));
import DiagramEditor from "../../../src/ui/diagrams/DiagramEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { stubCanvas } from "../../support/canvas";
import { click, render } from "../../support/svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

/** Opens a menu of the bar and chooses one of its entries, as a click does. */
function choose(target: HTMLElement, menu: "diagram" | "tools", entry: string): unknown {
  click(target.querySelector<HTMLButtonElement>(`.ac-menu-${menu}`)!);
  return menus.at(-1)!.choose(entry);
}

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const SOURCE = "@startuml\n@enduml\n";

async function setup(file = "flow.puml", source = SOURCE, layout: "beside" | "below" = "beside", split: { beside?: number; below?: number } = {}, save: typeof outside.save = null) {
  outside.save = save;
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const doc = await project.store.readDiagram(file);
  const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
  const plugin = { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request), openSettings: vi.fn(), settings: { diagramEditorLayout: layout, diagramEditorSplit: { beside: split.beside ?? 0.5, below: split.below ?? 0.5 } }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const onclose = vi.fn();
  const target = render(DiagramEditor, { host, project, doc, onclose }, realUiPorts(env, plugin));
  return { env, project, target, onclose, request, plugin };
}
type World = Awaited<ReturnType<typeof setup>>;

const content = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-source .cm-content")!;
const sourceView = (target: HTMLElement) => EditorView.findFromDOM(content(target))!;
const check = (target: HTMLElement) => target.querySelector(".ac-check-result");
/** Presses Tab in the source, which inserts two spaces, so edits the source. */
function tab(target: HTMLElement): void {
  content(target).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
  flushSync();
}
/** Switches to fake timers once the editor is up (setup needs real ones), restoring them when the test ends. */
function fakeTimers(): void {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
}
const lineOfCursor = (target: HTMLElement) => {
  const view = sourceView(target);
  return view.state.doc.lineAt(view.state.selection.main.head).number;
};

describe("The diagram editor's source", () => {
  it("shows the title", async () => {
    expect((await setup()).target.querySelector("h2")?.textContent).toBe("Flow");
  });

  it("shows the diagram type", async () => {
    expect((await setup()).target.textContent).toContain("PlantUML");
  });

  it("labels the source for assistive technology", async () => {
    expect(content((await setup()).target).getAttribute("aria-label")).toBe("Diagram source");
  });

  it("inserts two spaces for Tab", async () => {
    const { target } = await setup();
    tab(target);
    expect(content(target).textContent!.startsWith("  @startuml")).toBe(true);
  });

  it("highlights the source", async () => {
    expect((await setup()).target.querySelector(".ac-source .ac-tok-meta")?.textContent).toBe("@startuml");
  });

  describe("when the file changes on disk", () => {
    const changed = async () => {
      const world = await setup();
      await world.env.vault.seed("P/diagrams/flow.puml", "@startuml\nactor A\n@enduml\n");
      await world.project.reload();
      await vi.waitFor(() => expect(content(world.target).textContent).toBe("@startumlactor A@enduml"));
      return world;
    };

    it("shows the change", async () => {
      expect(content((await changed()).target).textContent).toBe("@startumlactor A@enduml");
    });

    it("shows no conflict banner", async () => {
      expect((await changed()).target.querySelector(".ac-banner")).toBeNull();
    });

    it("does not save it back", async () => {
      expect((await changed()).env.vault.text("P/diagrams/flow.puml")).toBe("@startuml\nactor A\n@enduml\n");
    });
  });

  describe("when a CRLF file opens", () => {
    it("shows one line break per line", async () => {
      const { target } = await setup("flow.mmd", "graph TD\r\n  A-->B\r\n");
      expect(content(target).querySelectorAll(".cm-line")).toHaveLength(3);
    });

    it("adds no line break with the first edit", async () => {
      const { env, target } = await setup("flow.mmd", "graph TD\r\n  A-->B\r\n");
      tab(target);
      await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.mmd")).toBe("  graph TD\n  A-->B\n"));
    });
  });

  describe("after a reload from disk", () => {
    const reloaded = async () => {
      const world = await setup("flow.mmd", "graph TD\n");
      tab(world.target);
      await vi.waitFor(() => expect(world.env.vault.text("P/diagrams/flow.mmd")).toBe("  graph TD\n"));
      await world.env.vault.seed("P/diagrams/flow.mmd", "graph LR\n  A-->B\n");
      await world.project.reload();
      await vi.waitFor(() => expect(content(world.target).textContent).toBe("graph LR  A-->B"));
      return world;
    };

    it("does not offer to undo it, so it cannot be undone over the newer file", async () => {
      expect(undo(sourceView((await reloaded()).target))).toBe(false);
    });

    it("keeps showing the newer file", async () => {
      const { target } = await reloaded();
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(content(target).textContent).toBe("graph LR  A-->B");
    });

    it("leaves the newer file on disk", async () => {
      const { env } = await reloaded();
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(env.vault.text("P/diagrams/flow.mmd")).toBe("graph LR\n  A-->B\n");
    });
  });

  describe("when Find is pressed while the source has focus", () => {
    const focused = async () => {
      const world = await setup("flow.dot", "digraph {\n a -> b\n}\n");
      const keymap = (world.env.app as unknown as { keymap: { scopes: { press(key: string, event: KeyboardEvent, modifiers?: string[]): unknown }[] } }).keymap;
      content(world.target).dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      return { ...world, keymap };
    };

    it("takes the key from Obsidian's hotkeys", async () => {
      expect((await focused()).keymap.scopes).toHaveLength(1);
    });

    it("lets nothing else handle it", async () => {
      const { keymap } = await focused();
      expect(keymap.scopes[0].press("f", new KeyboardEvent("keydown", { key: "f" }), ["Mod"])).toBe(false);
    });

    it("opens the search panel", async () => {
      const { keymap, target } = await focused();
      keymap.scopes[0].press("f", new KeyboardEvent("keydown", { key: "f" }), ["Mod"]);
      expect(target.querySelector(".ac-source .cm-search")).not.toBeNull();
    });

    it("gives the key back when focus leaves", async () => {
      const { keymap, target } = await focused();
      content(target).dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: document.body }));
      expect(keymap.scopes).toHaveLength(0);
    });
  });
});

describe("Validating and formatting in the diagram editor", () => {
  describe("when validated on request", () => {
    const validated = async () => {
      const world = await setup("flow.dot", "digraph {\na\n}\n");
      choose(world.target, "tools", "Validate");
      await vi.waitFor(() => expect(check(world.target)?.textContent).toBe("Valid."));
      return world;
    };

    it("says it is valid", async () => {
      expect(check((await validated()).target)?.textContent).toBe("Valid.");
    });

    it("leaves the source as it was", async () => {
      expect(content((await validated()).target).textContent).toBe("digraph {a}");
    });

    it("saves nothing", async () => {
      expect((await validated()).env.vault.text("P/diagrams/flow.dot")).toBe("digraph {\na\n}\n");
    });

    it("drops the message when the source changes", async () => {
      const { target } = await validated();
      tab(target);
      expect(check(target)).toBeNull();
    });
  });

  describe("when formatted on request", () => {
    const formatted = async () => {
      const world = await setup("flow.dot", "digraph {\na\n}\n");
      choose(world.target, "tools", "Format");
      await vi.waitFor(() => expect(check(world.target)?.textContent).toBe("Source formatted."));
      return world;
    };

    it("says it formatted the source", async () => {
      expect(check((await formatted()).target)?.textContent).toBe("Source formatted.");
    });

    it("shows the formatted source", async () => {
      expect(content((await formatted()).target).textContent).toBe("digraph {  a}");
    });

    it("saves it", async () => {
      const { env } = await formatted();
      await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.dot")).toBe("digraph {\n  a\n}\n"));
    });

    it("drops the message when the source changes again", async () => {
      const { target } = await formatted();
      tab(target);
      expect(check(target)).toBeNull();
    });
  });

  describe("when a render fails and is about a line", () => {
    const failed = async () => {
      const world = await setup("flow.puml", "@startuml\nA -> B\nthis is wrong ][\n@enduml\n");
      world.request.mockResolvedValue({ status: 400, text: "Syntax Error? (Assumed diagram type: sequence) (line: 3)", arrayBuffer: enc("") });
      const lines = () => [...world.target.querySelectorAll(".ac-source .cm-line")];
      await vi.waitFor(() => expect(lines()[2]?.classList.contains("ac-source-error-line")).toBe(true), { timeout: 3000 });
      return { ...world, lines };
    };

    it("marks that line in the source", async () => {
      const { lines } = await failed();
      expect(lines()[2].classList.contains("ac-source-error-line")).toBe(true);
    });

    it("marks only that line", async () => {
      const { lines } = await failed();
      expect(lines().filter((line) => line.classList.contains("ac-source-error-line"))).toHaveLength(1);
    });

    it("goes there from the error", async () => {
      const { target } = await failed();
      click(target.querySelector<HTMLButtonElement>(".ac-preview-error .ac-goto-line")!);
      expect(lineOfCursor(target)).toBe(3);
    });

    it("focuses the source when it goes there", async () => {
      const { target } = await failed();
      click(target.querySelector<HTMLButtonElement>(".ac-preview-error .ac-goto-line")!);
      expect(sourceView(target).hasFocus).toBe(true);
    });
  });

  describe("when Validate finds a line wrong", () => {
    const wrong = async () => {
      const world = await setup("flow.dot", "digraph {\n a -> b\n b -> -> c\n}\n");
      world.request.mockResolvedValue({ status: 400, text: "Error: <stdin>: syntax error in line 3 near '->'", arrayBuffer: enc("") });
      choose(world.target, "tools", "Validate");
      await vi.waitFor(() => expect(world.target.querySelector(".ac-check-result .ac-goto-line")).not.toBeNull());
      return world;
    };

    it("offers to go to the line", async () => {
      expect((await wrong()).target.querySelector(".ac-check-result .ac-goto-line")?.textContent).toBe("Go to line 3");
    });

    it("marks the line", async () => {
      const { target } = await wrong();
      expect(target.querySelectorAll(".ac-source .cm-line")[2].classList.contains("ac-source-error-line")).toBe(true);
    });

    it("goes there when asked", async () => {
      const { target } = await wrong();
      click(target.querySelector<HTMLButtonElement>(".ac-check-result .ac-goto-line")!);
      expect(lineOfCursor(target)).toBe(3);
    });
  });

  describe("the result message", () => {
    const validating = async (fail = false) => {
      const world = await setup("flow.dot", "digraph {\n}\n");
      fakeTimers();
      if (fail) {
        world.request.mockResolvedValue({ status: 400, text: "syntax error", arrayBuffer: enc("") });
        // The Kroki client caches good renders, so only changed source reaches the server again.
        tab(world.target);
      }
      choose(world.target, "tools", "Validate");
      await vi.advanceTimersByTimeAsync(0);
      flushSync();
      return world;
    };

    describe("for a success", () => {
      it("is a status", async () => {
        expect(check((await validating()).target)?.getAttribute("role")).toBe("status");
      });

      it("shows Valid", async () => {
        expect(check((await validating()).target)?.textContent).toBe("Valid.");
      });

      it("goes after a short delay", async () => {
        const { target } = await validating();
        await vi.advanceTimersByTimeAsync(4000);
        flushSync();
        expect(check(target)).toBeNull();
      });
    });

    describe("for an error", () => {
      const failed = async () => {
        const world = await validating(true);
        await vi.advanceTimersByTimeAsync(10_000);
        flushSync();
        return world;
      };

      it("stays", async () => {
        expect(check((await failed()).target)?.textContent).toContain("syntax error");
      });

      it("is an alert", async () => {
        expect(check((await failed()).target)?.getAttribute("role")).toBe("alert");
      });
    });
  });

  describe("while a check is running", () => {
    const running = async () => {
      const world = await setup("flow.dot", "digraph {\n}\n");
      let release: (value: { status: number; text: string; arrayBuffer: ArrayBuffer }) => void = () => {};
      world.request.mockImplementation(() => new Promise((resolve) => (release = resolve)));
      choose(world.target, "tools", "Validate");
      await vi.waitFor(() => expect(world.target.querySelector(".ac-menubar-status")?.textContent).toBe("Validating…"));
      return { ...world, finish: () => release({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }) };
    };

    it("says it is validating", async () => {
      expect((await running()).target.querySelector(".ac-menubar-status")?.textContent).toBe("Validating…");
    });

    it("announces that as a status", async () => {
      expect((await running()).target.querySelector(".ac-menubar-status")?.getAttribute("role")).toBe("status");
    });

    it("turns the Validate entry off", async () => {
      const { target } = await running();
      click(target.querySelector<HTMLButtonElement>(".ac-menu-tools")!);
      expect(menus.at(-1)!.items[0].disabled).toBe(true);
    });

    it("stops saying so when the check is done", async () => {
      const { target, finish } = await running();
      finish();
      await vi.waitFor(() => expect(target.querySelector(".ac-menubar-status")).toBeNull());
    });

    it("keeps the status beside the menubar, not inside it", async () => {
      const { target } = await running();
      expect(target.querySelector(".ac-menubar .ac-menubar-status")).toBeNull();
    });

    it("puts the status in the menubar's row", async () => {
      const { target } = await running();
      expect(target.querySelector(".ac-menubar-row > .ac-menubar-status")).not.toBeNull();
    });
  });
});

describe("Copying a diagram from the editor", () => {
  /** Stands in for the clipboard and canvas, restoring the globals when the test ends. */
  const copying = async () => {
    stubCanvas();
    vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, Blob>) {} });
    const board = { write: vi.fn(async () => {}), writeText: vi.fn(async () => {}) };
    Object.defineProperty(navigator, "clipboard", { value: board, configurable: true });
    onTestFinished(() => {
      delete (navigator as unknown as Record<string, unknown>).clipboard;
      vi.unstubAllGlobals();
    });
    return { ...(await setup()), board };
  };

  describe("as SVG text", () => {
    it("says so", async () => {
      const { target } = await copying();
      choose(target, "diagram", "Copy SVG");
      await vi.waitFor(() => expect(notices).toContain("Diagram copied as SVG"));
    });

    it("puts the SVG on the clipboard", async () => {
      const { target, board } = await copying();
      choose(target, "diagram", "Copy SVG");
      await vi.waitFor(() => expect(board.writeText).toHaveBeenCalledWith("<svg/>"));
    });
  });

  describe("as an image", () => {
    it("says so", async () => {
      const { target } = await copying();
      choose(target, "diagram", "Copy image");
      await vi.waitFor(() => expect(notices).toContain("Diagram copied as an image"));
    });

    it("puts an image on the clipboard", async () => {
      const { target, board } = await copying();
      choose(target, "diagram", "Copy image");
      await vi.waitFor(() => expect(board.write).toHaveBeenCalledTimes(1));
    });
  });

  describe("when the diagram does not render", () => {
    it("says why not", async () => {
      const { target, request } = await copying();
      request.mockResolvedValue({ status: 400, text: "syntax error", arrayBuffer: enc("") });
      tab(target);
      choose(target, "diagram", "Copy image");
      await vi.waitFor(() => expect(notices.some((notice) => notice.startsWith("Could not copy the diagram: syntax error"))).toBe(true));
    });
  });
});

describe("Exporting a diagram from the editor", () => {
  describe("outside the vault", () => {
    const exportedOutside = async () => {
      const save = vi.fn(async () => ({ status: "saved", path: "/Users/me/out/flow.puml.svg" }));
      const world = await setup("flow.puml", SOURCE, "beside", {}, save);
      await world.env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
      choose(world.target, "diagram", "Export…");
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      return { ...world, save };
    };

    it("asks the Save dialog, with a default name and the SVG as data", async () => {
      const { save } = await exportedOutside();
      expect(save).toHaveBeenCalledWith({ defaultName: "diagrams/exports/flow.puml.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
    });

    it("says where it saved", async () => {
      await exportedOutside();
      expect(notices).toContain("Saved to /Users/me/out/flow.puml.svg");
    });

    it("leaves a file already in the project alone, without a replace prompt", async () => {
      expect((await exportedOutside()).env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("old");
    });

    it("opens only the export dialog", async () => {
      await exportedOutside();
      expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export diagram"]);
    });

    describe("when the Save dialog is cancelled", () => {
      const cancelled = async () => {
        const world = await setup("flow.puml", SOURCE, "beside", {}, vi.fn(async () => ({ status: "cancelled" })));
        choose(world.target, "diagram", "Export…");
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        return world;
      };

      it("keeps the dialog open", async () => {
        await cancelled();
        expect(modals[0].isOpen).toBe(true);
      });

      it("writes nothing", async () => {
        expect((await cancelled()).env.app.vault.getFileByPath("P/diagrams/exports/flow.puml.svg")).toBeNull();
      });
    });
  });

  describe("into the project", () => {
    describe("as SVG", () => {
      const opened = async () => {
        const world = await setup();
        choose(world.target, "diagram", "Export…");
        return world;
      };

      it("is titled Export diagram", async () => {
        await opened();
        expect(modals.at(-1)!.titleEl.textContent).toBe("Export diagram");
      });

      it("offers SVG and PNG", async () => {
        await opened();
        expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (image)"]);
      });

      describe("once exported", () => {
        const exported = async () => {
          const world = await opened();
          await settingNamed("Export").buttons[0].click();
          await vi.waitFor(() => expect(world.env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("<svg/>"));
          return world;
        };

        it("writes it into diagrams/exports", async () => {
          expect((await exported()).env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("<svg/>");
        });

        it("says so", async () => {
          await exported();
          expect(notices).toContain("Diagram exported");
        });
      });
    });

    describe("when an export already exists", () => {
      const asked = async () => {
        const world = await setup();
        await world.env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
        choose(world.target, "diagram", "Export…");
        const exporting = settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing export?"));
        return { ...world, exporting };
      };

      it("asks before replacing it", async () => {
        await asked();
        expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing export?");
      });

      describe("and the question is cancelled", () => {
        const cancelled = async () => {
          const world = await asked();
          await settingNamed("Replace").buttons[0].click();
          await world.exporting;
          return world;
        };

        it("says nothing was exported", async () => {
          await cancelled();
          expect(notices).not.toContain("Diagram exported");
        });

        it("keeps the old export", async () => {
          expect((await cancelled()).env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("old");
        });
      });
    });

    describe("as a Mermaid diagram", () => {
      const opened = async () => {
        stubCanvas();
        onTestFinished(() => void vi.unstubAllGlobals());
        const world = await setup("flow.mmd", "graph TD\n");
        choose(world.target, "diagram", "Export…");
        return { ...world, exported: (name: string) => world.env.app.vault.getFileByPath(`P/diagrams/exports/${name}`) };
      };

      it("offers a white PNG, a transparent one and SVG", async () => {
        await opened();
        expect([...settingNamed("Format").dropdowns[0].options]).toEqual([["png", "PNG (image)"], ["png-transparent", "PNG (transparent)"], ["svg", "SVG (vector)"]]);
      });

      it("preselects the white PNG", async () => {
        await opened();
        expect(settingNamed("Format").dropdowns[0].getValue()).toBe("png");
      });

      it("exports the white PNG", async () => {
        const { exported } = await opened();
        await settingNamed("Export").buttons[0].click();
        expect(exported("flow.mmd.png")).not.toBeNull();
      });

      describe("and then the transparent one", () => {
        const both = async () => {
          const world = await opened();
          await settingNamed("Export").buttons[0].click();
          resetObsidianStandIn();
          choose(world.target, "diagram", "Export…");
          settingNamed("Format").dropdowns[0].change("png-transparent");
          await settingNamed("Export").buttons[0].click();
          return world;
        };

        it("exports it beside the white one", async () => {
          expect((await both()).exported("flow.mmd.transparent.png")).not.toBeNull();
        });

        it("keeps the white one", async () => {
          expect((await both()).exported("flow.mmd.png")).not.toBeNull();
        });

        it("opens only the export dialog", async () => {
          await both();
          expect(modals.map((modal) => modal.titleEl.textContent)).toEqual(["Export diagram"]);
        });
      });

      describe("when Mermaid cannot render", () => {
        const failed = async () => {
          const spy = vi.spyOn(mermaidStub, "render").mockRejectedValue(new Error("Parse error"));
          onTestFinished(() => spy.mockRestore());
          const world = await opened();
          await settingNamed("Export").buttons[0].click();
          return world;
        };

        it("says why", async () => {
          await failed();
          expect(notices).toContain("Parse error");
        });

        it("writes nothing", async () => {
          expect((await failed()).env.app.vault.getFileByPath("P/diagrams/exports/flow.mmd.png")).toBeNull();
        });
      });
    });
  });
});

describe("Deleting a diagram from the editor", () => {
  const asked = async () => {
    const world = await setup();
    choose(world.target, "diagram", "Delete diagram…");
    return world;
  };

  it("says the source file will be removed", async () => {
    await asked();
    expect(modals.at(-1)!.contentEl.textContent).toContain("The source file will be removed from the project folder.");
  });

  describe("once confirmed", () => {
    const deleted = async () => {
      const world = await asked();
      await settingNamed("Delete").buttons[1].click();
      await vi.waitFor(() => expect(world.onclose).toHaveBeenCalled());
      return world;
    };

    it("closes the editor", async () => {
      expect((await deleted()).onclose).toHaveBeenCalled();
    });

    it("removes the file", async () => {
      expect((await deleted()).env.vault.text("P/diagrams/flow.puml")).toBeUndefined();
    });
  });
});

describe("The diagram editor's menu bar", () => {
  const bar = (target: HTMLElement) => target.querySelector(".ac-menubar")!;
  const items = (target: HTMLElement) => [...bar(target).querySelectorAll<HTMLButtonElement>(".ac-menubar-item")];

  describe("its structure", () => {
    it("is a menu bar", async () => {
      expect(bar((await setup()).target).getAttribute("role")).toBe("menubar");
    });

    it("is labelled Diagram menu", async () => {
      expect(bar((await setup()).target).getAttribute("aria-label")).toBe("Diagram menu");
    });

    it("has menu items", async () => {
      expect(items((await setup()).target).map((button) => button.getAttribute("role"))).toEqual(["menuitem", "menuitem", "menuitem"]);
    });

    it("has Diagram, View and Tools menus", async () => {
      expect(items((await setup()).target).map((button) => button.textContent?.trim())).toEqual(["Diagram", "View", "Tools"]);
    });

    it("leaves only the close button in the header", async () => {
      expect((await setup()).target.querySelector(".ac-module-header")!.querySelectorAll("button")).toHaveLength(1);
    });

    it("has no loose action buttons in the header", async () => {
      expect((await setup()).target.querySelector(".ac-module-header .ac-actions")).toBeNull();
    });
  });

  describe("when a menu button is pressed", () => {
    const diagram = (target: HTMLElement) => target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!;

    it("says it opens a menu", async () => {
      expect(diagram((await setup()).target).getAttribute("aria-haspopup")).toBe("menu");
    });

    it("starts collapsed", async () => {
      expect(diagram((await setup()).target).getAttribute("aria-expanded")).toBe("false");
    });

    it("lists what the Diagram menu holds", async () => {
      const { target } = await setup();
      click(diagram(target));
      expect(menus.at(-1)!.titles).toEqual(["Export…", "Copy image", "Copy SVG", "-", "Delete diagram…"]);
    });

    it("opens it under its button", async () => {
      const { target } = await setup();
      click(diagram(target));
      expect(menus.at(-1)!.position).toMatchObject({ x: expect.any(Number), y: expect.any(Number) });
    });

    it("marks the open menu's button expanded", async () => {
      const { target } = await setup();
      click(diagram(target));
      expect(diagram(target).getAttribute("aria-expanded")).toBe("true");
    });

    it("marks it collapsed when the menu hides", async () => {
      const { target } = await setup();
      click(diagram(target));
      menus.at(-1)!.hide();
      flushSync();
      expect(diagram(target).getAttribute("aria-expanded")).toBe("false");
    });

    it("lists what the Tools menu holds", async () => {
      const { target } = await setup();
      click(target.querySelector<HTMLButtonElement>(".ac-menu-tools")!);
      expect(menus.at(-1)!.titles).toEqual(["Validate", "Format"]);
    });

    describe("and the menu is closed with the mouse", () => {
      const closed = async () => {
        const world = await setup();
        click(diagram(world.target));
        const shown = menus.length;
        menus.at(-1)!.hide(); // Obsidian hides the menu as the button goes down...
        flushSync();
        diagram(world.target).dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); // ...and then the click arrives
        flushSync();
        return { ...world, shown, diagram: diagram(world.target) };
      };

      it("does not open it again from the click that follows", async () => {
        const { shown } = await closed();
        expect(menus).toHaveLength(shown);
      });

      it("leaves the button collapsed", async () => {
        expect((await closed()).diagram.getAttribute("aria-expanded")).toBe("false");
      });
    });
  });

  describe("the Diagram menu's entries", () => {
    const entries = async () => {
      const { target } = await setup();
      click(target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!);
      const [exportItem, imageItem, svgItem, , deleteItem] = menus.at(-1)!.items;
      return { exportItem, imageItem, svgItem, deleteItem };
    };

    it("gives Export a download icon, as no warning", async () => {
      const { exportItem } = await entries();
      expect([exportItem.icon, exportItem.warning]).toEqual(["download", false]);
    });

    it("gives the copy entries their icons", async () => {
      const { imageItem, svgItem } = await entries();
      expect([imageItem.icon, svgItem.icon]).toEqual(["image", "code"]);
    });

    it("shows Delete as a warning, with a trash icon", async () => {
      const { deleteItem } = await entries();
      expect([deleteItem.icon, deleteItem.warning]).toEqual(["trash-2", true]);
    });
  });

  describe("with the keyboard", () => {
    const focused = async () => {
      const world = await setup();
      const [first, second, third] = items(world.target);
      const press = (key: string) => bar(world.target).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      first.focus();
      return { ...world, first, second, third, press };
    };

    it("moves to the next menu with the right arrow", async () => {
      const { press, second } = await focused();
      press("ArrowRight");
      expect(document.activeElement).toBe(second);
    });

    it("wraps from the last menu to the first", async () => {
      const { press, first } = await focused();
      press("ArrowRight");
      press("ArrowRight");
      press("ArrowRight");
      expect(document.activeElement).toBe(first);
    });

    it("wraps from the first menu to the last with the left arrow", async () => {
      const { press, third } = await focused();
      press("ArrowLeft");
      expect(document.activeElement).toBe(third);
    });

    it("leaves Tab alone", async () => {
      const { press, first } = await focused();
      press("Tab");
      expect(document.activeElement).toBe(first);
    });

    it("goes to the first menu with Home", async () => {
      const { press, first, second } = await focused();
      second.focus();
      press("Home");
      expect(document.activeElement).toBe(first);
    });

    it("goes to the last menu with End", async () => {
      const { press, third } = await focused();
      press("End");
      expect(document.activeElement).toBe(third);
    });

    describe("the Tab stop", () => {
      it("is the first button at first", async () => {
        expect((await focused()).first.tabIndex).toBe(0);
      });

      it("leaves the others out of the Tab order", async () => {
        const { second, third } = await focused();
        expect([second.tabIndex, third.tabIndex]).toEqual([-1, -1]);
      });

      it("follows the focus", async () => {
        const { first, second, third } = await focused();
        second.focus();
        flushSync();
        expect([first, second, third].map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
      });
    });

    describe("and the down arrow is pressed", () => {
      const down = async () => {
        const world = await focused();
        world.second.focus();
        flushSync();
        world.press("ArrowDown");
        flushSync();
        return world;
      };

      it("opens the focused button's menu", async () => {
        await down();
        expect(menus.at(-1)!.titles).toEqual(["Editor beside diagram", "Editor below diagram"]);
      });

      it("marks its button expanded", async () => {
        expect((await down()).second.getAttribute("aria-expanded")).toBe("true");
      });
    });
  });
});

describe("The diagram editor's View menu", () => {
  const editorGrid = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-editor")!;
  const view = (target: HTMLElement) => {
    click(target.querySelector<HTMLButtonElement>(".ac-menu-view")!);
    return menus.at(-1)!;
  };

  describe("when opened", () => {
    it("offers the two layouts", async () => {
      expect(view((await setup()).target).titles).toEqual(["Editor beside diagram", "Editor below diagram"]);
    });

    it("ticks the one in use", async () => {
      expect(view((await setup()).target).items.map((item) => item.checked)).toEqual([true, false]);
    });
  });

  describe("by default", () => {
    it("puts the editor beside the diagram", async () => {
      expect(editorGrid((await setup()).target).classList.contains("is-below")).toBe(false);
    });

    it("puts the source first", async () => {
      expect([...editorGrid((await setup()).target).children].map((child) => child.className.split(" ")[0])).toEqual(["ac-source", "ac-diagram-divider", "ac-diagram-preview"]);
    });
  });

  describe("when the editor is moved below the diagram", () => {
    const moved = async () => {
      const world = await setup();
      const source = world.target.querySelector(".ac-source")!;
      view(world.target).choose("Editor below diagram");
      flushSync();
      return { ...world, source };
    };

    it("lays it out below", async () => {
      expect(editorGrid((await moved()).target).classList.contains("is-below")).toBe(true);
    });

    it("saves the choice", async () => {
      expect((await moved()).plugin.settings.diagramEditorLayout).toBe("below");
    });

    it("saves it once", async () => {
      expect((await moved()).plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("does not remount the editor", async () => {
      const { target, source } = await moved();
      expect(target.querySelector(".ac-source")).toBe(source);
    });

    it("moves the tick", async () => {
      expect(view((await moved()).target).items.map((item) => item.checked)).toEqual([false, true]);
    });
  });

  describe("when the editor is moved back beside the diagram", () => {
    const moved = async () => {
      const world = await setup("flow.puml", SOURCE, "below");
      view(world.target).choose("Editor beside diagram");
      flushSync();
      return world;
    };

    it("lays it out beside", async () => {
      expect(editorGrid((await moved()).target).classList.contains("is-below")).toBe(false);
    });

    it("saves the choice", async () => {
      expect((await moved()).plugin.settings.diagramEditorLayout).toBe("beside");
    });
  });

  describe("when the layout in use is chosen", () => {
    it("does not save again", async () => {
      const { target, plugin } = await setup();
      view(target).choose("Editor beside diagram");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });
  });

  describe("when a diagram opens in the saved layout", () => {
    it("lays it out as saved", async () => {
      expect(editorGrid((await setup("flow.puml", SOURCE, "below")).target).classList.contains("is-below")).toBe(true);
    });

    it("ticks the saved layout", async () => {
      expect(view((await setup("flow.puml", SOURCE, "below")).target).items.map((item) => item.checked)).toEqual([false, true]);
    });
  });
});

describe("Resizing the diagram editor", () => {
  const grid = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-editor")!;
  const divider = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-diagram-divider")!;
  const sizes = (target: HTMLElement) => grid(target).getAttribute("style");
  const now = (target: HTMLElement) => divider(target).getAttribute("aria-valuenow");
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
  /** An editor with a size, ready to be dragged. */
  const sized = async (layout: "beside" | "below" = "beside") => {
    const world = await setup("flow.puml", SOURCE, layout);
    area(world.target);
    return world;
  };

  describe("the divider", () => {
    it("sits between the source and the diagram", async () => {
      const { target } = await setup();
      expect([...grid(target).children].indexOf(divider(target))).toBe(1);
    });

    it("is a separator", async () => {
      expect(divider((await setup()).target).getAttribute("role")).toBe("separator");
    });

    it("is labelled", async () => {
      expect(divider((await setup()).target).getAttribute("aria-label")).toBe("Resize the editor");
    });

    it("is vertical when the editor is beside the diagram", async () => {
      expect(divider((await setup()).target).getAttribute("aria-orientation")).toBe("vertical");
    });

    it("is horizontal when the editor is below", async () => {
      expect(divider((await setup("flow.puml", SOURCE, "below")).target).getAttribute("aria-orientation")).toBe("horizontal");
    });

    it("can be focused", async () => {
      expect(divider((await setup()).target).getAttribute("tabindex")).toBe("0");
    });

    it("says where it is, and its limits", async () => {
      const bar = divider((await setup()).target);
      expect([bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemin"), bar.getAttribute("aria-valuemax")]).toEqual(["50", "15", "85"]);
    });
  });

  describe("at the start", () => {
    it("takes the saved share for the layout beside", async () => {
      const { target } = await setup("flow.puml", SOURCE, "beside", { beside: 0.3, below: 0.7 });
      expect(sizes(target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
    });

    it("says that share", async () => {
      const { target } = await setup("flow.puml", SOURCE, "beside", { beside: 0.3, below: 0.7 });
      expect(now(target)).toBe("30");
    });

    it("takes the saved share for the layout below", async () => {
      const { target } = await setup("flow.puml", SOURCE, "below", { beside: 0.3, below: 0.7 });
      expect(sizes(target)).toBe("--ac-source-fr: 0.7fr; --ac-preview-fr: 0.3fr;");
    });
  });

  describe("when dragged", () => {
    const dragging = async () => {
      const world = await sized();
      pointer(divider(world.target), "pointerdown", 500, 0);
      return world;
    };
    const moved = async () => {
      const world = await dragging();
      pointer(divider(world.target), "pointermove", 340, 0);
      return world;
    };

    it("is marked as resizing", async () => {
      expect(grid((await dragging()).target).classList.contains("is-resizing")).toBe(true);
    });

    it("follows the pointer", async () => {
      expect(sizes((await moved()).target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
    });

    it("saves nothing while it moves", async () => {
      expect((await moved()).plugin.saveSettings).not.toHaveBeenCalled();
    });

    describe("and let go", () => {
      const released = async () => {
        const world = await moved();
        pointer(divider(world.target), "pointerup");
        return world;
      };

      it("is no longer resizing", async () => {
        expect(grid((await released()).target).classList.contains("is-resizing")).toBe(false);
      });

      it("saves the size for that layout only", async () => {
        expect((await released()).plugin.settings.diagramEditorSplit).toEqual({ beside: 0.3, below: 0.5 });
      });

      it("saves once", async () => {
        expect((await released()).plugin.saveSettings).toHaveBeenCalledTimes(1);
      });
    });

    describe("and the settings cannot be saved", () => {
      it("says so, instead of failing silently", async () => {
        const { target, plugin } = await moved();
        plugin.saveSettings.mockRejectedValueOnce(new Error("disk full"));
        pointer(divider(target), "pointerup");
        await vi.waitFor(() => expect(notices).toContain("Could not save the setting: disk full"));
      });
    });

    describe("to the edge", () => {
      it("stops at the lower limit", async () => {
        const { target } = await dragging();
        pointer(divider(target), "pointermove", -9999, 0);
        expect(now(target)).toBe("15");
      });

      it("stops at the upper limit", async () => {
        const { target } = await dragging();
        pointer(divider(target), "pointermove", 9999, 0);
        expect(now(target)).toBe("85");
      });
    });

    describe("below", () => {
      const below = async () => {
        const world = await sized("below");
        pointer(divider(world.target), "pointerdown", 0, 250);
        pointer(divider(world.target), "pointermove", 0, 330);
        return world;
      };

      it("is dragged up and down, the source being the lower part", async () => {
        expect(sizes((await below()).target)).toBe("--ac-source-fr: 0.3fr; --ac-preview-fr: 0.7fr;");
      });

      it("saves the size for that layout only", async () => {
        const { target, plugin } = await below();
        pointer(divider(target), "pointerup");
        expect(plugin.settings.diagramEditorSplit).toEqual({ beside: 0.5, below: 0.3 });
      });
    });
  });

  describe("when a click on it did not move it", () => {
    it("saves nothing", async () => {
      const { target, plugin } = await sized();
      pointer(divider(target), "pointerdown", 500, 0);
      pointer(divider(target), "pointerup");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });
  });

  describe("when the pointer is not held", () => {
    it("ignores it moving over the divider", async () => {
      const { target } = await sized();
      pointer(divider(target), "pointermove", 340, 0);
      expect(now(target)).toBe("50");
    });
  });

  describe("when a button other than the main one is held", () => {
    const secondary = async () => {
      const world = await sized();
      divider(world.target).dispatchEvent(Object.assign(new Event("pointerdown", { bubbles: true, cancelable: true }), { clientX: 500, clientY: 0, button: 2, pointerId: 1 }));
      flushSync();
      pointer(divider(world.target), "pointermove", 340, 0);
      return world;
    };

    it("ignores it moving", async () => {
      expect(now((await secondary()).target)).toBe("50");
    });

    it("saves nothing when released", async () => {
      const { target, plugin } = await secondary();
      pointer(divider(target), "pointerup");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });
  });

  describe("with the keyboard", () => {
    it("moves with the arrow key that points its way", async () => {
      const { target } = await setup();
      key(divider(target), "ArrowRight");
      expect(now(target)).toBe("52");
    });

    it("takes over that key", async () => {
      const { target } = await setup();
      expect(key(divider(target), "ArrowRight").defaultPrevented).toBe(true);
    });

    it("moves back with the opposite arrow", async () => {
      const { target } = await setup();
      key(divider(target), "ArrowLeft");
      key(divider(target), "ArrowLeft");
      expect(now(target)).toBe("46");
    });

    it("saves each move", async () => {
      const { target, plugin } = await setup();
      key(divider(target), "ArrowRight");
      key(divider(target), "ArrowLeft");
      key(divider(target), "ArrowLeft");
      expect(plugin.saveSettings).toHaveBeenCalledTimes(3);
    });

    it("leaves an arrow that points elsewhere alone", async () => {
      const { target } = await setup();
      expect(key(divider(target), "ArrowUp").defaultPrevented).toBe(false);
    });

    it("leaves other keys alone", async () => {
      const { target } = await setup();
      expect(key(divider(target), "a").defaultPrevented).toBe(false);
    });

    it("goes to the lower limit with Home", async () => {
      const { target } = await setup();
      key(divider(target), "Home");
      expect(now(target)).toBe("15");
    });

    it("goes to the upper limit with End", async () => {
      const { target } = await setup();
      key(divider(target), "End");
      expect(now(target)).toBe("85");
    });

    it("does not save when a key changes nothing", async () => {
      const { target, plugin } = await setup();
      key(divider(target), "End");
      plugin.saveSettings.mockClear();
      key(divider(target), "End");
      key(divider(target), "ArrowRight");
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("moves the share the layout below's way", async () => {
      const { target, plugin } = await setup("flow.puml", SOURCE, "beside", { beside: 0.3, below: 0.7 });
      click(target.querySelector<HTMLButtonElement>(".ac-menu-view")!);
      menus.at(-1)!.choose("Editor below diagram");
      flushSync();
      key(divider(target), "ArrowUp");
      expect(plugin.settings.diagramEditorSplit).toEqual({ beside: 0.3, below: 0.72 });
    });
  });

  describe("when double-clicked", () => {
    const doubled = async () => {
      const world = await setup("flow.puml", SOURCE, "beside", { beside: 0.3 });
      divider(world.target).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      flushSync();
      return world;
    };

    it("goes back to the middle", async () => {
      expect(now((await doubled()).target)).toBe("50");
    });

    it("saves it", async () => {
      expect((await doubled()).plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("does not save again when it was already in the middle", async () => {
      const { target, plugin } = await doubled();
      divider(target).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the layout changes", () => {
    it("keeps a share for each layout, so switching does not change the other's", async () => {
      const { target } = await setup("flow.puml", SOURCE, "beside", { beside: 0.3, below: 0.7 });
      click(target.querySelector<HTMLButtonElement>(".ac-menu-view")!);
      menus.at(-1)!.choose("Editor below diagram");
      flushSync();
      expect(now(target)).toBe("70");
    });
  });

  describe("when resized", () => {
    const resized = async () => {
      const world = await setup();
      const source = world.target.querySelector(".ac-source");
      const preview = world.target.querySelector(".ac-diagram-preview");
      key(divider(world.target), "ArrowRight");
      return { ...world, source, preview };
    };

    it("does not recreate the source", async () => {
      const { target, source } = await resized();
      expect(target.querySelector(".ac-source")).toBe(source);
    });

    it("does not recreate the diagram", async () => {
      const { target, preview } = await resized();
      expect(target.querySelector(".ac-diagram-preview")).toBe(preview);
    });
  });
});
