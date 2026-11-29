// src/ui/notes/LinkNoteModal.ts
import { FuzzySuggestModal, type App, type TFile } from "obsidian";

/** Picks a vault note outside the project to link into it. */
export class LinkNoteModal extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly files: TFile[], private readonly onChoose: (file: TFile) => void) {
    super(app);
    this.setPlaceholder("Link a note from the vault");
  }
  getItems(): TFile[] {
    return this.files;
  }
  getItemText(file: TFile): string {
    return file.path.replace(/\.md$/, "");
  }
  onChooseItem(file: TFile): void {
    this.onChoose(file);
  }
}
