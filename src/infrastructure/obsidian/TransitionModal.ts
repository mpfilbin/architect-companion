import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import type { Transition } from "../../domain/types";
import type { TransitionDialogOptions } from "../../kernel/ports/Dialogs";
import { fieldHelp } from "../../ui/components/help";

export type TransitionModalOptions = TransitionDialogOptions;

/** The dialog for a transition architecture: a stage on the way to the target. */
export class TransitionModal extends FormModal {
  private draft: Transition;

  constructor(app: App, private readonly options: TransitionModalOptions) {
    super(app);
    this.draft = { ...options.transition };
  }

  onOpen(): void {
    const { mode } = this.options;
    const { contentEl } = this;
    this.titleEl.setText(mode === "add" ? "Add transition" : "Edit transition");
    fieldHelp(new Setting(contentEl).setName("Name"), "transition.name").addText((text) => {
      text.setPlaceholder("Orders split out").setValue(this.draft.name).onChange((value) => (this.draft.name = value));
      markRequired(text.inputEl);
    });
    fieldHelp(new Setting(contentEl).setName("Timing"), "transition.timing").addText((text) =>
      text.setPlaceholder("Q2 2027").setValue(this.draft.timing).onChange((value) => (this.draft.timing = value)),
    );
    const description = fieldHelp(new Setting(contentEl).setName("Description"), "transition.description").addTextArea((text) => {
      text.inputEl.rows = 4;
      text.setValue(this.draft.description).onChange((value) => (this.draft.description = value));
    });
    description.settingEl.classList.add("ac-setting-stacked");
    const confirm = mode === "add" ? "Add" : "Save";
    new Setting(contentEl).setName(confirm).addButton((button) => button.setButtonText(confirm).setCta().onClick(() => this.submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(): Promise<void> {
    await this.once(async () => {
      if (await this.options.onsubmit({ ...this.draft })) this.close();
    });
  }
}
