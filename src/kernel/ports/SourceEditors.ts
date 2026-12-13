/** A key the source editor handles itself while it has focus. */
export interface ClaimedKey {
  modifiers: ("Mod" | "Ctrl" | "Meta" | "Shift" | "Alt")[];
  key: string;
  run(): void;
}

/** Claims keys for as long as it is asked to; the function it returns gives them back. */
export type ClaimKeys = (keys: ClaimedKey[]) => () => void;

/** A text editor for diagram source, mounted in an element. */
export interface SourceEditor {
  /**
   * Replaces the text without reporting it as an edit; does nothing when the text is unchanged. A change that is
   * undoable (the default, as for Format) can be undone with the keyboard; a `fresh` one (a reload from disk)
   * starts the history again, because undoing back past a reload would bring back text the file no longer holds
   * and save it over the newer file.
   */
  setText(text: string, options?: { fresh?: boolean }): void;
  /** Marks the line a diagram error is about (counted from 1); null clears it. A line the text does not have is not marked. */
  markErrorLine(line: number | null): void;
  /** Puts the cursor at the start of a line (counted from 1), scrolled into view, and focuses the editor. */
  goToLine(line: number): void;
  destroy(): void;
}

/** Makes source editors. */
export interface SourceEditors {
  /** Mounts an editor on `text` of the diagram syntax `type` in `parent`; `onchange` hears what the user types. */
  create(parent: HTMLElement, options: { text: string; type: string; onchange: (text: string) => void }): SourceEditor;
}
