import { Menu } from "obsidian";
import type { ContextMenuItem, ContextMenus } from "../../kernel/ports/ContextMenus";

/** The `ContextMenus` port as Obsidian's menu. */
export class ObsidianContextMenus implements ContextMenus {
  show(at: { x: number; y: number }, entries: ContextMenuItem[], onhide?: () => void): void {
    const menu = new Menu();
    for (const entry of entries) {
      if (entry === "separator") {
        menu.addSeparator();
        continue;
      }
      menu.addItem((item) => {
        item.setTitle(entry.label);
        if (entry.icon) item.setIcon(entry.icon);
        if (entry.warning) item.setWarning(true);
        if (entry.disabled) item.setDisabled(true);
        if (entry.checked !== undefined) item.setChecked(entry.checked);
        item.onClick(() => entry.run());
      });
    }
    if (onhide) menu.onHide(onhide);
    menu.showAtPosition(at);
  }
}
