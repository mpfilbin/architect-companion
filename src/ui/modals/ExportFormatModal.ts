import { Modal, Setting, type App } from "obsidian";
import { fieldHelp } from "../components/help";
import type { FieldHelpKey } from "../field-help";

export class ExportFormatModal<T extends string> extends Modal {
  private format: T;

  constructor(app: App, private readonly options: { title: string; formats: { id: T; label: string }[]; help: FieldHelpKey; onsubmit: (format: T) => Promise<boolean> }) {
    super(app);
    this.format = options.formats[0].id;
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    fieldHelp(new Setting(this.contentEl).setName("Format"), this.options.help).addDropdown((dropdown) => {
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
