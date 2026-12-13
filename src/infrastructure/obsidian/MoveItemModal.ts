import type { App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { addFolderField } from "../../ui/components/folder-field";
import { Setting } from "obsidian";
import { folderOf } from "../../domain/folders";

/**
 * Asks which folder to move an item to: the way to move one without dragging it. The folders offered are the others
 * (not the one it is in), and the top level when it is inside a folder.
 */
export class MoveItemModal extends FormModal {
  private folder: string;
  private readonly choices: string[];

  constructor(
    app: App,
    private readonly options: { title: string; fileName: string; folders: string[]; onsubmit: (folder: string) => void },
  ) {
    super(app);
    const current = folderOf(options.fileName);
    this.choices = options.folders.filter((folder) => folder !== current);
    // The top level, when the item is in a folder, is a choice too: it is the dropdown's own first entry.
    this.folder = current === "" ? (this.choices[0] ?? "") : "";
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    addFolderField(this.contentEl, {
      name: "Move to",
      help: "folder.parent",
      folders: this.options.folders.filter((folder) => folder !== folderOf(this.options.fileName)),
      value: this.folder,
      onchange: (folder) => (this.folder = folder),
    });
    new Setting(this.contentEl).setName("Move").addButton((button) =>
      button
        .setButtonText("Move")
        .setCta()
        .onClick(() => {
          void this.once(async () => {
            this.options.onsubmit(this.folder);
            this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
