import type { ArchitectCompanionSettings } from "./settings";
import type { Kroki } from "./kernel/ports/Kroki";
import type { ProjectRef } from "./domain/project-ref";
import type { Dialogs } from "./kernel/ports/Dialogs";
import type { ContextMenus } from "./kernel/ports/ContextMenus";
import type { MarkdownPreview } from "./kernel/ports/MarkdownPreview";
import type { Icons } from "./kernel/ports/Icons";
import type { SketchCanvases } from "./kernel/ports/SketchCanvas";
import type { StencilFiles } from "./sketches/ports/StencilFiles";
import type { SourceEditors } from "./kernel/ports/SourceEditors";
import type { FileOpener } from "./kernel/ports/FileOpener";
import type { ReportExporter } from "./kernel/ports/ReportExporter";
import type { Notifier } from "./kernel/ports/Notifier";
import type { ProjectData } from "./project/ports/ProjectData";
import type { Stencils } from "./kernel/ports/Stencils";

/** The plugin's settings and the recent-projects list kept in them. */
export interface SettingsStore {
  settings: ArchitectCompanionSettings;
  saveSettings(): Promise<void>;
  rememberProject(path: string, name: string): Promise<void>;
  forgetProject(path: string): Promise<void>;
  clearRecentProjects(): Promise<void>;
}

/** The projects in the vault: finding, creating and opening them, and the shared stores that read them. */
export interface ProjectRegistry {
  /** Creates a project folder in `parent` and resolves to its path. */
  createProject(parent: string, name: string, description: string): Promise<string>;
  /** Makes an existing folder a project and resolves to its path. */
  initializeProject(folder: string, name: string, description: string): Promise<string>;
  /** Whether the folder at `path` is a project (it holds the project file). */
  projectExists(path: string): boolean;
  /** Every project in the vault, sorted by path. */
  findProjects(): Promise<ProjectRef[]>;
  /** Shows the project in the active workspace tab, or a new one. */
  openProject(path: string): Promise<void>;
  /** A shared store for the project at `path` (one per root). Pair every acquire with a release. */
  acquireStore(path: string): Promise<ProjectData>;
  releaseStore(store: ProjectData): void;
}

/** The vault-wide stencil library. */
export interface StencilLibrary {
  stencils: Stencils;
}

/** Turns diagram source into pictures. */
export interface DiagramRenderer {
  kroki: Kroki;
}

/**
 * Everything the workspace view and its screens may ask of the plugin.
 * @deprecated Depend on the narrow interfaces above; this goes when the last screen does (Phase 4).
 */
export interface ArchitectCompanionPluginLike extends SettingsStore, ProjectRegistry, StencilLibrary, DiagramRenderer {
  /** Tells the user something briefly. */
  notifier: Notifier;
  /** Asks the user to confirm. */
  dialogs: Dialogs;
  /** Shows a vault file in a tab or the file explorer. */
  files: FileOpener;
  /** Shows right-click menus. */
  menus: ContextMenus;
  /** Renders Markdown and follows its links. */
  markdown: MarkdownPreview;
  /** Makes diagram source editors. */
  sourceEditors: SourceEditors;
  /** Makes sketch canvases. */
  sketchCanvases: SketchCanvases;
  stencilFiles: StencilFiles;
  /** Draws icons and tooltips. */
  icons: Icons;
  /** Starts the report export. */
  reports: ReportExporter;
  /** Opens Obsidian's settings on this plugin's tab. */
  openSettings(): void;
}
