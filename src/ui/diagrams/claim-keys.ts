import { Scope, type App, type Modifier } from "obsidian";

/** A key the source editor handles itself while it has focus. */
export interface ClaimedKey {
  modifiers: Modifier[];
  key: string;
  run(): void;
}

/** Claims keys for as long as it is asked to; the function it returns gives them back. */
export type ClaimKeys = (keys: ClaimedKey[]) => () => void;

/**
 * Takes keys ahead of Obsidian's hotkeys. ⌘/Ctrl-F and ⌘/Ctrl-/ are Obsidian's "Search current file" and "Toggle
 * comment": its keymap acts on them before the source editor sees the key press, and in a view that is not a note
 * neither does anything. A scope pushed onto the keymap is asked first; its handlers return false, so Obsidian
 * prevents the key's default and goes no further. Keys the scope does not claim pass on to Obsidian's own.
 */
export function obsidianKeys(app: App): ClaimKeys {
  return (keys) => {
    const scope = new Scope(app.scope);
    for (const key of keys) {
      scope.register(key.modifiers, key.key, () => {
        key.run();
        return false;
      });
    }
    app.keymap.pushScope(scope);
    return () => app.keymap.popScope(scope);
  };
}
