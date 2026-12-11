import { Notice, Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { markRequired } from "../components/required";
import { fieldHelp } from "../components/help";
import { errorText } from "../../domain/errors";
import { FolderSuggestModal } from "./FolderSuggestModal";

export class NewProjectModal extends FormModal {
  private name = "";
  private description = "";
  private parent = "/";

  /** `create` makes the project and resolves to its folder; `onCreated` gets that folder. */
  constructor(
    app: App,
    private readonly create: (parent: string, name: string, description: string) => Promise<string>,
    private readonly onCreated: (root: string) => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New project");
    const { contentEl } = this;
    fieldHelp(new Setting(contentEl).setName("Name"), "project.name")
      .addText((text) => {
        text.setPlaceholder("Payments platform").onChange((value) => (this.name = value));
        markRequired(text.inputEl);
      });
    fieldHelp(new Setting(contentEl).setName("Description"), "project.description")
      .addTextArea((text) => text.setPlaceholder("What this system is for").onChange((value) => (this.description = value)));
    const location = fieldHelp(new Setting(contentEl).setName("Location"), "project.location").setDesc(this.locationText());
    location.addButton((button) =>
      button.setButtonText("Choose folder…").onClick(() => {
        new FolderSuggestModal(this.app, (folder) => {
          this.parent = folder.path;
          location.setDesc(this.locationText());
        }).open();
      }),
    );
    new Setting(contentEl)
      .setName("Create")
      .addButton((button) => button.setButtonText("Create").setCta().onClick(() => this.submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private locationText(): string {
    return this.parent === "/" ? "Vault root" : this.parent;
  }

  private async submit(): Promise<void> {
    await this.once(async () => {
      try {
        const root = await this.create(this.parent, this.name, this.description);
        this.close();
        this.onCreated(root);
      } catch (error) {
        new Notice(errorText(error));
      }
    });
  }
}
