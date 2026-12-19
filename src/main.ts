import { Plugin } from "obsidian";
import { addFolderMenuItem, commands, type CommandDeps } from "./composition/commands";
import { compose, type Composition } from "./composition/compose";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";
import type { ArchitectCompanionSettings } from "./settings";
import { ArchitectCompanionSettingTab } from "./infrastructure/obsidian/SettingsTab";
import type { ProjectRef } from "./domain/project-ref";
import { findProjects, isProject } from "./storage/discovery";
import type { ProjectData } from "./project/ports/ProjectData";
import { ProjectStore } from "./storage/ProjectStore";
import type { ReportExporter } from "./kernel/ports/ReportExporter";
import { ObsidianReportExporter } from "./composition/ObsidianReportExporter";
import { unmountAllSketches } from "./infrastructure/tldraw/mountSketch";
import { VIEW_TYPE_WORKSPACE, WorkspaceView } from "./infrastructure/obsidian/WorkspaceView";

export default class ArchitectCompanionPlugin extends Plugin implements ArchitectCompanionPluginLike {
  private built!: Composition;

  /** The same object the composition holds: it is set once, after the settings load. */
  settings!: ArchitectCompanionSettings;

  get kroki() {
    return this.built.kroki;
  }

  get stencils() {
    return this.built.stencils;
  }

  get notifier() {
    return this.built.notifier;
  }

  get dialogs() {
    return this.built.dialogs;
  }

  get files() {
    return this.built.files;
  }

  get menus() {
    return this.built.menus;
  }

  get markdown() {
    return this.built.markdown;
  }

  get sourceEditors() {
    return this.built.sourceEditors;
  }

  get sketchCanvases() {
    return this.built.sketchCanvases;
  }

  get stencilFiles() {
    return this.built.stencilFiles;
  }
  get icons() {
    return this.built.icons;
  }

  /** Built once the plugin has loaded, since it works with the plugin itself. */
  reports!: ReportExporter;

  async onload(): Promise<void> {
    this.built = compose(this.app, { load: () => this.loadData(), save: (data) => this.saveData(data) });
    await this.built.settings.load();
    this.settings = this.built.settings.settings;
    this.reports = new ObsidianReportExporter(this.app, this, this.built.navigator);
    const deps: CommandDeps = { app: this.app, host: this, files: this.built.vault.files, navigator: this.built.navigator, notifier: this.built.notifier, dialogs: this.built.dialogs };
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

  acquireStore(path: string): Promise<ProjectData> {
    return this.built.stores.acquire(path);
  }

  releaseStore(store: ProjectData): void {
    this.built.stores.release(store);
  }

  async createProject(parent: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.create(this.built.vault, parent, name, description)).root;
  }

  async initializeProject(folder: string, name: string, description: string): Promise<string> {
    return (await ProjectStore.initialize(this.built.vault, folder, name, description)).root;
  }

  projectExists(path: string): boolean {
    return isProject(this.built.vault.files, path);
  }

  findProjects(): Promise<ProjectRef[]> {
    return findProjects(this.built.vault.files);
  }

  saveSettings(): Promise<void> {
    return this.built.settings.saveSettings();
  }

  rememberProject(path: string, name: string): Promise<void> {
    return this.built.settings.rememberProject(path, name);
  }

  forgetProject(path: string): Promise<void> {
    return this.built.settings.forgetProject(path);
  }

  clearRecentProjects(): Promise<void> {
    return this.built.settings.clearRecentProjects();
  }

  openSettings(): void {
    const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
    setting?.open();
    setting?.openTabById((this.manifest as { id: string }).id);
  }
}
