import { Setting, type App, type TextComponent } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { fieldHelp } from "../../ui/components/help";
import { markRequired } from "../../ui/components/required";
import { cleanName } from "../../domain/stencils";

/**
 * Asks for a group (typed, or chosen from the existing ones) and, when `askName`, a name. `onsubmit` returns
 * true to close the dialog, false to keep it open after showing why.
 */
export class StencilGroupModal extends FormModal {
  private group: string;
  private name = "";

  constructor(
    app: App,
    private readonly options: {
      title: string;
      groups: string[];
      defaultGroup: string;
      askName: boolean;
      submitText: string;
      onsubmit: (result: { group: string; name: string }) => Promise<boolean>;
    },
  ) {
    super(app);
    this.group = options.defaultGroup;
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    if (this.options.askName) {
      fieldHelp(new Setting(this.contentEl).setName("Name"), "stencil.name").addText((text) => {
        text.setPlaceholder("Order service").onChange((value) => (this.name = value));
        markRequired(text.inputEl, (value) => cleanName(value) !== null);
      });
    }
    let groupField: TextComponent | null = null;
    fieldHelp(new Setting(this.contentEl).setName("Group"), "stencil.group").addText((text) => {
      groupField = text;
      text.setValue(this.group).onChange((value) => (this.group = value));
      markRequired(text.inputEl, (value) => cleanName(value) !== null);
    });
    if (this.options.groups.length > 0) {
      fieldHelp(new Setting(this.contentEl).setName("Existing group"), "stencil.existingGroup").addDropdown((dropdown) => {
        dropdown.addOption("", "Choose…");
        for (const group of this.options.groups) dropdown.addOption(group, group);
        dropdown.setValue("").onChange((value) => {
          if (!value) return;
          this.group = value;
          groupField?.setValue(value);
          // Choosing one fills the box without typing in it; let the required marking know.
          groupField?.inputEl.dispatchEvent(new Event("input"));
        });
      });
    }
    new Setting(this.contentEl).setName(this.options.submitText).addButton((button) =>
      button
        .setButtonText(this.options.submitText)
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            if (await this.options.onsubmit({ group: this.group, name: this.name })) this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
