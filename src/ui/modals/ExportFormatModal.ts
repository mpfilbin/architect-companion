import { Modal, Setting, type App } from "obsidian";

export class ExportFormatModal<T extends string> extends Modal {
  private format: T;

  constructor(app: App, private readonly options: { title: string; formats: { id: T; label: string }[]; onsubmit: (format: T) => Promise<boolean> }) {
    super(app);
    this.format = options.formats[0].id;
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    new Setting(this.contentEl).setName("Format").addDropdown((dropdown) => {
      for (const format of this.options.formats) dropdown.addOption(format.id, format.label);
      dropdown.setValue(this.format).onChange((value) => (this.format = value as T));
    });
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          if (await this.options.onsubmit(this.format)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
