import type { App } from "obsidian";
import type { SourceEditor, SourceEditors } from "../../kernel/ports/SourceEditors";
import { createSourceEditor } from "../codemirror/source-editor";
import { obsidianKeys } from "./claim-keys";

/** The `SourceEditors` port: CodeMirror editors that take ⌘/Ctrl-F and ⌘/Ctrl-/ from Obsidian's hotkeys while they have focus. */
export class ObsidianSourceEditors implements SourceEditors {
  constructor(private readonly app: App) {}

  create(parent: HTMLElement, options: { text: string; type: string; onchange: (text: string) => void }): SourceEditor {
    return createSourceEditor(parent, { ...options, claimKeys: obsidianKeys(this.app) });
  }
}
