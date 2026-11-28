import { App, Plugin, PluginSettingTab } from "obsidian";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";

type ArchitectCompanionPluginInstance = Plugin & ArchitectCompanionPluginLike;

export class ArchitectCompanionSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ArchitectCompanionPluginInstance) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("p", {
      text: "Architect Companion has no settings yet.",
      cls: "setting-item-description",
    });
  }
}
