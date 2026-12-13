import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { fieldHelp } from "../../ui/components/help";
import { markRequired } from "../../ui/components/required";
import { cleanName } from "../../domain/stencils";

/** A dialog with one name field. `onsubmit` returns true to close it, false to keep it open (after showing why). */
export class StencilNameModal extends FormModal {
  private value: string;

  constructor(
    app: App,
    private readonly options: { title: string; label: string; value: string; submitText: string; onsubmit: (name: string) => Promise<boolean> },
  ) {
    super(app);
    this.value = options.value;
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    fieldHelp(new Setting(this.contentEl).setName(this.options.label), "stencil.name").addText((text) => {
      text.setValue(this.value).onChange((value) => (this.value = value));
      markRequired(text.inputEl, (value) => cleanName(value) !== null);
    });
    new Setting(this.contentEl).setName(this.options.submitText).addButton((button) =>
      button
        .setButtonText(this.options.submitText)
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            if (await this.options.onsubmit(this.value)) this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
