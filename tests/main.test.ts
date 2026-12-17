// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TFolder, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { writable } from "svelte/store";
import { CHARACTERISTICS } from "../src/domain/catalog";
import { newQualityItem } from "../src/domain/quality";
import ArchitectCompanionPlugin from "../src/main";
import { trustKrokiHost } from "../src/infrastructure/obsidian/kroki-trust";
import { ArchitectCompanionSettingTab } from "../src/infrastructure/obsidian/SettingsTab";
import { NavigationGuard } from "../src/ui/navigation-guard";
import { InitProjectModal } from "../src/infrastructure/obsidian/InitProjectModal";
import { AddCharacteristicModal } from "../src/infrastructure/obsidian/AddCharacteristicModal";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "../src/infrastructure/obsidian/WorkspaceView";
import { makeApp, seedProject } from "./support/vault";

// main.ts imports the tldraw island; tests never load real React or tldraw.
vi.mock("../src/infrastructure/tldraw/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

const DEFAULT_DATA = { recentProjects: [], kroki: { enabled: false, url: "https://kroki.io" }, tldrawLicenseKey: "", collapsedTradeoffs: [], stencilFolder: "Stencils", diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } };
const NO_PROJECT = "Open an Architect Companion project first";

async function load(stored?: unknown) {
  const env = makeApp();
  const plugin = new ArchitectCompanionPlugin(env.app, {} as never) as any;
  plugin.data = stored ?? null;
  await plugin.onload();
  return { plugin, ...env };
}

/** A plugin whose active workspace view shows project P. */
async function loadWithProject() {
  const loaded = await load();
  const leaf = { setViewState: vi.fn(async () => {}) };
  loaded.workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
  return { ...loaded, leaf };
}

/** A plugin with a workspace tab open that is not the active one: a note has the focus. */
async function loadWithBackgroundTab() {
  const loaded = await load();
  const leaf = { setViewState: vi.fn(async () => {}) };
  const view = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard: new NavigationGuard(), project: { store: { root: "P" } } });
  loaded.workspace.activeView = { notAWorkspace: true };
  loaded.workspace.typedLeaves.push({ viewType: VIEW_TYPE_WORKSPACE, view });
  return { ...loaded, leaf };
}

const command = (plugin: any, id: string) => plugin.commands.find((c: any) => c.id === id);
const commandIds = (plugin: any): string[] => plugin.commands.map((c: any) => c.id);
const routed = (module: string, item: string | null, tab: string | null) => ({ type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module, item, tab } });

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

describe("The Architect Companion plugin", () => {
  beforeEach(() => resetObsidianStandIn());

  describe("Loading", () => {
    describe("when the stored settings are malformed", () => {
      it("validates them", async () => {
        const { plugin } = await load({ recentProjects: [{ path: 1 }] });
        expect(plugin.settings).toEqual(DEFAULT_DATA);
      });
    });

    describe("when stored settings switch Kroki on for a server this device has not confirmed", () => {
      it("keeps the stored setting", async () => {
        const { plugin } = await load({ kroki: { enabled: true, url: "https://kroki.example.com" } });
        expect(plugin.settings.kroki).toEqual({ enabled: true, url: "https://kroki.example.com" });
      });

      it("keeps Kroki off", async () => {
        const { plugin } = await load({ kroki: { enabled: true, url: "https://kroki.example.com" } });
        expect(plugin.kroki.enabled).toBe(false);
      });

      it("says why", async () => {
        await load({ kroki: { enabled: true, url: "https://kroki.example.com" } });
        expect(notices).toEqual([
          "Kroki is switched on in this vault's settings for https://kroki.example.com, but this device has not confirmed that server, so diagrams are not sent to it. Turn it on in the Architect Companion settings to confirm.",
        ]);
      });
    });

    describe("when this device confirmed the server", () => {
      const confirmed = async () => {
        const env = makeApp();
        trustKrokiHost(env.app, "https://kroki.example.com");
        const plugin = new ArchitectCompanionPlugin(env.app, {} as never) as any;
        plugin.data = { kroki: { enabled: true, url: "https://kroki.example.com" } };
        await plugin.onload();
        return plugin;
      };

      it("turns Kroki on", async () => {
        expect((await confirmed()).kroki.enabled).toBe(true);
      });

      it("shows no notice", async () => {
        await confirmed();
        expect(notices).toEqual([]);
      });

      it("turns Kroki off again when the URL changes to another server", async () => {
        const plugin = await confirmed();
        plugin.settings.kroki.url = "https://elsewhere.example.com";
        expect(plugin.kroki.enabled).toBe(false);
      });
    });

    describe("when a tldraw license key is stored", () => {
      it("loads it, trimmed", async () => {
        const { plugin } = await load({ tldrawLicenseKey: " tldraw-key " });
        expect(plugin.settings.tldrawLicenseKey).toBe("tldraw-key");
      });

      it("keeps it when the settings are saved", async () => {
        const { plugin } = await load({ tldrawLicenseKey: " tldraw-key " });
        await plugin.rememberProject("A", "Alpha");
        expect(plugin.data.tldrawLicenseKey).toBe("tldraw-key");
      });
    });

    describe("when data.json has keys this version does not know", () => {
      it("keeps them when the settings are saved", async () => {
        const { plugin } = await load({ recentProjects: [], futureSetting: { a: 1 } });
        await plugin.rememberProject("A", "Alpha");
        expect(plugin.data.futureSetting).toEqual({ a: 1 });
      });

      it("still saves the known settings", async () => {
        const { plugin } = await load({ recentProjects: [], futureSetting: { a: 1 } });
        await plugin.rememberProject("A", "Alpha");
        expect(plugin.data.recentProjects.map((item: any) => item.path)).toEqual(["A"]);
      });

      it("keeps them out of the validated settings", async () => {
        const { plugin } = await load({ recentProjects: [], futureSetting: { a: 1 } });
        expect(plugin.settings).not.toHaveProperty("futureSetting");
      });
    });

    describe("when collapsed trade-offs are stored", () => {
      it("loads the valid, distinct keys", async () => {
        const { plugin } = await load({ collapsedTradeoffs: ["P::a::b", 3, "P::a::b"] });
        expect(plugin.settings.collapsedTradeoffs).toEqual(["P::a::b"]);
      });

      it("keeps them when the settings are saved", async () => {
        const { plugin } = await load({ collapsedTradeoffs: ["P::a::b", 3, "P::a::b"] });
        await plugin.rememberProject("A", "Alpha");
        expect(plugin.data.collapsedTradeoffs).toEqual(["P::a::b"]);
      });
    });
  });

  describe("Registering", () => {
    it("registers the workspace view", async () => {
      const { plugin } = await load();
      expect(plugin.views.has(VIEW_TYPE_WORKSPACE)).toBe(true);
    });

    it("registers one ribbon icon", async () => {
      const { plugin } = await load();
      expect(plugin.ribbonIcons).toHaveLength(1);
    });

    it("registers the commands to open a workspace and a project", async () => {
      const { plugin } = await load();
      expect(commandIds(plugin)).toEqual(expect.arrayContaining(["open-workspace", "open-project"]));
    });

    it("registers the settings tab", async () => {
      const { plugin } = await load();
      expect(plugin.settingTabs[0]).toBeInstanceOf(ArchitectCompanionSettingTab);
    });

    it.each(["new-principle", "new-stakeholder", "new-requirement", "new-risk", "new-decision", "add-quality-characteristic", "new-diagram", "new-sketch", "new-note", "link-note", "export-architecture-report"])("registers the %s command", async (id) => {
      const { plugin } = await load();
      expect(commandIds(plugin)).toContain(id);
    });
  });

  describe("Unloading", () => {
    it("unmounts every sketch island", async () => {
      const { plugin } = await load();
      const { unmountAllSketches } = await import("../src/infrastructure/tldraw/mountSketch");
      plugin.onunload();
      expect(unmountAllSketches).toHaveBeenCalled();
    });
  });

  describe("Opening a project", () => {
    describe("when no workspace tab is active", () => {
      it("opens a new tab on the project's overview", async () => {
        const { plugin, workspace } = await load();
        await plugin.openProject("P");
        expect(workspace.leaves[0].viewState).toEqual({
          type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "P", module: "overview", item: null, tab: null },
        });
      });

      it("opens one tab", async () => {
        const { plugin, workspace } = await load();
        await plugin.openProject("P");
        expect(workspace.leaves).toHaveLength(1);
      });
    });

    describe("when a workspace tab is active", () => {
      const openedInActive = async () => {
        const { plugin, workspace } = await load();
        await plugin.openProject("P");
        const activeLeaf = { setViewState: async (state: unknown) => ((activeLeaf as any).state = state) };
        workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf: activeLeaf, guard: new NavigationGuard() });
        await plugin.openProject("Q");
        return { workspace, activeLeaf };
      };

      it("shows the project in that tab", async () => {
        const { activeLeaf } = await openedInActive();
        expect((activeLeaf as any).state.state.projectPath).toBe("Q");
      });

      it("adds no tab", async () => {
        const { workspace } = await openedInActive();
        expect(workspace.leaves).toHaveLength(1);
      });
    });

    describe("when a workspace tab is open but not the active one", () => {
      const openedTwice = async () => {
        const loaded = await loadWithBackgroundTab();
        const getLeaf = vi.spyOn(loaded.workspace, "getLeaf");
        await loaded.plugin.openProject("Q");
        await loaded.plugin.openProject("R");
        return { ...loaded, getLeaf };
      };

      it("adds no tab each time", async () => {
        expect((await openedTwice()).getLeaf).not.toHaveBeenCalled();
      });

      it("shows the latest project in the open tab", async () => {
        const { leaf } = await openedTwice();
        expect(leaf.setViewState).toHaveBeenLastCalledWith({
          type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: "R", module: "overview", item: null, tab: null },
        });
      });
    });
  });

  describe("Choosing a project", () => {
    describe("when the vault has no projects", () => {
      it("tells the user", async () => {
        const { plugin } = await load();
        command(plugin, "open-project").callback();
        await vi.waitFor(() => expect(notices).toEqual(["No Architect Companion projects in this vault yet"]));
      });
    });
  });

  describe("Adding folder menu items", () => {
    const menuFor = async (path: string) => {
      const { plugin, vault, workspace } = await load();
      await seedProject(vault, "P");
      await vault.createFolder("Plain");
      const menu = fakeMenu();
      workspace.trigger("file-menu", menu, path === "/" ? new TFolder("/") : vault.getFolderByPath(path));
      return { menu, workspace };
    };

    describe("when the folder is a project", () => {
      it("offers to open it as an Architect project", async () => {
        const { menu } = await menuFor("P");
        expect(menu.items[0].title).toBe("Open as Architect project");
      });

      it("opens the project when clicked", async () => {
        const { menu, workspace } = await menuFor("P");
        menu.items[0].click();
        await Promise.resolve();
        expect(workspace.leaves[0].viewState.state.projectPath).toBe("P");
      });
    });

    describe("when the folder is a plain folder", () => {
      it("offers to make it an Architect project", async () => {
        const { menu } = await menuFor("Plain");
        expect(menu.items[0].title).toBe("Make Architect project…");
      });

      it("opens the init dialog when clicked", async () => {
        const { menu } = await menuFor("Plain");
        menu.items[0].click();
        expect(modals.at(-1)).toBeInstanceOf(InitProjectModal);
      });
    });

    describe("when the folder is the vault root", () => {
      it("adds no item", async () => {
        const { menu } = await menuFor("/");
        expect(menu.items).toHaveLength(0);
      });
    });
  });

  describe("Remembering recent projects", () => {
    describe("when projects are remembered", () => {
      it("puts the latest first", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        await plugin.rememberProject("B", "Beta");
        expect(plugin.data.recentProjects.map((item: any) => item.path)).toEqual(["B", "A"]);
      });
    });

    describe("when one is forgotten", () => {
      it("removes it from the settings", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        await plugin.rememberProject("B", "Beta");
        await plugin.forgetProject("B");
        expect(plugin.settings.recentProjects.map((item: any) => item.path)).toEqual(["A"]);
      });
    });

    describe("when they are cleared", () => {
      it("leaves the default data", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        await plugin.clearRecentProjects();
        expect(plugin.data).toEqual(DEFAULT_DATA);
      });
    });

    describe("when the project and name are the ones remembered last", () => {
      it("does not write the settings again", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        const save = vi.spyOn(plugin, "saveData");
        await plugin.rememberProject("A", "Alpha");
        expect(save).not.toHaveBeenCalled();
      });
    });

    describe("when the name changes", () => {
      it("writes the settings again", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        const save = vi.spyOn(plugin, "saveData");
        await plugin.rememberProject("A", "Alpha renamed");
        expect(save).toHaveBeenCalledTimes(1);
      });
    });

    describe("when another project was remembered in between", () => {
      it("writes the settings again for the first", async () => {
        const { plugin } = await load();
        await plugin.rememberProject("A", "Alpha");
        await plugin.rememberProject("B", "Beta");
        const save = vi.spyOn(plugin, "saveData");
        await plugin.rememberProject("A", "Alpha");
        expect(save).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("Running a New … command", () => {
    describe("when no project is open", () => {
      it("asks the user to open one", async () => {
        const { plugin } = await load();
        command(plugin, "new-risk").callback();
        await Promise.resolve();
        expect(notices).toContain(NO_PROJECT);
      });
    });

    describe("when a workspace tab shows a project", () => {
      it("opens a route in that project", async () => {
        const { plugin, leaf } = await loadWithProject();
        command(plugin, "new-requirement").callback();
        await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith(routed("requirements", "", null)));
      });

      it.each([
        ["new-stakeholder", routed("vision", "", "stakeholders")],
        ["new-diagram", routed("diagrams", "", null)],
        ["new-sketch", routed("sketches", "", null)],
        ["new-note", routed("notes", "", null)],
        ["link-note", routed("notes", null, "link")],
      ])("%s opens its module in the project", async (id, state) => {
        const { plugin, leaf } = await loadWithProject();
        command(plugin, id).callback();
        await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith(state));
      });
    });

    describe("when the workspace tab is open but not the active one", () => {
      it("uses it", async () => {
        const { plugin, leaf } = await loadWithBackgroundTab();
        command(plugin, "new-risk").callback();
        await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalledWith({
          type: VIEW_TYPE_WORKSPACE, active: true, state: expect.objectContaining({ projectPath: "P", module: "risks" }),
        }));
      });

      it("does not ask the user to open a project", async () => {
        const { plugin, leaf } = await loadWithBackgroundTab();
        command(plugin, "new-risk").callback();
        await vi.waitFor(() => expect(leaf.setViewState).toHaveBeenCalled());
        expect(notices).not.toContain(NO_PROJECT);
      });
    });
  });

  describe("Opening a route", () => {
    describe("when the user cancels the discard prompt", () => {
      const cancelled = async () => {
        const { plugin, workspace } = await load();
        const leaf = { setViewState: vi.fn(async () => {}) };
        const guard = new NavigationGuard();
        guard.register(() => true);
        workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard, app: plugin.app, plugin: { dialogs: plugin.dialogs }, project: { store: { root: "P" } } });
        command(plugin, "new-risk").callback();
        await vi.waitFor(() => expect(() => settingNamed("Discard")).not.toThrow());
        await settingNamed("Discard").buttons[0].click(); // Cancel
        await Promise.resolve();
        return { leaf };
      };

      it("keeps the view", async () => {
        const { leaf } = await cancelled();
        expect(leaf.setViewState).not.toHaveBeenCalled();
      });
    });
  });

  describe("Adding a quality characteristic", () => {
    const setup = async () => {
      const { plugin, workspace } = await load();
      const stale = { store: { root: "P" }, current: writable({ snapshot: { quality: { items: [] } } }), run: vi.fn() };
      const fresh = { store: { root: "P" }, current: writable({ snapshot: { quality: { items: [newQualityItem("performance", "q1")] } } }), run: vi.fn() };
      const view: any = Object.assign(Object.create(WorkspaceView.prototype), { project: stale, guard: new NavigationGuard() });
      view.leaf = { setViewState: vi.fn(async () => { view.project = fresh; }) };
      workspace.activeView = view;
      return { plugin, stale, fresh };
    };

    describe("when some characteristics are left", () => {
      const opened = async () => {
        const loaded = await setup();
        command(loaded.plugin, "add-quality-characteristic").callback();
        await vi.waitFor(() => expect(modals.at(-1)).toBeInstanceOf(AddCharacteristicModal));
        return { ...loaded, modal: modals.at(-1) as any };
      };

      it("offers only those not in the project after re-rendering", async () => {
        const { modal } = await opened();
        expect(modal.available.map((def: { id: string }) => def.id)).not.toContain("performance");
      });

      it("adds the chosen one through the re-rendered project", async () => {
        const { modal, fresh } = await opened();
        modal.onadd("security");
        await vi.waitFor(() => expect(fresh.run).toHaveBeenCalledTimes(1));
      });

      it("does not use the stale project", async () => {
        const { modal, stale } = await opened();
        modal.onadd("security");
        await vi.waitFor(() => expect(stale.run).not.toHaveBeenCalled());
        await Promise.resolve();
        expect(stale.run).not.toHaveBeenCalled();
      });
    });

    describe("when every catalog characteristic is already in the project", () => {
      const exhausted = async () => {
        const loaded = await setup();
        loaded.fresh.current.set({ snapshot: { quality: { items: CHARACTERISTICS.map((def, i) => newQualityItem(def.id, `q${i}`)) } } });
        const before = modals.length;
        command(loaded.plugin, "add-quality-characteristic").callback();
        await vi.waitFor(() => expect(notices).toContain("All catalog characteristics are already in this project"));
        return before;
      };

      it("says nothing is left", async () => {
        await exhausted();
        expect(notices).toContain("All catalog characteristics are already in this project");
      });

      it("opens no dialog", async () => {
        const before = await exhausted();
        expect(modals.length).toBe(before);
      });
    });
  });

  describe("Exporting the architecture report", () => {
    describe("when no project is open", () => {
      it("asks the user to open one", async () => {
        const { plugin } = await load();
        command(plugin, "export-architecture-report").callback();
        await vi.waitFor(() => expect(notices).toContain(NO_PROJECT));
      });
    });
  });
});
