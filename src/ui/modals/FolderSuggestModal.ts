import { FuzzySuggestModal, type App, type TFolder } from "obsidian";

export class FolderSuggestModal extends FuzzySuggestModal<TFolder> {
  constructor(app: App, private readonly onChoose: (folder: TFolder) => void) {
    super(app);
    this.setPlaceholder("Choose a folder");
  }
  getItems(): TFolder[] {
    return this.app.vault.getAllFolders(true);
  }
  getItemText(folder: TFolder): string {
    return folder.path;
  }
  onChooseItem(folder: TFolder): void {
    this.onChoose(folder);
  }
}
