import { Plugin, type WorkspaceLeaf } from "obsidian";
import { mergeSettings, type ArchitectCompanionSettings } from "./settings";
import { ArchitectCompanionSettingTab } from "./settings-tab";
import type { ArchitectCompanionPluginLike } from "./plugin-contract";
import { CompanionView, VIEW_TYPE_COMPANION } from "./view/CompanionView";

export default class ArchitectCompanionPlugin extends Plugin implements ArchitectCompanionPluginLike {
  settings: ArchitectCompanionSettings = mergeSettings(null);

  async onload(): Promise<void> {
    await this.loadSettings();

    this.registerView(VIEW_TYPE_COMPANION, (leaf) => new CompanionView(leaf));
    this.addRibbonIcon("drafting-compass", "Open Architect Companion", () => void this.activateView());
    this.addCommand({
      id: "open-view",
      name: "Open view",
      callback: () => void this.activateView(),
    });

    this.addSettingTab(new ArchitectCompanionSettingTab(this.app, this));
  }

  /** Reveals the existing view, or opens one in the right sidebar. */
  async activateView(): Promise<void> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(VIEW_TYPE_COMPANION)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      if (!leaf) return;
      await leaf.setViewState({ type: VIEW_TYPE_COMPANION, active: true });
    }
    await workspace.revealLeaf(leaf);
  }

  async loadSettings(): Promise<void> {
    this.settings = mergeSettings(await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
