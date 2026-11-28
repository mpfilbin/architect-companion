import { Modal, Notice, Setting, type App } from "obsidian";
import { errorText } from "../../domain/errors";
import { ProjectStore } from "../../storage/ProjectStore";
import { FolderSuggestModal } from "./FolderSuggestModal";

export class NewProjectModal extends Modal {
  private name = "";
  private description = "";
  private parent = "/";

  constructor(app: App, private readonly onCreated: (store: ProjectStore) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New project");
    const { contentEl } = this;
    new Setting(contentEl)
      .setName("Name")
      .addText((text) => text.setPlaceholder("Payments platform").onChange((value) => (this.name = value)));
    new Setting(contentEl)
      .setName("Description")
      .addTextArea((text) => text.setPlaceholder("What this system is for").onChange((value) => (this.description = value)));
    const location = new Setting(contentEl).setName("Location").setDesc(this.locationText());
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
    try {
      const store = await ProjectStore.create(this.app, this.parent, this.name, this.description);
      this.close();
      this.onCreated(store);
    } catch (error) {
      new Notice(errorText(error));
    }
  }
}
