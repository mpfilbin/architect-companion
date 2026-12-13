/** Shows a vault file to the user: in a tab of its own, or in the file explorer. */
export interface FileOpener {
  /** Opens the file in a new tab; does nothing when it is gone. */
  openInNewTab(file: { path: string }): Promise<void>;
  /** Opens the file in a split to the right of the current tab; does nothing when it is gone. */
  openToTheRight(file: { path: string }): Promise<void>;
  /** Reveals the file in the file explorer. False when the explorer is not available. */
  revealInExplorer(file: { path: string }): boolean;
}
