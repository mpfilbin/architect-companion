import type { App } from "obsidian";
import type { FileOpener } from "../../kernel/ports/FileOpener";
import { openInNewTab, revealInExplorer } from "../../ui/obsidian-actions";

/** The `FileOpener` port over Obsidian's workspace. The two functions move here when the notes and report modules migrate. */
export class ObsidianFileOpener implements FileOpener {
  constructor(private readonly app: App) {}

  openInNewTab(file: { path: string }): Promise<void> {
    return openInNewTab(this.app, file);
  }

  async openToTheRight(file: { path: string }): Promise<void> {
    const target = this.app.vault.getFileByPath(file.path);
    if (target) await this.app.workspace.getLeaf("split", "vertical").openFile(target);
  }

  revealInExplorer(file: { path: string }): boolean {
    return revealInExplorer(this.app, file);
  }
}
