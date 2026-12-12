import { Notice, Plugin } from "obsidian";
import { addFolderMenuItem, commands, type CommandDeps } from "./composition/commands";
import { compose, type Composition } from "./composition/compose";
import { isKrokiHostTrusted } from "./services/kroki-trust";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";
import { addRecent, mergeSettings, removeRecent, type ArchitectCompanionSettings } from "./settings";
import { ArchitectCompanionSettingTab } from "./settings-tab";
import type { ProjectRef } from "./domain/project-ref";
import { findProjects } from "./storage/discovery";
import { ProjectStore } from "./storage/ProjectStore";
import { unmountAllSketches } from "./ui/sketches/react/mountSketch";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "./ui/WorkspaceView";

export default class ArchitectCompanionPlugin extends Plugin implements ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings = mergeSettings(null);

  private built!: Composition;

  get kroki() {
    return this.built.kroki;
  }

  get stencils() {
    return this.built.stencils;
  }

  get notifier() {
    return this.built.notifier;
  }

  async onload(): Promise<void> {
    this.built = compose(this.app, () => this.settings);
    await this.loadSettings();
    const deps: CommandDeps = { app: this.app, host: this, files: this.built.vault.files, navigator: this.built.navigator, notifier: this.built.notifier };
    this.registerView(VIEW_TYPE_WORKSPACE, (leaf) => new WorkspaceView(leaf, this));
    this.addRibbonIcon("drafting-compass", "Open Architect Companion", () => void this.built.navigator.openWorkspace());
    for (const command of commands(deps)) this.addCommand(command);
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => addFolderMenuItem(deps, menu, file)));
    this.addSettingTab(new ArchitectCompanionSettingTab(this.app, this));
  }

  onunload(): void {
    unmountAllSketches();
  }

  openProject(path: string): Promise<void> {
    return this.built.navigator.openProject(path);
  }

  acquireStore(path: string): Promise<ProjectStore> {
    return this.built.stores.acquire(path);
  }

  releaseStore(store: ProjectStore): void {
    this.built.stores.release(store);
  }

  async createProject(parent: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.create(this.built.vault, parent, name, description)).root;
  }

  async initializeProject(folder: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.initialize(this.built.vault, folder, name, description)).root;
  }

  findProjects(): Promise<ProjectRef[]> {
    return findProjects(this.built.vault.files);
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
