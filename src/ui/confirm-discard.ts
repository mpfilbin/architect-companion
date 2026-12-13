import type { Dialogs } from "../kernel/ports/Dialogs";

/** Asks before navigation discards an editor's unsaved changes. Resolves true to discard. */
export function confirmDiscard(dialogs: Dialogs): Promise<boolean> {
  return dialogs.confirm({ title: "Discard unsaved changes?", message: "Your edits to this item have not been saved.", confirmText: "Discard" });
}
