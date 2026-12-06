import type { App } from "obsidian";
import type { ArchitectCompanionPluginLike } from "../plugin-contract";
import type { NavigationGuard } from "./navigation-guard";

export type ModuleId = "overview" | "adm" | "vision" | "principles" | "architecture" | "roadmap" | "governance" | "requirements" | "quality" | "risks" | "decisions" | "diagrams" | "sketches" | "notes";

export const MODULE_IDS: readonly ModuleId[] = ["overview", "adm", "vision", "principles", "architecture", "roadmap", "governance", "requirements", "quality", "risks", "decisions", "diagrams", "sketches", "notes"];

/** Where a workspace tab is: module, open item ("" = new, null = list), and active tab within the module. */
export interface Route {
  module: ModuleId;
  item: string | null;
  tab: string | null;
}

/** What Svelte components may ask of the view that hosts them. */
export interface WorkspaceHost {
  app: App;
  plugin: ArchitectCompanionPluginLike;
  /** Open editors register here; navigation asks it before discarding unsaved edits. */
  guard: NavigationGuard;
  /** Resolves true when navigation may proceed (asks the user only if an editor has unsaved changes). */
  confirmLeave(): Promise<boolean>;
  /** Switches this workspace to a project, or to the welcome screen with null. */
  setProject(path: string | null): void;
  /** Records the route so the tab reopens where it was. */
  persist(route: Route): void;
}
