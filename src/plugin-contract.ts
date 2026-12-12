import type { ArchitectCompanionSettings } from "./settings";
import type { KrokiClient } from "./services/kroki";
import type { ProjectRef } from "./domain/project-ref";
import type { Notifier } from "./kernel/ports/Notifier";
import type { ProjectStore } from "./storage/ProjectStore";
import type { StencilStore } from "./storage/StencilStore";

/** The parts of the plugin that the rest of the code may depend on. */
export interface ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings;
  saveSettings(): Promise<void>;
  rememberProject(path: string, name: string): Promise<void>;
  forgetProject(path: string): Promise<void>;
  clearRecentProjects(): Promise<void>;
  /** Creates a project folder in `parent` and resolves to its path. */
  createProject(parent: string, name: string, description: string): Promise<string>;
  /** Makes an existing folder a project and resolves to its path. */
  initializeProject(folder: string, name: string, description: string): Promise<string>;
  /** Every project in the vault, sorted by path. */
  findProjects(): Promise<ProjectRef[]>;
  /** Shows the project in the active workspace tab, or a new one. */
  openProject(path: string): Promise<void>;
  /** A shared store for the project at `path` (one per root). Pair every acquire with a release. */
  acquireStore(path: string): Promise<ProjectStore>;
  releaseStore(store: ProjectStore): void;
  kroki: KrokiClient;
  /** The vault-wide stencil library. */
  stencils: StencilStore;
  /** Tells the user something briefly. */
  notifier: Notifier;
  /** Opens Obsidian's settings on this plugin's tab. */
  openSettings(): void;
}
