import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import { fieldHelp } from "../../ui/components/help";

export class EditDetailsModal extends FormModal {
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
    fieldHelp(new Setting(contentEl).setName("Name"), "project.name").addText((text) => {
      text.setValue(this.name).onChange((value) => (this.name = value));
      markRequired(text.inputEl);
    });
    fieldHelp(new Setting(contentEl).setName("Description"), "project.description")
      .addTextArea((text) => text.setValue(this.description).onChange((value) => (this.description = value)));
    new Setting(contentEl).setName("Save").addButton((button) =>
      button
        .setButtonText("Save")
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            if (await this.onSubmit(this.name, this.description)) this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
