// tests/ui/WorkspaceView.test.ts
// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceLeaf, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { VIEW_TYPE_WORKSPACE, WorkspaceView, parseViewState } from "../../src/ui/WorkspaceView";
import { StoreRegistry } from "../../src/storage/StoreRegistry";
import { makeApp, seedProject } from "../support/vault";
import { MODULE_IDS } from "../../src/ui/host";
import { isModuleEnabled } from "../../src/ui/modules";

vi.mock("../../src/ui/sketches/react/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

beforeEach(() => resetObsidianStandIn());

function plugin(app: any) {
  const registry = new StoreRegistry(app);
  return {
    settings: { recentProjects: [] as any[] },
    saveSettings: vi.fn(),
    rememberProject: vi.fn(async () => {}),
    forgetProject: vi.fn(async () => {}),
    clearRecentProjects: vi.fn(async () => {}),
    openProject: vi.fn(async () => {}),
    acquireStore: (path: string) => registry.acquire(path),
    releaseStore: (store: any) => registry.release(store),
    registry,
  };
}

describe("parseViewState", () => {
  it("validates whatever workspace.json held", () => {
    expect(parseViewState(null)).toEqual({ projectPath: null, module: "overview", item: null, tab: null });
    expect(parseViewState({ projectPath: 3, module: "bogus", item: 1, tab: 2 })).toEqual({
      projectPath: null, module: "overview", item: null, tab: null,
    });
    expect(parseViewState({ projectPath: "P", module: "decisions", item: "0001-x.md", tab: "heatmap" })).toEqual({
      projectPath: "P", module: "decisions", item: "0001-x.md", tab: "heatmap",
    });
  });

  it("falls back to the overview for modules that are not enabled", () => {
    for (const id of MODULE_IDS) {
      const state = parseViewState({ projectPath: "P", module: id, item: "X", tab: "t" });
      expect(state.module).toBe(isModuleEnabled(id) ? id : "overview");
      if (!isModuleEnabled(id)) expect(state).toEqual({ projectPath: "P", module: "overview", item: null, tab: null });
    }
  });

  it("maps the Phase 1 `adr` key to `item`", () => {
    expect(parseViewState({ projectPath: "P", module: "decisions", adr: "0001-x.md" })).toEqual({
      projectPath: "P", module: "decisions", item: "0001-x.md", tab: null,
    });
  });
});

describe("WorkspaceView", () => {
  it("shows the welcome screen without a project", async () => {
    const env = makeApp();
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
    await view.onOpen();
    await vi.waitFor(() => expect(view.contentEl.textContent).toContain("New project…"));
    flushSync();
    expect(view.getDisplayText()).toBe("Architect Companion");
    await view.onClose();
  });

  it("does not draw the empty state over a project that setState already drew", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
    await view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
    await view.onOpen();
    flushSync();
    expect(view.contentEl.textContent).toContain("Decisions");
    expect(view.contentEl.textContent).not.toContain("New project…");
    await view.onClose();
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
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
      const leafEl = leafAround(view);
      await view.setState({ projectPath: "P", module: "sketches", item: null, tab: null }, {} as any);
      await view.onOpen();
      flushSync();
      for (let top = 4; top <= 40; top += 4) {
        scroll(leafEl, top);
        expect([leafEl.scrollTop, leafEl.scrollLeft]).toEqual([0, 0]);
      }
      await view.onClose();
    });

    it("lets go of the leaf once the view unloads, when the leaf may show another view", async () => {
      const env = makeApp();
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
      const leafEl = leafAround(view);
      await view.onOpen();
      await view.onClose();
      view.unload();
      scroll(leafEl, 50);
      expect(leafEl.scrollTop).toBe(50);
    });
  });

  describe("the view lifecycle of Obsidian: onOpen, then setState", () => {
    it("draws the project once, and never the welcome screen first", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const p = plugin(env.app);
      const leaf = new WorkspaceLeaf(env.app);
      leaf.viewFactory = (made) => new WorkspaceView(made as never, p as any);
      await leaf.setViewState({ type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "risks", item: null, tab: null } });
      const view = leaf.view as WorkspaceView;
      flushSync();
      expect(view.contentEl.textContent).toContain("Risks");
      expect(view.contentEl.querySelector(".ac-welcome")).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 10)); // the fallback draw does not run over it
      expect(view.contentEl.textContent).toContain("Risks");
      expect(p.rememberProject).toHaveBeenCalledTimes(1);
      await view.onClose();
    });

    it("draws the welcome screen after all when no state ever arrives", async () => {
      const env = makeApp();
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
      await view.onOpen();
      await vi.waitFor(() => expect(view.contentEl.textContent).toContain("New project…"));
      await view.onClose();
    });

    it("does not draw once closed", async () => {
      const env = makeApp();
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
      await view.onOpen();
      await view.onClose();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(view.contentEl.textContent).toBe("");
    });
  });

  describe("moving to another state while an editor has unsaved changes", () => {
    async function dirtyView() {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const p = plugin(env.app);
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), p as any);
      await view.setState({ projectPath: "P", module: "risks", item: null, tab: null }, {} as any);
      flushSync();
      view.guard.register(() => true);
      return { view, p };
    }

    it("asks first, as it must for history back and forward, and stays put on Cancel", async () => {
      const { view } = await dirtyView();
      const moving = view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      await settingNamed("Discard").buttons[0].click();
      await moving;
      flushSync();
      expect(view.getState()).toEqual({ projectPath: "P", module: "risks", item: null, tab: null });
      await view.onClose();
    });

    it("moves on after Discard", async () => {
      const { view } = await dirtyView();
      const moving = view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      await settingNamed("Discard").buttons[1].click();
      await moving;
      expect(view.getState().module).toBe("decisions");
      await view.onClose();
    });

    it("does not ask a second time when the user already agreed through confirmLeave", async () => {
      const { view } = await dirtyView();
      const agreed = view.confirmLeave();
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      await settingNamed("Discard").buttons[1].click();
      expect(await agreed).toBe(true);
      await view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
      expect(modals).toHaveLength(1);
      expect(view.getState().module).toBe("decisions");
      await view.onClose();
    });

    it("asks again for the next move; the agreement covers one", async () => {
      const { view } = await dirtyView();
      const agreed = view.confirmLeave();
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      await settingNamed("Discard").buttons[1].click();
      await agreed;
      await view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
      resetObsidianStandIn();
      const next = view.setState({ projectPath: "P", module: "risks", item: null, tab: null }, {} as any);
      await vi.waitFor(() => expect(modals).toHaveLength(1));
      await settingNamed("Discard").buttons[0].click();
      await next;
      expect(view.getState().module).toBe("decisions");
      await view.onClose();
    });

    it("does not ask for the same state again, or when nothing is unsaved", async () => {
      const { view } = await dirtyView();
      await view.setState({ projectPath: "P", module: "risks", item: null, tab: null }, {} as any);
      expect(modals).toHaveLength(0);
      const clean = new WorkspaceView(new WorkspaceLeaf(makeApp().app), plugin(makeApp().app) as any);
      await clean.setState({ projectPath: null }, {} as any);
      expect(modals).toHaveLength(0);
      await view.onClose();
    });
  });

  it("opens a project, remembers it, and round-trips its state", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    const p = plugin(env.app);
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), p as any);
    await view.setState({ projectPath: "P", module: "decisions", item: null, tab: null }, {} as any);
    flushSync();
    expect(view.getDisplayText()).toBe("Payments");
    expect(p.rememberProject).toHaveBeenCalledWith("P", "Payments");
    expect(view.contentEl.textContent).toContain("Decisions");
    expect(view.getState()).toEqual({ projectPath: "P", module: "decisions", item: null, tab: null });
    expect(view.getViewType()).toBe(VIEW_TYPE_WORKSPACE);
    await view.onClose();
    expect(env.vault.listenerCount()).toBe(0);
  });

  it("releases its store on close", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    const p = plugin(env.app);
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), p as any);
    await view.setState({ projectPath: "P" }, {} as any);
    expect(p.registry.size()).toBe(1);
    await view.onClose();
    expect(p.registry.size()).toBe(0);
  });

  it("falls back to the welcome screen when the folder is gone", async () => {
    const env = makeApp();
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
    await view.setState({ projectPath: "Missing" }, {} as any);
    flushSync();
    expect(notices).toEqual(["Project folder not found"]);
    expect(view.getState()).toEqual({ projectPath: null, module: "overview", item: null, tab: null });
    expect(view.contentEl.textContent).toContain("New project…");
  });

  it("reports an unreadable architect.json distinctly", async () => {
    const env = makeApp();
    await env.vault.seed("P/architect.json", "{ broken");
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
    await view.setState({ projectPath: "P" }, {} as any);
    flushSync();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("architect.json could not be read");
    expect(notices).not.toContain("Project folder not found");
    await view.onClose();
  });

  it("keeps only the latest of overlapping renders", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Alpha");
    await seedProject(env.vault, "Q", "Beta");
    const p = plugin(env.app);
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), p as any);
    const first = view.setState({ projectPath: "P" }, {} as any);
    const second = view.setState({ projectPath: "Q" }, {} as any);
    await Promise.all([first, second]);
    flushSync();
    expect(view.contentEl.querySelectorAll(".ac-workspace")).toHaveLength(1);
    expect(view.getDisplayText()).toBe("Beta");
    expect(view.getState().projectPath).toBe("Q");
    expect(p.registry.size()).toBe(1);
    await view.onClose();
    expect(env.vault.listenerCount()).toBe(0);
    expect(p.registry.size()).toBe(0);
  });

  it("reloads when files in the project change", async () => {
    vi.useFakeTimers();
    try {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
      await view.setState({ projectPath: "P" }, {} as any);
      await env.vault.seed("P/architect.json", JSON.stringify({ name: "Renamed" }));
      // With fake timers, vi.waitFor advances the clock on every check.
      await vi.waitFor(() => expect(view.getDisplayText()).toBe("Renamed"));
      await view.onClose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks Obsidian to redraw the tab header when the project is renamed, and only then", async () => {
    vi.useFakeTimers();
    try {
      const env = makeApp();
      await seedProject(env.vault, "P", "Payments");
      const leaf = new WorkspaceLeaf(env.app);
      const updateHeader = vi.fn();
      (leaf as unknown as { updateHeader: () => void }).updateHeader = updateHeader;
      const view = new WorkspaceView(leaf, plugin(env.app) as any);
      await view.setState({ projectPath: "P" }, {} as any);
      await env.vault.seed("P/notes.json", "{}");
      await vi.advanceTimersByTimeAsync(1000);
      expect(updateHeader).not.toHaveBeenCalled();
      await env.vault.seed("P/architect.json", JSON.stringify({ name: "Renamed" }));
      await vi.waitFor(() => expect(updateHeader).toHaveBeenCalledTimes(1));
      expect(view.getDisplayText()).toBe("Renamed");
      await view.onClose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says that unsaved edits were discarded when the tab is closed with some", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    const view = new WorkspaceView(new WorkspaceLeaf(env.app), plugin(env.app) as any);
    await view.setState({ projectPath: "P" }, {} as any);
    await view.onClose();
    expect(notices).toEqual([]);
    await view.setState({ projectPath: "P" }, {} as any);
    view.guard.register(() => true);
    await view.onClose();
    expect(notices).toEqual(["Unsaved edits in Payments were discarded."]);
  });
});
