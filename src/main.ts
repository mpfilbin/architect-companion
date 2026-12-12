import { Notice, Plugin, TFolder, normalizePath, type Menu, type TAbstractFile } from "obsidian";
import { get } from "svelte/store";
import { availableCharacteristics, newQualityItem } from "./domain/quality";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";
import { addRecent, mergeSettings, removeRecent, type ArchitectCompanionSettings } from "./settings";
import { ArchitectCompanionSettingTab } from "./settings-tab";
import { ObsidianNotifier } from "./infrastructure/obsidian/ObsidianNotifier";
import { obsidianVault } from "./infrastructure/obsidian/vault";
import type { ProjectRef } from "./domain/project-ref";
import { findProjects } from "./storage/discovery";
import { KrokiClient } from "./services/kroki";
import { isKrokiHostTrusted } from "./services/kroki-trust";
import { PROJECT_FILES } from "./storage/paths";
import { ProjectStore } from "./storage/ProjectStore";
import { StencilStore } from "./storage/StencilStore";
import { StoreRegistry } from "./storage/StoreRegistry";
import type { Route } from "./ui/host";
import { AddCharacteristicModal } from "./ui/quality/AddCharacteristicModal";
import { openExportReport } from "./ui/report/export-report";
import { InitProjectModal } from "./ui/modals/InitProjectModal";
import { ProjectSuggestModal } from "./ui/modals/ProjectSuggestModal";
import { unmountAllSketches } from "./ui/sketches/react/mountSketch";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "./ui/WorkspaceView";

export default class ArchitectCompanionPlugin extends Plugin implements ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings = mergeSettings(null);

  /** Kroki is on only when data.json says so and this device has confirmed that server (C-12). */
  kroki = new KrokiClient(() => ({ url: this.settings.kroki.url, enabled: this.settings.kroki.enabled && isKrokiHostTrusted(this.app, this.settings.kroki.url) }));

  /** The vault, behind its ports. */
  private readonly vault = obsidianVault(this.app);
  private readonly files = this.vault.files;

  readonly notifier = new ObsidianNotifier();

  stencils = new StencilStore(this.files, () => this.settings.stencilFolder);

  private stores!: StoreRegistry;

  async onload(): Promise<void> {
    this.stores = new StoreRegistry(this.vault);
    await this.loadSettings();
    this.registerView(VIEW_TYPE_WORKSPACE, (leaf) => new WorkspaceView(leaf, this));
    this.addRibbonIcon("drafting-compass", "Open Architect Companion", () => void this.openWorkspace());
    this.addCommand({ id: "open-workspace", name: "Open workspace", callback: () => void this.openWorkspace() });
    this.addCommand({ id: "open-project", name: "Open project…", callback: () => void this.chooseProject() });
    this.addCommand({ id: "new-stakeholder", name: "New stakeholder", callback: () => void this.openRoute({ module: "vision", item: "", tab: "stakeholders" }) });
    this.addCommand({ id: "new-work-package", name: "New work package", callback: () => void this.openRoute({ module: "roadmap", item: "", tab: "packages" }) });
    this.addCommand({ id: "new-compliance-review", name: "New compliance review", callback: () => void this.openRoute({ module: "governance", item: "", tab: "reviews" }) });
    this.addCommand({ id: "new-change-request", name: "New change request", callback: () => void this.openRoute({ module: "governance", item: "", tab: "changes" }) });
    this.addCommand({ id: "new-principle", name: "New principle", callback: () => void this.openRoute({ module: "principles", item: "", tab: null }) });
    this.addCommand({ id: "new-requirement", name: "New requirement", callback: () => void this.openRoute({ module: "requirements", item: "", tab: null }) });
    this.addCommand({ id: "new-risk", name: "New risk", callback: () => void this.openRoute({ module: "risks", item: "", tab: null }) });
    this.addCommand({ id: "new-decision", name: "New decision", callback: () => void this.openRoute({ module: "decisions", item: "", tab: null }) });
    this.addCommand({ id: "new-diagram", name: "New diagram", callback: () => void this.openRoute({ module: "diagrams", item: "", tab: null }) });
    this.addCommand({ id: "new-sketch", name: "New sketch", callback: () => void this.openRoute({ module: "sketches", item: "", tab: null }) });
    this.addCommand({ id: "new-note", name: "New note", callback: () => void this.openRoute({ module: "notes", item: "", tab: null }) });
    this.addCommand({ id: "link-note", name: "Link existing note", callback: () => void this.openRoute({ module: "notes", item: null, tab: "link" }) });
    this.addCommand({ id: "export-architecture-report", name: "Export architecture report", callback: () => void this.exportReport() });
    this.addCommand({ id: "add-quality-characteristic", name: "Add quality characteristic", callback: () => void this.addCharacteristic() });
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => this.addFolderMenuItem(menu, file)));
    this.addSettingTab(new ArchitectCompanionSettingTab(this.app, this));
  }

  onunload(): void {
    unmountAllSketches();
  }

  /** Reveals an existing workspace tab, or opens one on the welcome screen. */
  async openWorkspace(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_WORKSPACE)[0];
    if (existing) {
      await this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_WORKSPACE, active: true, state: { projectPath: null } });
    await this.app.workspace.revealLeaf(leaf);
  }

  acquireStore(path: string): Promise<ProjectStore> {
    return this.stores.acquire(path);
  }

  releaseStore(store: ProjectStore): void {
    this.stores.release(store);
  }

  /**
   * The workspace tab the commands, the ribbon and the folder menu work with: the active one, else an open one
   * (preferring one that has a project). The same rule for all of them, so a note open in another tab does not make
   * "New risk" claim no project is open, and a second workspace tab is not opened each time.
   */
  private findWorkspace(): WorkspaceView | null {
    const active = this.app.workspace.getActiveViewOfType(WorkspaceView);
    if (active) return active;
    const views = this.app.workspace
      .getLeavesOfType(VIEW_TYPE_WORKSPACE)
      .map((leaf) => leaf.view)
      .filter((view): view is WorkspaceView => view instanceof WorkspaceView);
    return views.find((view) => view.projectPath) ?? views[0] ?? null;
  }

  async openProject(path: string): Promise<void> {
    const existing = this.findWorkspace();
    if (existing && !(await existing.confirmLeave())) return;
    const leaf = existing?.leaf ?? this.app.workspace.getLeaf("tab");
    await leaf.setViewState({
      type: VIEW_TYPE_WORKSPACE,
      active: true,
      state: { projectPath: path, module: "overview", item: null, tab: null },
    });
    await this.app.workspace.revealLeaf(leaf);
  }

  private activeWorkspace(): WorkspaceView | null {
    const view = this.findWorkspace();
    if (!view || !view.projectPath) {
      new Notice("Open an Architect Companion project first");
      return null;
    }
    return view;
  }

  /** Navigates the active workspace tab (re-rendering it) to a route within its project. False if there is no project or the user kept editing. */
  async openRoute(route: Route): Promise<boolean> {
    const view = this.activeWorkspace();
    if (!view || !(await view.confirmLeave())) return false;
    await view.leaf.setViewState({
      type: VIEW_TYPE_WORKSPACE,
      active: true,
      state: { projectPath: view.projectPath, ...route },
    });
    // The workspace may be a tab that was not in front.
    await this.app.workspace.revealLeaf(view.leaf);
    return true;
  }

  private async exportReport(): Promise<void> {
    const view = this.activeWorkspace();
    const project = view?.projectState;
    if (!view || !project) return;
    openExportReport(this.app, this, project);
  }

  private async addCharacteristic(): Promise<void> {
    const view = this.activeWorkspace();
    if (!view) return;
    if (!(await this.openRoute({ module: "quality", item: null, tab: null }))) return;
    // Re-read after navigating: re-rendering the view replaces its ProjectState.
    const project = view.projectState;
    if (!project) return;
    const available = availableCharacteristics(get(project.current)?.snapshot.quality.items ?? []);
    if (available.length === 0) {
      new Notice("All catalog characteristics are already in this project");
      return;
    }
    new AddCharacteristicModal(this.app, available, (catalogId) => {
      void project.run((store) => store.upsertQualityItem(newQualityItem(catalogId, crypto.randomUUID())));
    }).open();
  }

  async createProject(parent: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.create(this.vault, parent, name, description)).root;
  }

  async initializeProject(folder: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.initialize(this.vault, folder, name, description)).root;
  }

  findProjects(): Promise<ProjectRef[]> {
    return findProjects(this.files);
  }

  async chooseProject(): Promise<void> {
    const projects = await this.findProjects();
    if (projects.length === 0) {
      new Notice("No Architect Companion projects in this vault yet");
      return;
    }
    new ProjectSuggestModal(this.app, projects, (project) => void this.openProject(project.path)).open();
  }

  addFolderMenuItem(menu: Menu, file: TAbstractFile): void {
    if (!(file instanceof TFolder) || file.path === "/") return;
    const isProject = this.app.vault.getFileByPath(normalizePath(`${file.path}/${PROJECT_FILES.meta}`)) !== null;
    menu.addItem((item) =>
      item
        .setTitle(isProject ? "Open as Architect project" : "Make Architect project…")
        .setIcon("drafting-compass")
        .onClick(() => {
          if (isProject) {
            void this.openProject(file.path);
          } else {
            new InitProjectModal(this.app, file.path, (folder, name, description) => this.initializeProject(folder, name, description), (root) => void this.openProject(root)).open();
          }
        }),
    );
  }

  openSettings(): void {
    const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
    setting?.open();
    setting?.openTabById((this.manifest as { id: string }).id);
  }

  async rememberProject(path: string, name: string): Promise<void> {
    // Every command that moves within the project renders it again; the list changes only for another project or name.
    const latest = this.settings.recentProjects[0];
    if (latest && latest.path === path && latest.name === name) return;
    this.settings.recentProjects = addRecent(this.settings.recentProjects, { path, name, openedAt: new Date().toISOString() });
    await this.saveSettings();
  }

  async forgetProject(path: string): Promise<void> {
    this.settings.recentProjects = removeRecent(this.settings.recentProjects, path);
    await this.saveSettings();
  }

  async clearRecentProjects(): Promise<void> {
    this.settings.recentProjects = [];
    await this.saveSettings();
  }

  /** What data.json held, so keys this version does not know (a newer version's, or the user's) survive its saves. */
  private storedData: Record<string, unknown> = {};

  async loadSettings(): Promise<void> {
    const stored: unknown = await this.loadData();
    this.storedData = stored && typeof stored === "object" && !Array.isArray(stored) ? { ...(stored as Record<string, unknown>) } : {};
    this.settings = mergeSettings(stored);
    const { enabled, url } = this.settings.kroki;
    if (enabled && !isKrokiHostTrusted(this.app, url)) {
      new Notice(`Kroki is switched on in this vault's settings for ${url}, but this device has not confirmed that server, so diagrams are not sent to it. Turn it on in the Architect Companion settings to confirm.`, 15000);
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData({ ...this.storedData, ...this.settings });
  }
}
