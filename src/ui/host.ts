import type { App } from "obsidian";
import type { ArchitectCompanionPluginLike } from "../plugin-contract";

export type ModuleId = "overview" | "decisions";

/** What Svelte components may ask of the view that hosts them. */
export interface WorkspaceHost {
  app: App;
  plugin: ArchitectCompanionPluginLike;
  /** Switches this workspace to a project, or to the welcome screen with null. */
  setProject(path: string | null): void;
  /** Records the module and open ADR so the tab reopens where it was. */
  persist(module: ModuleId, adr: string | null): void;
}
