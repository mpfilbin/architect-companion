import { App, Notice, Plugin, PluginSettingTab, Setting, type TextComponent } from "obsidian";
import { DEFAULT_KROKI_URL, normalizeKrokiUrl } from "./domain/kroki-url";
import { confirmAction } from "./ui/modals/ConfirmModal";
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
    this.displayDiagrams(containerEl);
  }

  private displayDiagrams(containerEl: HTMLElement): void {
    const kroki = this.plugin.settings.kroki;
    new Setting(containerEl).setName("Diagrams").setHeading();
    new Setting(containerEl)
      .setName("Render non-Mermaid diagrams with Kroki")
      .setDesc("Diagram source is sent to this server when you render or export. Mermaid always renders locally.")
      .addToggle((toggle) =>
        toggle.setValue(kroki.enabled).onChange(async (on) => {
          if (on && !(await this.confirmHost(kroki.url))) {
            toggle.setValue(false);
            return;
          }
          kroki.enabled = on;
          await this.plugin.saveSettings();
        }),
      );
    let draft = kroki.url;
    let field: TextComponent | null = null;
    new Setting(containerEl)
      .setName("Kroki server")
      .setDesc("Use https://kroki.io or your own Kroki server.")
      .addText((text) => {
        field = text;
        text.setPlaceholder(DEFAULT_KROKI_URL).setValue(kroki.url).onChange((value) => (draft = value));
      })
      .addButton((button) =>
        button.setButtonText("Save").onClick(() =>
          this.saveUrl(draft, () => {
            // Declined: show the stored URL again so the field doesn't look saved.
            draft = this.plugin.settings.kroki.url;
            field?.setValue(draft);
          }),
        ),
      );
    new Setting(containerEl).setName("Reset to kroki.io").addButton((button) =>
      button.setButtonText("Reset").onClick(async () => {
        if (await this.saveUrl(DEFAULT_KROKI_URL)) this.display();
      }),
    );
    new Setting(containerEl).setName("Test connection").addButton((button) =>
      button.setButtonText("Test").onClick(async () => {
        if (!this.plugin.settings.kroki.enabled) {
          new Notice("Turn on Kroki rendering first.");
          return;
        }
        const result = await this.plugin.kroki.test();
        new Notice(result.ok ? "Kroki responded" : result.message);
      }),
    );
  }

  /** C-12: diagram source never goes to a host the user has not confirmed. */
  private confirmHost(url: string): Promise<boolean> {
    return confirmAction(this.app, {
      title: "Send diagrams to Kroki?",
      message: `Diagram source will be sent to ${url} when you render or export a diagram. Mermaid always renders locally.`,
      confirmText: "Enable",
    });
  }

  /** Only a URL that came out of normalizeKrokiUrl is ever stored. */
  private async saveUrl(input: string, onDecline?: () => void): Promise<boolean> {
    let url: string;
    try {
      url = normalizeKrokiUrl(input);
    } catch (error) {
      new Notice(error instanceof Error ? error.message : String(error));
      return false;
    }
    const kroki = this.plugin.settings.kroki;
    if (kroki.enabled && url !== kroki.url && !(await this.confirmHost(url))) {
      onDecline?.();
      return false;
    }
    kroki.url = url;
    await this.plugin.saveSettings();
    new Notice("Kroki server saved");
    return true;
  }
}
