// tests/main.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TFolder, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { writable } from "svelte/store";
import { CHARACTERISTICS } from "../src/domain/catalog";
import { newQualityItem } from "../src/domain/quality";
import ArchitectCompanionPlugin from "../src/main";
import { trustKrokiHost } from "../src/services/kroki-trust";
import { ArchitectCompanionSettingTab } from "../src/settings-tab";
import { NavigationGuard } from "../src/ui/navigation-guard";
import { InitProjectModal } from "../src/ui/modals/InitProjectModal";
import { AddCharacteristicModal } from "../src/ui/quality/AddCharacteristicModal";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "../src/ui/WorkspaceView";
import { makeApp, seedProject } from "./support/vault";

// main.ts imports the tldraw island; tests never load real React or tldraw.
vi.mock("../src/ui/sketches/react/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

beforeEach(() => resetObsidianStandIn());

async function load(stored?: unknown) {
  const env = makeApp();
  const plugin = new ArchitectCompanionPlugin(env.app, {} as never) as any;
  plugin.data = stored ?? null;
  await plugin.onload();
  return { plugin, ...env };
}

function fakeMenu() {
  const items: { title: string; icon: string; click: () => void }[] = [];
  return {
    items,
    addItem(cb: (item: any) => void) {
      const item: any = {
        setTitle: (title: string) => ((item.title = title), item),
        setIcon: (icon: string) => ((item.icon = icon), item),
        onClick: (click: () => void) => ((item.click = click), item),
      };
      cb(item);
      items.push(item);
    },
  };
}

describe("ArchitectCompanionPlugin", () => {
  it("validates stored settings", async () => {
    const { plugin } = await load({ recentProjects: [{ path: 1 }] });
    expect(plugin.settings).toEqual({ recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey: "", collapsedTradeoffs: [], stencilFolder: "Stencils", diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } });
  });

  it("keeps Kroki off, and says so, when stored settings switch it on for a server this device has not confirmed", async () => {
    const { plugin } = await load({ kroki: { enabled: true, url: "https://kroki.example.com" } });
    expect(plugin.settings.kroki).toEqual({ enabled: true, url: "https://kroki.example.com" });
    expect(plugin.kroki.enabled).toBe(false);
    expect(notices).toEqual([
      "Kroki is switched on in this vault's settings for https://kroki.example.com, but this device has not confirmed that server, so diagrams are not sent to it. Turn it on in the Architect Companion settings to confirm.",
    ]);
  });

  it("turns Kroki on only for the server this device confirmed", async () => {
    const env = makeApp();
    trustKrokiHost(env.app, "https://kroki.example.com");
    const plugin = new ArchitectCompanionPlugin(env.app, {} as never) as any;
    plugin.data = { kroki: { enabled: true, url: "https://kroki.example.com" } };
    await plugin.onload();
    expect(plugin.kroki.enabled).toBe(true);
    expect(notices).toEqual([]);
    plugin.settings.kroki.url = "https://elsewhere.example.com";
    expect(plugin.kroki.enabled).toBe(false);
  });

  it("loads a stored tldraw license key and keeps it when settings are saved", async () => {
    const { plugin } = await load({ tldrawLicenseKey: " tldraw-key " });
    expect(plugin.settings.tldrawLicenseKey).toBe("tldraw-key");
    await plugin.rememberProject("A", "Alpha");
    expect(plugin.data.tldrawLicenseKey).toBe("tldraw-key");
  });

  it("keeps keys of data.json that this version does not know when settings are saved", async () => {
    const { plugin } = await load({ recentProjects: [], futureSetting: { a: 1 } });
    await plugin.rememberProject("A", "Alpha");
    expect(plugin.data.futureSetting).toEqual({ a: 1 });
    expect(plugin.data.recentProjects.map((item: any) => item.path)).toEqual(["A"]);
    expect(plugin.settings).not.toHaveProperty("futureSetting");
  });

  it("does not write the settings again when the project and name are the ones remembered last", async () => {
    const { plugin } = await load();
    const save = vi.spyOn(plugin, "saveData");
    await plugin.rememberProject("A", "Alpha");
    await plugin.rememberProject("A", "Alpha");
    expect(save).toHaveBeenCalledTimes(1);
    await plugin.rememberProject("A", "Alpha renamed");
    expect(save).toHaveBeenCalledTimes(2);
    await plugin.rememberProject("B", "Beta");
    await plugin.rememberProject("A", "Alpha renamed");
    expect(save).toHaveBeenCalledTimes(4);
  });

  it("loads the collapsed trade-offs and keeps them when settings are saved", async () => {
    const { plugin } = await load({ collapsedTradeoffs: ["P::a::b", 3, "P::a::b"] });
    expect(plugin.settings.collapsedTradeoffs).toEqual(["P::a::b"]);
    await plugin.rememberProject("A", "Alpha");
    expect(plugin.data.collapsedTradeoffs).toEqual(["P::a::b"]);
  });

  it("registers the workspace view, ribbon icon, commands and settings tab", async () => {
    const { plugin } = await load();
    expect(plugin.views.has(VIEW_TYPE_WORKSPACE)).toBe(true);
    expect(plugin.ribbonIcons).toHaveLength(1);
    expect(plugin.commands.map((command: any) => command.id)).toEqual(expect.arrayContaining(["open-workspace", "open-project"]));
    expect(plugin.settingTabs[0]).toBeInstanceOf(ArchitectCompanionSettingTab);
  });

  it("opens a project in the active workspace tab, else a new tab", async () => {
    const { plugin, workspace } = await load();
    await plugin.openProject("P");
    expect(workspace.leaves).toHaveLength(1);
    expect(workspace.leaves[0].viewState).toEqual({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "overview", item: null, tab: null },
    });
    const activeLeaf = { setViewState: async (state: unknown) => ((activeLeaf as any).state = state) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf: activeLeaf, guard: new NavigationGuard() });
    await plugin.openProject("Q");
    expect(workspace.leaves).toHaveLength(1);
    expect((activeLeaf as any).state.state.projectPath).toBe("Q");
  });

  it("tells the user when the vault has no projects", async () => {
    const { plugin } = await load();
    await plugin.chooseProject();
    expect(notices).toEqual(["No Architect Companion projects in this vault yet"]);
  });

  it("adds folder menu items for projects and plain folders, not the vault root", async () => {
    const { plugin, vault, workspace } = await load();
    await seedProject(vault, "P");
    await vault.createFolder("Plain");
    const projectMenu = fakeMenu();
    plugin.addFolderMenuItem(projectMenu, vault.getFolderByPath("P"));
    expect(projectMenu.items[0].title).toBe("Open as Architect project");
    projectMenu.items[0].click();
    await Promise.resolve();
    expect(workspace.leaves[0].viewState.state.projectPath).toBe("P");

    const plainMenu = fakeMenu();
    plugin.addFolderMenuItem(plainMenu, vault.getFolderByPath("Plain"));
    expect(plainMenu.items[0].title).toBe("Make Architect project…");
    plainMenu.items[0].click();
    expect(modals.at(-1)).toBeInstanceOf(InitProjectModal);

    const rootMenu = fakeMenu();
    plugin.addFolderMenuItem(rootMenu, new TFolder("/"));
    expect(rootMenu.items).toHaveLength(0);
  });

  it("remembers, forgets and clears recent projects", async () => {
    const { plugin } = await load();
    await plugin.rememberProject("A", "Alpha");
    await plugin.rememberProject("B", "Beta");
    expect(plugin.data.recentProjects.map((item: any) => item.path)).toEqual(["B", "A"]);
    await plugin.forgetProject("B");
    expect(plugin.settings.recentProjects.map((item: any) => item.path)).toEqual(["A"]);
    await plugin.clearRecentProjects();
    expect(plugin.data).toEqual({ recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey: "", collapsedTradeoffs: [], stencilFolder: "Stencils", diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } });
  });

  it("adds New … commands that open an item in the active project", async () => {
    const { plugin, workspace } = await load();
    expect(plugin.commands.map((c: any) => c.id)).toEqual(
      expect.arrayContaining(["new-principle", "new-stakeholder", "new-requirement", "new-risk", "new-decision", "add-quality-characteristic"]),
    );
    plugin.commands.find((c: any) => c.id === "new-risk").callback();
    await Promise.resolve();
    expect(notices).toContain("Open an Architect Companion project first");

    const leaf = { setViewState: vi.fn(async () => {}) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    await plugin.openRoute({ module: "requirements", item: "", tab: null });
    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "requirements", item: "", tab: null },
    });
    plugin.commands.find((c: any) => c.id === "new-stakeholder").callback();
    await vi.waitFor(() =>
      expect(leaf.setViewState).toHaveBeenLastCalledWith({
        type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "vision", item: "", tab: "stakeholders" },
      }),
    );
  });

  it("works with a workspace tab that is open but not the active one", async () => {
    const { plugin, workspace } = await load();
    const leaf = { setViewState: vi.fn(async () => {}) };
    const view = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    // A note has the focus; the workspace is another tab.
    workspace.activeView = { notAWorkspace: true };
    workspace.typedLeaves.push({ viewType: VIEW_TYPE_WORKSPACE, view });
    plugin.commands.find((c: any) => c.id === "new-risk").callback();
    await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalled());
    expect(notices).not.toContain("Open an Architect Companion project first");
    expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: expect.objectContaining({ projectPath: "P", module: "risks" }),
    });
  });

  it("opens a project in the open workspace tab instead of adding another each time", async () => {
    const { plugin, workspace } = await load();
    const leaf = { setViewState: vi.fn(async () => {}) };
    const view = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    workspace.activeView = { notAWorkspace: true };
    workspace.typedLeaves.push({ viewType: VIEW_TYPE_WORKSPACE, view });
    const getLeaf = vi.spyOn(workspace, "getLeaf");
    await plugin.openProject("Q");
    await plugin.openProject("R");
    expect(getLeaf).not.toHaveBeenCalled();
    expect(leaf.setViewState).toHaveBeenLastCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "R", module: "overview", item: null, tab: null },
    });
  });

  it("openRoute keeps the view when the user cancels the discard prompt", async () => {
    const { plugin, workspace } = await load();
    const leaf = { setViewState: vi.fn(async () => {}) };
    const guard = new NavigationGuard();
    guard.register(() => true);
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard, app: plugin.app, project: { store: { root: "P" } } });
    const done = plugin.openRoute({ module: "risks", item: "", tab: null });
    await vi.waitFor(() => expect(() => settingNamed("Discard")).not.toThrow());
    await settingNamed("Discard").buttons[0].click(); // Cancel
    expect(await done).toBe(false);
    expect(leaf.setViewState).not.toHaveBeenCalled();
  });

  it("Add quality characteristic uses the project state after re-rendering, and says when nothing is left", async () => {
    const { plugin, workspace } = await load();
    const stale = { store: { root: "P" }, current: writable({ snapshot: { quality: { items: [] } } }), run: vi.fn() };
    const fresh = { store: { root: "P" }, current: writable({ snapshot: { quality: { items: [newQualityItem("performance", "q1")] } } }), run: vi.fn() };
    const view: any = Object.assign(Object.create(WorkspaceView.prototype), { project: stale, guard: new NavigationGuard() });
    view.leaf = { setViewState: vi.fn(async () => { view.project = fresh; }) };
    workspace.activeView = view;

    plugin.commands.find((c: any) => c.id === "add-quality-characteristic").callback();
    await vi.waitFor(() => expect(modals.at(-1)).toBeInstanceOf(AddCharacteristicModal));
    const modal: any = modals.at(-1);
    expect(modal.available.map((def: { id: string }) => def.id)).not.toContain("performance");
    modal.onadd("security");
    expect(fresh.run).toHaveBeenCalledTimes(1);
    expect(stale.run).not.toHaveBeenCalled();

    const all = CHARACTERISTICS.map((def, i) => newQualityItem(def.id, `q${i}`));
    fresh.current.set({ snapshot: { quality: { items: all } } });
    const opened = modals.length;
    plugin.commands.find((c: any) => c.id === "add-quality-characteristic").callback();
    await vi.waitFor(() => expect(notices).toContain("All catalog characteristics are already in this project"));
    expect(modals.length).toBe(opened);
  });

  it("adds a New diagram command", async () => {
    const { plugin, workspace } = await load();
    expect(plugin.commands.map((c: any) => c.id)).toContain("new-diagram");
    const leaf = { setViewState: vi.fn(async () => {}) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    plugin.commands.find((c: any) => c.id === "new-diagram").callback();
    await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "diagrams", item: "", tab: null },
    }));
  });

  it("adds an Export architecture report command that needs a project", async () => {
    const { plugin } = await load();
    expect(plugin.commands.map((c: any) => c.id)).toContain("export-architecture-report");
    plugin.commands.find((c: any) => c.id === "export-architecture-report").callback();
    await vi.waitFor(() => expect(notices).toContain("Open an Architect Companion project first"));
  });

  it("unmounts every sketch island on unload", async () => {
    const { plugin } = await load();
    const { unmountAllSketches } = await import("../src/ui/sketches/react/mountSketch");
    plugin.onunload();
    expect(unmountAllSketches).toHaveBeenCalled();
  });

  it("adds a New sketch command", async () => {
    const { plugin, workspace } = await load();
    expect(plugin.commands.map((c: any) => c.id)).toContain("new-sketch");
    const leaf = { setViewState: vi.fn(async () => {}) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    plugin.commands.find((c: any) => c.id === "new-sketch").callback();
    await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "sketches", item: "", tab: null },
    }));
  });

  it("registers the notes commands", async () => {
    const { plugin } = await load();
    expect(plugin.commands.map((c: any) => c.id)).toEqual(expect.arrayContaining(["new-note", "link-note"]));
  });

  it("New note opens the notes module with a new item", async () => {
    const { plugin, workspace } = await load();
    const leaf = { setViewState: vi.fn(async () => {}) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    plugin.commands.find((c: any) => c.id === "new-note").callback();
    await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "notes", item: "", tab: null },
    }));
  });

  it("Link existing note opens the notes module on the link tab", async () => {
    const { plugin, workspace } = await load();
    const leaf = { setViewState: vi.fn(async () => {}) };
    workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
    plugin.commands.find((c: any) => c.id === "link-note").callback();
    await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith({
      type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "notes", item: null, tab: "link" },
    }));
  });
});
