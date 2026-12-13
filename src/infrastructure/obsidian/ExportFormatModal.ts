import { Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { fieldHelp } from "./field-help";
import type { ExportDestination } from "../../kernel/ports/Dialogs";
import { addDestinationSetting } from "./destination-setting";
import type { FieldHelpKey } from "../../ui/field-help";

export class ExportFormatModal<T extends string> extends FormModal {
  private format: T;
  private destination: ExportDestination = "project";

  constructor(
    app: App,
    private readonly options: {
      title: string;
      formats: { id: T; label: string }[];
      help: FieldHelpKey;
      /** Whether the dialog offers saving outside the vault. */
      saveOutside?: boolean;
      onsubmit: (format: T, destination: ExportDestination) => Promise<boolean>;
    },
  ) {
    super(app);
    this.format = options.formats[0].id;
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    fieldHelp(new Setting(this.contentEl).setName("Format"), this.options.help).addDropdown((dropdown) => {
      for (const format of this.options.formats) dropdown.addOption(format.id, format.label);
      dropdown.setValue(this.format).onChange((value) => (this.format = value as T));
    });
    if (this.options.saveOutside) addDestinationSetting(this.contentEl, (destination) => (this.destination = destination));
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            if (await this.options.onsubmit(this.format, this.destination)) this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
