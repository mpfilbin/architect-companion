import { App, Notice, Plugin, PluginSettingTab, Setting, type TextComponent } from "obsidian";
import { DEFAULT_KROKI_URL, normalizeKrokiUrl } from "../../domain/kroki-url";
import { normalizeStencilFolder } from "../../domain/stencils";
import { isKrokiHostTrusted, trustKrokiHost } from "../../services/kroki-trust";
import { MAX_LICENSE_KEY_LENGTH } from "../../settings";
import { accepts, markRequired } from "../../ui/components/required";
import type { Dialogs } from "../../kernel/ports/Dialogs";
import type { DiagramRenderer, SettingsStore } from "../../plugin-contract";

type ArchitectCompanionPluginInstance = Plugin & SettingsStore & DiagramRenderer & { dialogs: Dialogs };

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
    this.displaySketches(containerEl);
  }

  private displaySketches(containerEl: HTMLElement): void {
    new Setting(containerEl).setName("Sketches").setHeading();
    let draft = this.plugin.settings.tldrawLicenseKey;
    let field: TextComponent | null = null;
    new Setting(containerEl)
      .setName("tldraw license key")
      .setDesc(
        "Sketches are drawn with tldraw, which needs your own license key: without a valid one the canvas is hidden after a few seconds. It is used for sketches and the PDF report, and applies the next time a sketch opens. Stored in this plugin's data.json in your vault.",
      )
      .addText((text) => {
        field = text;
        text.inputEl.type = "password";
        text.setPlaceholder("Paste your license key").setValue(draft).onChange((value) => (draft = value));
      })
      .addButton((button) => button.setButtonText("Save").onClick(() => this.saveLicenseKey(draft)))
      .addButton((button) =>
        button.setButtonText("Clear").onClick(async () => {
          if (await this.saveLicenseKey("")) {
            draft = "";
            field?.setValue("");
          }
        }),
      );
    this.displayStencils(containerEl);
  }

  private displayStencils(containerEl: HTMLElement): void {
    let draft = this.plugin.settings.stencilFolder;
    new Setting(containerEl)
      .setName("Stencil folder")
      .setDesc(
        "Where the stencil library lives, relative to your vault root. Changing it moves nothing: stencils in the previous folder stay there and stop appearing in the panel.",
      )
      .addText((text) => {
        text.setPlaceholder("Stencils").setValue(draft).onChange((value) => (draft = value));
        markRequired(text.inputEl, (value) => normalizeStencilFolder(value) !== null);
      })
      .addButton((button) => button.setButtonText("Save").onClick(() => this.saveStencilFolder(draft)));
  }

  private async saveStencilFolder(input: string): Promise<boolean> {
    const folder = normalizeStencilFolder(input);
    if (folder === null) {
      new Notice("That is not a valid folder. Use a path inside the vault, such as Stencils.");
      return false;
    }
    this.plugin.settings.stencilFolder = folder;
    await this.plugin.saveSettings();
    new Notice("Stencil folder saved.");
    return true;
  }

  /** Stores the key trimmed; a blank key clears it. Returns whether it was stored. */
  private async saveLicenseKey(input: string): Promise<boolean> {
    const key = input.trim();
    if (key.length > MAX_LICENSE_KEY_LENGTH) {
      new Notice("That license key is too long.");
      return false;
    }
    this.plugin.settings.tldrawLicenseKey = key;
    await this.plugin.saveSettings();
    new Notice(key ? "tldraw license key saved. Reopen a sketch to apply it." : "tldraw license key cleared.");
    return true;
  }

  private displayDiagrams(containerEl: HTMLElement): void {
    const kroki = this.plugin.settings.kroki;
    // data.json can say on while this device has not confirmed the server: that is off, and turning it on asks.
    const trusted = isKrokiHostTrusted(this.app, kroki.url);
    new Setting(containerEl).setName("Diagrams").setHeading();
    new Setting(containerEl)
      .setName("Render non-Mermaid diagrams with Kroki")
      .setDesc("Diagram source is sent to this server when you render or export. Mermaid always renders locally.")
      .addToggle((toggle) =>
        toggle.setValue(kroki.enabled && trusted).onChange(async (on) => {
          if (on && !(await this.confirmHost(kroki.url))) {
            toggle.setValue(false);
            return;
          }
          if (on) trustKrokiHost(this.app, kroki.url);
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
        // Empty is allowed (it means the default); anything else has to be an http(s) address.
        markRequired(text.inputEl, (value) => accepts(() => normalizeKrokiUrl(value)));
      })
      .addButton((button) =>
        button.setButtonText("Save").onClick(() =>
          this.saveUrl(draft, () => {
            // Declined: show the stored URL again so the field doesn't look saved.
            draft = this.plugin.settings.kroki.url;
            field?.setValue(draft);
            field?.inputEl.dispatchEvent(new Event("input"));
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
        if (!this.plugin.kroki.enabled) {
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
    return this.plugin.dialogs.confirm({
      title: "Send diagrams to Kroki?",
      message: `Diagram source will be sent to ${url} when you render or export a diagram, and the preview refreshes as you type, so source you are still writing is sent too. Exporting the report sends every diagram that is not Mermaid. Mermaid always renders locally.`,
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
    if (kroki.enabled && url !== kroki.url) {
      if (!(await this.confirmHost(url))) {
        onDecline?.();
        return false;
      }
      trustKrokiHost(this.app, url);
    }
    kroki.url = url;
    await this.plugin.saveSettings();
    new Notice("Kroki server saved");
    return true;
  }
}
