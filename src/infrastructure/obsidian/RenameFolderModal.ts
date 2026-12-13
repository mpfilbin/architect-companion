import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { accepts, markRequired } from "../../ui/components/required";
import { fieldHelp } from "../../ui/components/help";
import { baseName, folderLabel, folderOf, newFolderName } from "../../domain/folders";

/** Asks for a folder's new name. `onsubmit` returns true to close the dialog, false to keep it open after showing why. */
export class RenameFolderModal extends FormModal {
  private name: string;
  private submitting = false;

  constructor(
    app: App,
    private readonly folder: string,
    private readonly onsubmit: (name: string) => Promise<boolean>,
    private readonly exportsReserved = true,
  ) {
    super(app);
    this.name = baseName(folder);
  }

  onOpen(): void {
    this.titleEl.setText(`Rename ${folderLabel(this.folder)}`);
    const parent = folderOf(this.folder);
    fieldHelp(new Setting(this.contentEl).setName("Name"), "folder.name").addText((text) => {
      text.setValue(this.name).onChange((value) => (this.name = value));
      markRequired(text.inputEl, (value) => accepts(() => newFolderName(parent, value, this.exportsReserved)));
      // Starts on the current name, selected, so typing replaces it.
      window.setTimeout(() => {
        text.inputEl.focus();
        text.inputEl.select();
      }, 0);
    });
    new Setting(this.contentEl).setName("Rename").addButton((button) =>
      button
        .setButtonText("Rename")
        .setCta()
        .onClick(async () => {
          if (this.submitting) return;
          this.submitting = true;
          try {
            if (await this.onsubmit(this.name)) this.close();
          } finally {
            this.submitting = false;
          }
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
