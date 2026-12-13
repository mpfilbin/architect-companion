import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import { addFolderField } from "../../ui/components/folder-field";
import { fieldHelp } from "../../ui/components/help";

export class NewSketchModal extends FormModal {
  private title = "";

  private folder: string;

  constructor(
    app: App,
    private readonly onsubmit: (title: string, folder: string) => Promise<boolean>,
    private readonly options: { folders?: string[]; folder?: string } = {},
  ) {
    super(app);
    this.folder = options.folder ?? "";
  }

  onOpen(): void {
    this.titleEl.setText("New sketch");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "sketch.name").addText((text) => {
      text.setPlaceholder("Context sketch").onChange((value) => (this.title = value));
      markRequired(text.inputEl);
    });
    addFolderField(this.contentEl, { name: "Folder", help: "sketch.folder", folders: this.options.folders ?? [], value: this.folder, onchange: (value) => (this.folder = value) });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            if (await this.onsubmit(this.title, this.folder)) this.close();
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
