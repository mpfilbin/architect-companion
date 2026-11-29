import { Modal, Setting, type App } from "obsidian";
import { fieldHelp } from "../components/help";
import type { CharacteristicDef } from "../../domain/catalog";

export class AddCharacteristicModal extends Modal {
  private catalogId: string;

  constructor(app: App, private readonly available: CharacteristicDef[], private readonly onadd: (catalogId: string) => void) {
    super(app);
    this.catalogId = available[0]?.id ?? "";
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
