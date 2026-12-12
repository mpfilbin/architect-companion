import type { App } from "obsidian";
import type { ConfirmOptions, Dialogs } from "../../kernel/ports/Dialogs";
import { confirmAction } from "../../ui/modals/ConfirmModal";

/** The `Dialogs` port as Obsidian modals. The modal classes move here as the modules that use them migrate. */
export class ObsidianDialogs implements Dialogs {
  constructor(private readonly app: App) {}

  confirm(options: ConfirmOptions): Promise<boolean> {
    return confirmAction(this.app, options);
  }
}
