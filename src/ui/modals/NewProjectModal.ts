import { Notice, Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { markRequired } from "../components/required";
import { fieldHelp } from "../components/help";
import { errorText } from "../../domain/errors";
import { ProjectStore } from "../../storage/ProjectStore";
import { FolderSuggestModal } from "./FolderSuggestModal";

export class NewProjectModal extends FormModal {
  private name = "";
  private description = "";
  private parent = "/";

  constructor(app: App, private readonly onCreated: (store: ProjectStore) => void) {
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
        const store = await ProjectStore.create(this.app, this.parent, this.name, this.description);
        this.close();
        this.onCreated(store);
      } catch (error) {
        new Notice(errorText(error));
      }
    });
  }
}
