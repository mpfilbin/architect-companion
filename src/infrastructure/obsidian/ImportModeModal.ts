import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { fieldHelp } from "../../ui/components/help";

import type { StencilImportMode as ImportMode, StencilImportOptions, SuggestedStencilMode as SuggestedMode } from "../../kernel/ports/Dialogs";

class ImportModeModal extends FormModal {
  private mode: ImportMode;
  private chosen = false;

  constructor(
    app: App,
    private readonly options: StencilImportOptions,
    private readonly done: (mode: ImportMode | null) => void,
  ) {
    super(app);
    this.mode = options.shapesAvailable ? options.suggestion.mode : "pictures";
  }

  onOpen(): void {
    this.titleEl.setText("Import library");
    fieldHelp(new Setting(this.contentEl).setName("Import as"), "stencil.importMode").addDropdown((dropdown) => {
      dropdown.addOption("pictures", "Pictures (exact look)");
      if (this.options.shapesAvailable) {
        dropdown.addOption("shapes", "Editable shapes");
        dropdown.addOption("both", "Both (switch between them)");
      }
      dropdown.setValue(this.mode).onChange((value) => (this.mode = value as ImportMode));
    });
    this.contentEl.createEl("p", { text: this.options.suggestion.reason, cls: "ac-muted" });
    if (!this.options.shapesAvailable) this.contentEl.createEl("p", { text: "Editable shapes need the sketch editor to be ready.", cls: "ac-muted" });
    new Setting(this.contentEl).setName("Import").addButton((button) =>
      button
        .setButtonText("Import")
        .setCta()
        .onClick(() => {
          this.chosen = true;
          this.close();
          this.done(this.mode);
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.chosen) this.done(null);
  }
}

/** Asks how to import a library. Resolves null when the dialog is closed without importing. */
export function chooseImportMode(app: App, options: StencilImportOptions): Promise<ImportMode | null> {
  return new Promise((resolve) => new ImportModeModal(app, options, resolve).open());
}
