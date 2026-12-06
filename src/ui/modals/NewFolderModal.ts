import { Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { markRequired } from "../components/required";
import { addFolderField } from "../components/folder-field";
import { fieldHelp } from "../components/help";

export class NewFolderModal extends FormModal {
  private name = "";
  private parent = "";
  private submitting = false;

  constructor(
    app: App,
    private readonly folders: string[],
    private readonly onsubmit: (parent: string, name: string) => Promise<boolean>,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New folder");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "folder.name").addText((text) => {
      text.setPlaceholder("Payments").onChange((value) => (this.name = value));
      markRequired(text.inputEl);
    });
    addFolderField(this.contentEl, { name: "Inside", help: "folder.parent", folders: this.folders, value: this.parent, onchange: (value) => (this.parent = value) });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          // A second click while the folder is being made would report that it already exists.
          if (this.submitting) return;
          this.submitting = true;
          try {
            if (await this.onsubmit(this.parent, this.name)) this.close();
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
