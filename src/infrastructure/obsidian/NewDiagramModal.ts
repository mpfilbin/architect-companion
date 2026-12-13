import { Setting, type App, type DropdownComponent } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import { addFolderField } from "../../ui/components/folder-field";
import { fieldHelp } from "../../ui/components/help";
import { DIAGRAM_SYNTAXES, startersFor } from "../../domain/catalog";

export class NewDiagramModal extends FormModal {
  private title = "";
  private type = DIAGRAM_SYNTAXES[0]?.id ?? "";
  private starterId = "";
  private folder: string;
  private submitting = false;

  constructor(
    app: App,
    private readonly onsubmit: (title: string, type: string, starterId: string, folder: string) => Promise<boolean>,
    private readonly options: { folders?: string[]; folder?: string } = {},
  ) {
    super(app);
    this.folder = options.folder ?? "";
  }

  onOpen(): void {
    this.titleEl.setText("New diagram");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "diagram.name").addText((text) => {
      text.setPlaceholder("Checkout flow").onChange((value) => (this.title = value));
      markRequired(text.inputEl);
    });
    addFolderField(this.contentEl, { name: "Folder", help: "diagram.folder", folders: this.options.folders ?? [], value: this.folder, onchange: (value) => (this.folder = value) });
    let starterDropdown: DropdownComponent | null = null;
    fieldHelp(new Setting(this.contentEl).setName("Syntax"), "diagram.syntax").addDropdown((dropdown) => {
      for (const syntax of DIAGRAM_SYNTAXES) dropdown.addOption(syntax.id, syntax.label);
      dropdown.setValue(this.type).onChange((value) => {
        this.type = value;
        if (starterDropdown) this.fillStarters(starterDropdown);
      });
    });
    fieldHelp(new Setting(this.contentEl).setName("Starter"), "diagram.starter").addDropdown((dropdown) => {
      starterDropdown = dropdown;
      this.fillStarters(dropdown);
      dropdown.onChange((value) => (this.starterId = value));
    });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          // A second click while the file is still being written would create a suffixed duplicate.
          if (this.submitting) return;
          this.submitting = true;
          try {
            if (await this.onsubmit(this.title, this.type, this.starterId, this.folder)) this.close();
          } finally {
            this.submitting = false;
          }
        }),
    );
  }

  /** Lists the chosen syntax's starters and selects its first one. */
  private fillStarters(dropdown: DropdownComponent): void {
    dropdown.selectEl.empty();
    const starters = startersFor(this.type);
    for (const starter of starters) dropdown.addOption(starter.id, starter.label);
    this.starterId = starters[0]?.id ?? "";
    dropdown.setValue(this.starterId);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
