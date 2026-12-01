import { Modal, Setting, type App } from "obsidian";
import { fieldHelp } from "../components/help";
import type { CharacteristicDef } from "../../domain/catalog";

export class AddCharacteristicModal extends Modal {
  private catalogId: string;

  private readonly available: CharacteristicDef[];

  /** `available` is shown alphabetically so a long catalog is easy to scan. */
  constructor(app: App, available: CharacteristicDef[], private readonly onadd: (catalogId: string) => void) {
    super(app);
    this.available = [...available].sort((a, b) => a.name.localeCompare(b.name));
    this.catalogId = this.available[0]?.id ?? "";
  }

  onOpen(): void {
    this.titleEl.setText("Add characteristic");
    fieldHelp(new Setting(this.contentEl).setName("Characteristic"), "quality.characteristic").addDropdown((dropdown) => {
      for (const def of this.available) dropdown.addOption(def.id, `${def.name} (${def.category})`);
      dropdown.setValue(this.catalogId).onChange((value) => (this.catalogId = value));
    });
    new Setting(this.contentEl).setName("Add").addButton((button) =>
      button
        .setButtonText("Add")
        .setCta()
        .onClick(() => {
          if (!this.catalogId) return;
          this.close();
          this.onadd(this.catalogId);
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
