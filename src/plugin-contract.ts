import type { ArchitectCompanionSettings } from "./settings";

/** The parts of the plugin that the rest of the code may depend on. */
export interface ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings;
  saveSettings(): Promise<void>;
}
