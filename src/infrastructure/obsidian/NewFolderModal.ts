import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { accepts, markRequired } from "../../ui/components/required";
import { newFolderName } from "../../domain/folders";
import { addFolderField } from "../../ui/components/folder-field";
import { fieldHelp } from "../../ui/components/help";

export class NewFolderModal extends FormModal {
  private name = "";
  private parent: string;
  private submitting = false;

  /** `parent` is the folder chosen for Inside to begin with ("" for the top level), such as a folder right-clicked. */
  constructor(
    app: App,
    private readonly folders: string[],
    private readonly onsubmit: (parent: string, name: string) => Promise<boolean>,
    private readonly exportsReserved = true,
    parent = "",
  ) {
    super(app);
    // A folder that is not in the list (gone meanwhile) starts at the top level, as the list would show it.
    this.parent = folders.includes(parent) ? parent : "";
  }

  onOpen(): void {
    this.titleEl.setText("New folder");
    // What a folder may be called depends on where it goes: "exports" is only reserved at the top level.
    let recheck = (): void => {};
    fieldHelp(new Setting(this.contentEl).setName("Name"), "folder.name").addText((text) => {
      text.setPlaceholder("Payments").onChange((value) => (this.name = value));
      recheck = markRequired(text.inputEl, (value) => accepts(() => newFolderName(this.parent, value, this.exportsReserved)));
    });
    addFolderField(this.contentEl, {
      name: "Inside",
      help: "folder.parent",
      folders: this.folders,
      value: this.parent,
      onchange: (value) => {
        this.parent = value;
        recheck();
      },
    });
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
