import { Modal, Setting, type App } from "obsidian";
import { DIAGRAM_STARTERS } from "../../domain/catalog";

export class NewDiagramModal extends Modal {
  private title = "";
  private starterId = DIAGRAM_STARTERS[0]?.id ?? "";

  constructor(app: App, private readonly onsubmit: (title: string, starterId: string) => Promise<boolean>) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New diagram");
    new Setting(this.contentEl).setName("Name").addText((text) => text.setPlaceholder("Checkout flow").onChange((value) => (this.title = value)));
    new Setting(this.contentEl).setName("Starter").addDropdown((dropdown) => {
      for (const starter of DIAGRAM_STARTERS) dropdown.addOption(starter.id, starter.label);
      dropdown.setValue(this.starterId).onChange((value) => (this.starterId = value));
    });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (await this.onsubmit(this.title, this.starterId)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
