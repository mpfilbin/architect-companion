import type { App } from "obsidian";
import type { FileOpener } from "../../kernel/ports/FileOpener";
import { openInNewTab, revealInExplorer } from "../../ui/obsidian-actions";

/** The `FileOpener` port over Obsidian's workspace. The two functions move here when the notes and report modules migrate. */
export class ObsidianFileOpener implements FileOpener {
  constructor(private readonly app: App) {}

  openInNewTab(file: { path: string }): Promise<void> {
    return openInNewTab(this.app, file);
  }

  revealInExplorer(file: { path: string }): boolean {
    return revealInExplorer(this.app, file);
  }
}
