import { Notice, Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { markRequired } from "../components/required";
import { fieldHelp } from "../components/help";
import { errorText } from "../../domain/errors";

export class InitProjectModal extends FormModal {
  private name: string;
  private description = "";

  /** `initialize` makes `folderPath` a project and resolves to it; `onCreated` gets it. */
  constructor(
    app: App,
    private readonly folderPath: string,
    private readonly initialize: (folder: string, name: string, description: string) => Promise<string>,
    private readonly onCreated: (root: string) => void,
  ) {
    super(app);
    this.name = folderPath.split("/").pop() ?? folderPath;
  }

  onOpen(): void {
    this.titleEl.setText("Make Architect project");
    const { contentEl } = this;
    contentEl.createEl("p", { text: `Adds the Architect Companion files to ${this.folderPath}. Existing notes are left alone.` });
    fieldHelp(new Setting(contentEl).setName("Name"), "project.name").addText((text) => {
      text.setValue(this.name).onChange((value) => (this.name = value));
      markRequired(text.inputEl);
    });
    fieldHelp(new Setting(contentEl).setName("Description"), "project.description")
      .addTextArea((text) => text.setPlaceholder("What this system is for").onChange((value) => (this.description = value)));
    new Setting(contentEl)
      .setName("Initialize")
      .addButton((button) => button.setButtonText("Initialize").setCta().onClick(() => this.submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(): Promise<void> {
    await this.once(async () => {
      try {
        const root = await this.initialize(this.folderPath, this.name, this.description);
        this.close();
        this.onCreated(root);
      } catch (error) {
        new Notice(errorText(error));
      }
    });
  }
}
