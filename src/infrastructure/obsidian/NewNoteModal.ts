// src/ui/notes/NewNoteModal.ts
import { Setting, type App } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { accepts, markRequired } from "../../ui/components/required";
import { addFolderField } from "../../ui/components/folder-field";
import { NOTE_TEMPLATES, noteFileName } from "../../domain/notes";
import { fieldHelp } from "../../ui/components/help";

export class NewNoteModal extends FormModal {
  private title = "";
  private templateId = NOTE_TEMPLATES[0].id;
  private folder: string;
  private submitting = false;

  constructor(
    app: App,
    private readonly onsubmit: (title: string, templateId: string, folder: string) => Promise<boolean>,
    private readonly options: { folders?: string[]; folder?: string } = {},
  ) {
    super(app);
    this.folder = options.folder ?? "";
  }

  onOpen(): void {
    this.titleEl.setText("New note");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "note.name").addText((text) => {
      text.setPlaceholder("Platform sync").onChange((value) => (this.title = value));
      markRequired(text.inputEl, (value) => accepts(() => noteFileName(value, () => false)));
    });
    fieldHelp(new Setting(this.contentEl).setName("Template"), "note.template").addDropdown((dropdown) => {
      for (const template of NOTE_TEMPLATES) dropdown.addOption(template.id, template.label);
      dropdown.setValue(this.templateId).onChange((value) => (this.templateId = value));
    });
    addFolderField(this.contentEl, { name: "Folder", help: "note.folder", folders: this.options.folders ?? [], value: this.folder, onchange: (value) => (this.folder = value) });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (this.submitting) return;
          this.submitting = true;
          try {
            if (await this.onsubmit(this.title, this.templateId, this.folder)) this.close();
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
