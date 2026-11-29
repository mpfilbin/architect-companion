import { Modal, Setting, type App } from "obsidian";
import { addHelpIcon, fieldHelp } from "../components/help";
import { FIELD_HELP } from "../field-help";
import type { BuildingBlock } from "../../domain/types";

export interface BlockModalOptions {
  mode: "add" | "edit";
  block: BuildingBlock;
  kinds: string[];
  others: BuildingBlock[];
  onsubmit: (block: BuildingBlock) => Promise<boolean>;
}

/** The app's "Add building block" dialog; edit mode adds technology and dependencies. */
export class BlockModal extends Modal {
  private draft: BuildingBlock;

  constructor(app: App, private readonly options: BlockModalOptions) {
    super(app);
    this.draft = { ...options.block, dependsOn: [...options.block.dependsOn] };
  }

  onOpen(): void {
    const { mode, kinds, others } = this.options;
    const { contentEl } = this;
    this.titleEl.setText(mode === "add" ? "Add building block" : "Edit building block");
    fieldHelp(new Setting(contentEl).setName("Name"), "block.name").addText((text) => text.setValue(this.draft.name).onChange((value) => (this.draft.name = value)));
    // A block without a kind would show the first option while keeping ""; make them agree.
    if (!this.draft.kind && kinds.length > 0) this.draft.kind = kinds[0];
    const options = kinds.includes(this.draft.kind) || !this.draft.kind ? kinds : [...kinds, this.draft.kind];
    fieldHelp(new Setting(contentEl).setName("Kind"), "block.kind").addDropdown((dropdown) => {
      for (const kind of options) dropdown.addOption(kind, kind);
      dropdown.setValue(this.draft.kind).onChange((value) => (this.draft.kind = value));
    });
    fieldHelp(new Setting(contentEl).setName("Responsibility"), "block.responsibility")
      .addTextArea((text) => text.setValue(this.draft.responsibility).onChange((value) => (this.draft.responsibility = value)));
    if (mode === "edit") {
      fieldHelp(new Setting(contentEl).setName("Technology"), "block.technology")
        .addText((text) => text.setValue(this.draft.technology).onChange((value) => (this.draft.technology = value)));
      if (others.length > 0) {
        const heading = contentEl.createEl("h4", { text: "Depends on", cls: "ac-field-label" });
        addHelpIcon(heading, FIELD_HELP["block.dependsOn"]);
        for (const other of others) {
          new Setting(contentEl)
            .setName(other.name)
            .setDesc(other.kind)
            .addToggle((toggle) =>
              toggle.setValue(this.draft.dependsOn.includes(other.id)).onChange((on) => {
                const rest = this.draft.dependsOn.filter((id) => id !== other.id);
                this.draft.dependsOn = on ? [...rest, other.id] : rest;
              }),
            );
        }
      }
    }
    const confirm = mode === "add" ? "Add" : "Save";
    new Setting(contentEl).setName(confirm).addButton((button) => button.setButtonText(confirm).setCta().onClick(() => this.submit()));
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(): Promise<void> {
    if (await this.options.onsubmit({ ...this.draft, dependsOn: [...this.draft.dependsOn] })) this.close();
  }
}
