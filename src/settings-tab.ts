import { App, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";

type ArchitectCompanionPluginInstance = Plugin & ArchitectCompanionPluginLike;

export class ArchitectCompanionSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ArchitectCompanionPluginInstance) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const count = this.plugin.settings.recentProjects.length;
    new Setting(containerEl)
      .setName("Recent projects")
      .setDesc(`${count} ${count === 1 ? "project" : "projects"} remembered.`)
      .addButton((button) =>
        button.setButtonText("Clear").onClick(async () => {
          await this.plugin.clearRecentProjects();
          this.display();
        }),
      );
  }
}
