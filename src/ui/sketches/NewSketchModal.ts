import { Modal, Setting, type App } from "obsidian";
import { fieldHelp } from "../components/help";

export class NewSketchModal extends Modal {
  private title = "";

  constructor(app: App, private readonly onsubmit: (title: string) => Promise<boolean>) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New sketch");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "sketch.name").addText((text) => text.setPlaceholder("Context sketch").onChange((value) => (this.title = value)));
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (await this.onsubmit(this.title)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
