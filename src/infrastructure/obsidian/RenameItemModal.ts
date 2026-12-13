import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import { fieldHelp } from "../../ui/components/help";

/** Asks for a diagram's or sketch's new name. `onsubmit` returns true to close the dialog, false to keep it open after showing why. */
export class RenameItemModal extends FormModal {
  private name: string;
  private submitting = false;

  constructor(
    app: App,
    private readonly noun: "diagram" | "sketch" | "note",
    title: string,
    private readonly onsubmit: (name: string) => Promise<boolean>,
    private readonly isValid: (value: string) => boolean = (value) => value.trim() !== "",
  ) {
    super(app);
    this.name = title;
  }

  onOpen(): void {
    this.titleEl.setText(`Rename ${this.noun}`);
    fieldHelp(new Setting(this.contentEl).setName("Name"), `${this.noun}.name`).addText((text) => {
      text.setValue(this.name).onChange((value) => (this.name = value));
      markRequired(text.inputEl, this.isValid);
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
