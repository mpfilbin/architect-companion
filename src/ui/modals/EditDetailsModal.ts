import { Modal, Setting, type App } from "obsidian";

export class EditDetailsModal extends Modal {
  private name: string;
  private description: string;

  constructor(
    app: App,
    current: { name: string; description: string },
    private readonly onSubmit: (name: string, description: string) => Promise<boolean>,
  ) {
    super(app);
    this.name = current.name;
    this.description = current.description;
  }

  onOpen(): void {
    this.titleEl.setText("Project details");
    const { contentEl } = this;
    new Setting(contentEl).setName("Name").addText((text) => text.setValue(this.name).onChange((value) => (this.name = value)));
    new Setting(contentEl)
      .setName("Description")
      .addTextArea((text) => text.setValue(this.description).onChange((value) => (this.description = value)));
    new Setting(contentEl).setName("Save").addButton((button) =>
      button
        .setButtonText("Save")
        .setCta()
        .onClick(async () => {
          if (await this.onSubmit(this.name, this.description)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
