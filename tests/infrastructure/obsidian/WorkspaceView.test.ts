// tests/infrastructure/obsidian/WorkspaceView.test.ts
// @vitest-environment jsdom
import { RecordingReportExporter } from "../../support/doubles/RecordingReportExporter";
import { RecordingContextMenus } from "../../support/doubles/RecordingContextMenus";
import { RecordingFileOpener } from "../../support/doubles/RecordingFileOpener";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { WorkspaceLeaf, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { VIEW_TYPE_WORKSPACE, WorkspaceView, parseViewState } from "../../../src/infrastructure/obsidian/WorkspaceView";
import { StoreRegistry } from "../../../src/storage/StoreRegistry";
import { makeApp, seedProject } from "../../support/vault";
import { MODULE_IDS } from "../../../src/ui/routes";
import { isModuleEnabled } from "../../../src/ui/modules";

vi.mock("../../../src/infrastructure/tldraw/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

beforeEach(() => resetObsidianStandIn());

function plugin(env: { ports: any; notifier: any; app: any }) {
  const registry = new StoreRegistry(env.ports);
  return {
    settings: { recentProjects: [] as any[] },
    saveSettings: vi.fn(),
    rememberProject: vi.fn(async () => {}),
    forgetProject: vi.fn(async () => {}),
    clearRecentProjects: vi.fn(async () => {}),
    openProject: vi.fn(async () => {}),
    findProjects: vi.fn(async () => []),
    notifier: env.notifier,
    dialogs: new ObsidianDialogs(env.app),
    files: new RecordingFileOpener(),
    menus: new RecordingContextMenus(),
    reports: new RecordingReportExporter(),
    sourceEditors: {} as never,
    sketchCanvases: {} as never,
    acquireStore: (path: string) => registry.acquire(path),
    releaseStore: (store: any) => registry.release(store),
    registry,
  };
}

/** A view on a fresh vault, which is closed after the test (once only, so a test may close it itself). */
async function setup(options: { projects?: [string, string][]; leaf?: WorkspaceLeaf } = {}) {
  const env = makeApp();
  for (const [path, name] of options.projects ?? []) await seedProject(env.vault, path, name);
  const p = plugin(env);
  const leaf = options.leaf ?? new WorkspaceLeaf(env.app);
  const view = new WorkspaceView(leaf, p as any);
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await view.onClose();
  };
  onTestFinished(close);
  const go = (state: object) => view.setState(state, {} as any);
  return { env, p, view, leaf, close, go };
}
const state = (module: string, projectPath = "P") => ({ projectPath, module, item: null, tab: null });

describe("Parsing a view state", () => {
  it("falls back to the overview for null", () => {
    expect(parseViewState(null)).toEqual({ projectPath: null, module: "overview", item: null, tab: null });
  });

  it("rejects values of the wrong type", () => {
    expect(parseViewState({ projectPath: 3, module: "bogus", item: 1, tab: 2 })).toEqual({ projectPath: null, module: "overview", item: null, tab: null });
  });

  it("keeps a valid state", () => {
    expect(parseViewState({ projectPath: "P", module: "decisions", item: "0001-x.md", tab: "heatmap" })).toEqual({ projectPath: "P", module: "decisions", item: "0001-x.md", tab: "heatmap" });
  });

  it("maps the Phase 1 `adr` key to `item`", () => {
    expect(parseViewState({ projectPath: "P", module: "decisions", adr: "0001-x.md" })).toEqual({ projectPath: "P", module: "decisions", item: "0001-x.md", tab: null });
  });

  describe.each(MODULE_IDS)("for the %s module", (id) => {
    const parsed = () => parseViewState({ projectPath: "P", module: id, item: "X", tab: "t" });

    it("falls back to the overview when it is not enabled", () => {
      expect(parsed().module).toBe(isModuleEnabled(id) ? id : "overview");
    });

    it("drops the item and tab when it falls back", () => {
      if (isModuleEnabled(id)) return;
      expect(parsed()).toEqual({ projectPath: "P", module: "overview", item: null, tab: null });
    });
  });
});

describe("The workspace view", () => {
  describe("when it opens without a project", () => {
    const opened = async () => {
      const world = await setup();
      await world.view.onOpen();
      await vi.waitFor(() => expect(world.view.contentEl.textContent).toContain("New project…"));
      flushSync();
      return world;
    };

    it("shows the welcome screen", async () => {
      expect((await opened()).view.contentEl.textContent).toContain("New project…");
    });

    it("is titled Architect Companion", async () => {
      expect((await opened()).view.getDisplayText()).toBe("Architect Companion");
    });
  });

  describe("when setState drew a project before it opened", () => {
    const drawn = async () => {
      const world = await setup({ projects: [["P", "Payments"]] });
      await world.go(state("decisions"));
      await world.view.onOpen();
      flushSync();
      return world;
    };

    it("shows the project", async () => {
      expect((await drawn()).view.contentEl.textContent).toContain("Decisions");
    });

    it("does not draw the empty state over it", async () => {
      expect((await drawn()).view.contentEl.textContent).not.toContain("New project…");
    });
  });

  describe("a menu that reaches past the bottom of the view", () => {
    /** What the browser does when focus moves into a menu item that is out of view: scroll the element, then tell it. */
    const scroll = (el: HTMLElement, top: number) => {
      el.scrollTop = top;
      el.scrollLeft = top;
      el.dispatchEvent(new Event("scroll"));
    };
    /** Obsidian's leaf element around the view. jsdom does no layout, so its scroll position has to be writable. */
    const leafAround = (view: WorkspaceView) => {
      const leafEl = document.createElement("div");
      leafEl.className = "workspace-leaf";
      leafEl.append(view.containerEl);
      let top = 0;
      let left = 0;
      Object.defineProperty(leafEl, "scrollTop", { configurable: true, get: () => top, set: (value: number) => (top = value) });
      Object.defineProperty(leafEl, "scrollLeft", { configurable: true, get: () => left, set: (value: number) => (left = value) });
      return leafEl;
    };

    it("does not let Obsidian's leaf scroll the project out of place", async () => {
      const { view, go } = await setup({ projects: [["P", "Payments"]] });
      const leafEl = leafAround(view);
      await go(state("sketches"));
      await view.onOpen();
      flushSync();
      const positions: number[][] = [];
      for (let top = 4; top <= 40; top += 4) {
        scroll(leafEl, top);
        positions.push([leafEl.scrollTop, leafEl.scrollLeft]);
      }
      expect(positions.every(([t, l]) => t === 0 && l === 0)).toBe(true);
    });

    it("lets go of the leaf once the view unloads, when the leaf may show another view", async () => {
      const { view, close } = await setup();
      const leafEl = leafAround(view);
      await view.onOpen();
      await close();
      view.unload();
      scroll(leafEl, 50);
      expect(leafEl.scrollTop).toBe(50);
    });
  });

  describe("the view lifecycle of Obsidian: onOpen, then setState", () => {
    const lifecycle = async () => {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const p = plugin(env);
      const leaf = new WorkspaceLeaf(env.app);
      leaf.viewFactory = (made) => new WorkspaceView(made as never, p as any);
      await leaf.setViewState({ type: VIEW_TYPE_WORKSPACE, active: true, state: state("risks") });
      const view = leaf.view as WorkspaceView;
      onTestFinished(() => view.onClose());
      flushSync();
      return { p, view };
    };

    it("draws the project", async () => {
      expect((await lifecycle()).view.contentEl.textContent).toContain("Risks");
    });

    it("never draws the welcome screen first", async () => {
      expect((await lifecycle()).view.contentEl.querySelector(".ac-welcome")).toBeNull();
    });

    it("does not let the fallback draw run over it", async () => {
      const { view } = await lifecycle();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(view.contentEl.textContent).toContain("Risks");
    });

    it("remembers the project once", async () => {
      const { p } = await lifecycle();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(p.rememberProject).toHaveBeenCalledTimes(1);
    });

    it("draws the welcome screen after all when no state ever arrives", async () => {
      const { view } = await setup();
      await view.onOpen();
      await vi.waitFor(() => expect(view.contentEl.textContent).toContain("New project…"));
    });

    it("does not draw once closed", async () => {
      const { view, close } = await setup();
      await view.onOpen();
      await close();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(view.contentEl.textContent).toBe("");
    });
  });

  describe("moving to another state while an editor has unsaved changes", () => {
    async function dirtyView() {
      const world = await setup({ projects: [["P", "Payments"]] });
      await world.go(state("risks"));
      flushSync();
      world.view.guard.register(() => true);
      return world;
    }

    describe("and the user cancels", () => {
      const cancelled = async () => {
        const world = await dirtyView();
        const moving = world.go(state("decisions"));
        await vi.waitFor(() => expect(modals).toHaveLength(1));
        await settingNamed("Discard").buttons[0].click();
        await moving;
        flushSync();
        return world;
      };

      it("asks first, as it must for history back and forward", async () => {
        await cancelled();
        expect(modals).toHaveLength(1);
      });

      it("stays put", async () => {
        expect((await cancelled()).view.getState()).toEqual(state("risks"));
      });
    });

    describe("and the user discards", () => {
      it("moves on", async () => {
        const { view, go } = await dirtyView();
        const moving = go(state("decisions"));
        await vi.waitFor(() => expect(modals).toHaveLength(1));
        await settingNamed("Discard").buttons[1].click();
        await moving;
        expect(view.getState().module).toBe("decisions");
      });
    });

    describe("and the user already agreed through confirmLeave", () => {
      const agreed = async () => {
        const world = await dirtyView();
        const answer = world.view.confirmLeave();
        await vi.waitFor(() => expect(modals).toHaveLength(1));
        await settingNamed("Discard").buttons[1].click();
        return { ...world, answer: await answer };
      };

      it("answers yes", async () => {
        expect((await agreed()).answer).toBe(true);
      });

      it("does not ask a second time", async () => {
        const { go } = await agreed();
        await go(state("decisions"));
        expect(modals).toHaveLength(1);
      });

      it("moves on", async () => {
        const { view, go } = await agreed();
        await go(state("decisions"));
        expect(view.getState().module).toBe("decisions");
      });

      describe("and then moves again", () => {
        it("asks again, as the agreement covers one move", async () => {
          const { view, go } = await agreed();
          await go(state("decisions"));
          resetObsidianStandIn();
          const next = go(state("risks"));
          await vi.waitFor(() => expect(modals).toHaveLength(1));
          await settingNamed("Discard").buttons[0].click();
          await next;
          expect(view.getState().module).toBe("decisions");
        });
      });
    });

    describe("and the state is the same", () => {
      it("does not ask", async () => {
        const { go } = await dirtyView();
        await go(state("risks"));
        expect(modals).toHaveLength(0);
      });
    });

    describe("and nothing is unsaved", () => {
      it("does not ask", async () => {
        const { go } = await setup();
        await go({ projectPath: null });
        expect(modals).toHaveLength(0);
      });
    });
  });

  describe("when a project is opened", () => {
    const opened = async () => {
      const world = await setup({ projects: [["P", "Payments"]] });
      await world.go(state("decisions"));
      flushSync();
      return world;
    };

    it("is titled with the project's name", async () => {
      expect((await opened()).view.getDisplayText()).toBe("Payments");
    });

    it("remembers it", async () => {
      expect((await opened()).p.rememberProject).toHaveBeenCalledWith("P", "Payments");
    });

    it("shows the module", async () => {
      expect((await opened()).view.contentEl.textContent).toContain("Decisions");
    });

    it("round-trips its state", async () => {
      expect((await opened()).view.getState()).toEqual(state("decisions"));
    });

    it("has the workspace view type", async () => {
      expect((await opened()).view.getViewType()).toBe(VIEW_TYPE_WORKSPACE);
    });

    describe("and the view is closed", () => {
      it("releases its store", async () => {
        const { p, close } = await opened();
        await close();
        expect(p.registry.size()).toBe(0);
      });

      it("stops listening to the vault", async () => {
        const { env, close } = await opened();
        await close();
        expect(env.vault.listenerCount()).toBe(0);
      });
    });

    it("holds one store while open", async () => {
      expect((await opened()).p.registry.size()).toBe(1);
    });
  });

  describe("when the project's folder is gone", () => {
    const missing = async () => {
      const world = await setup();
      await world.go({ projectPath: "Missing" });
      flushSync();
      return world;
    };

    it("says so", async () => {
      await missing();
      expect(notices).toEqual(["Project folder not found"]);
    });

    it("clears the project from its state", async () => {
      expect((await missing()).view.getState()).toEqual({ projectPath: null, module: "overview", item: null, tab: null });
    });

    it("shows the welcome screen", async () => {
      expect((await missing()).view.contentEl.textContent).toContain("New project…");
    });
  });

  describe("when architect.json is unreadable", () => {
    const broken = async () => {
      const world = await setup();
      await world.env.vault.seed("P/architect.json", "{ broken");
      await world.go({ projectPath: "P" });
      flushSync();
      return world;
    };

    it("says it could not be read", async () => {
      await broken();
      expect(notices).toHaveLength(1);
    });

    it("names the file", async () => {
      await broken();
      expect(notices[0]).toContain("architect.json could not be read");
    });

    it("does not say the folder is missing", async () => {
      await broken();
      expect(notices).not.toContain("Project folder not found");
    });
  });

  describe("when renders overlap", () => {
    const overlapped = async () => {
      const world = await setup({ projects: [["P", "Alpha"], ["Q", "Beta"]] });
      const first = world.go({ projectPath: "P" });
      const second = world.go({ projectPath: "Q" });
      await Promise.all([first, second]);
      flushSync();
      return world;
    };

    it("draws one workspace", async () => {
      expect((await overlapped()).view.contentEl.querySelectorAll(".ac-workspace")).toHaveLength(1);
    });

    it("keeps the latest project", async () => {
      expect((await overlapped()).view.getState().projectPath).toBe("Q");
    });

    it("is titled for it", async () => {
      expect((await overlapped()).view.getDisplayText()).toBe("Beta");
    });

    it("holds only its store", async () => {
      expect((await overlapped()).p.registry.size()).toBe(1);
    });

    it("releases everything on close", async () => {
      const { env, p, close } = await overlapped();
      await close();
      expect([env.vault.listenerCount(), p.registry.size()]).toEqual([0, 0]);
    });
  });

  describe("when files in the project change", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("reloads", async () => {
      const { env, view, go } = await setup({ projects: [["P", "Payments"]] });
      await go({ projectPath: "P" });
      await env.vault.seed("P/architect.json", JSON.stringify({ name: "Renamed" }));
      // With fake timers, vi.waitFor advances the clock on every check.
      await vi.waitFor(() => expect(view.getDisplayText()).toBe("Renamed"));
    });

    describe("and the project is renamed", () => {
      const watched = async () => {
        const env = makeApp();
        await seedProject(env.vault, "P", "Payments");
        const leaf = new WorkspaceLeaf(env.app);
        const updateHeader = vi.fn();
        (leaf as unknown as { updateHeader: () => void }).updateHeader = updateHeader;
        const view = new WorkspaceView(leaf, plugin(env) as any);
        onTestFinished(() => view.onClose());
        await view.setState({ projectPath: "P" }, {} as any);
        return { env, view, updateHeader };
      };

      it("asks Obsidian to redraw the tab header", async () => {
        const { env, updateHeader } = await watched();
        await env.vault.seed("P/architect.json", JSON.stringify({ name: "Renamed" }));
        await vi.waitFor(() => expect(updateHeader).toHaveBeenCalledTimes(1));
      });

      it("does not ask when another file changes", async () => {
        const { env, updateHeader } = await watched();
        await env.vault.seed("P/notes.json", "{}");
        await vi.advanceTimersByTimeAsync(1000);
        expect(updateHeader).not.toHaveBeenCalled();
      });
    });
  });

  describe("when the tab is closed", () => {
    it("says nothing when no edits are unsaved", async () => {
      const { go, close } = await setup({ projects: [["P", "Payments"]] });
      await go({ projectPath: "P" });
      await close();
      expect(notices).toEqual([]);
    });

    it("says that unsaved edits were discarded", async () => {
      const { view, go, close } = await setup({ projects: [["P", "Payments"]] });
      await go({ projectPath: "P" });
      view.guard.register(() => true);
      await close();
      expect(notices).toEqual(["Unsaved edits in Payments were discarded."]);
    });
  });
});
