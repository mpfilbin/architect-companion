import type { ArchitectCompanionSettings } from "./settings";

/** The parts of the plugin that the rest of the code may depend on. */
export interface ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings;
  saveSettings(): Promise<void>;
  rememberProject(path: string, name: string): Promise<void>;
  forgetProject(path: string): Promise<void>;
  clearRecentProjects(): Promise<void>;
  /** Shows the project in the active workspace tab, or a new one. */
  openProject(path: string): Promise<void>;
}
