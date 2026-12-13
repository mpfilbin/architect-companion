import { Menu } from "obsidian";
import type { ContextMenuEntry, ContextMenus } from "../../kernel/ports/ContextMenus";

/** The `ContextMenus` port as Obsidian's menu. */
export class ObsidianContextMenus implements ContextMenus {
  show(at: { x: number; y: number }, entries: ContextMenuEntry[]): void {
    const menu = new Menu();
    for (const entry of entries) {
      menu.addItem((item) => {
        item.setTitle(entry.label).setIcon(entry.icon);
        if (entry.warning) item.setWarning(true);
        item.onClick(() => entry.run());
      });
    }
    menu.showAtPosition(at);
  }
}
