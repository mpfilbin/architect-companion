/** One entry of a drop-down menu: what it says, and what it does. */
export interface MenuEntry {
  label: string;
  /** An Obsidian icon name, shown before the label. */
  icon?: string;
  onselect: () => void;
  disabled?: boolean;
  /** Shown in the warning colour, for something that deletes. */
  warning?: boolean;
  /** Shows a tick, for the current choice of a group. Left out for an entry that is not a choice. */
  checked?: boolean;
}

/** Entries are shown in order; a separator draws a line between groups. */
export type MenuItemSpec = MenuEntry | "separator";

export interface MenuSpec {
  /** Names the menu's button (`ac-menu-<id>`), so it can be found. */
  id: string;
  label: string;
  entries: MenuItemSpec[];
}
