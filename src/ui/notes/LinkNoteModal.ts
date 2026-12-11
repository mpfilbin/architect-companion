// src/ui/notes/LinkNoteModal.ts
import { FuzzySuggestModal, type App } from "obsidian";
import type { FileEntry } from "../../kernel/ports/FileSystem";

/** Picks a vault note outside the project to link into it. */
export class LinkNoteModal extends FuzzySuggestModal<FileEntry> {
  constructor(app: App, private readonly files: FileEntry[], private readonly onChoose: (file: FileEntry) => void) {
    super(app);
    this.setPlaceholder("Link a note from the vault");
  }
  getItems(): FileEntry[] {
    return this.files;
  }
  getItemText(file: FileEntry): string {
    return file.path.replace(/\.md$/, "");
  }
  onChooseItem(file: FileEntry): void {
    this.onChoose(file);
  }
}
