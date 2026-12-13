import type { FileOpener } from "../../../src/kernel/ports/FileOpener";

/** A `FileOpener` that keeps what it was asked to show, for tests. */
export class RecordingFileOpener implements FileOpener {
  readonly opened: string[] = [];
  readonly openedToTheRight: string[] = [];
  readonly revealed: string[] = [];
  /** Whether the file explorer is available. */
  explorerAvailable = true;

  async openInNewTab(file: { path: string }): Promise<void> {
    this.opened.push(file.path);
  }

  async openToTheRight(file: { path: string }): Promise<void> {
    this.openedToTheRight.push(file.path);
  }

  revealInExplorer(file: { path: string }): boolean {
    this.revealed.push(file.path);
    return this.explorerAvailable;
  }
}
