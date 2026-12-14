/** One line of a menu. */
export interface ContextMenuEntry {
  label: string;
  /** The icon's name. */
  icon?: string;
  /** Shown as a destructive action. */
  warning?: boolean;
  /** Shown greyed out and not clickable. */
  disabled?: boolean;
  /** Shows a tick, for the current choice of a group. Left out for an entry that is not a choice. */
  checked?: boolean;
  run: () => void;
}

/** Entries are shown in order; a separator draws a line between groups. */
export type ContextMenuItem = ContextMenuEntry | "separator";

/** Shows a menu at a position: where a right click happened, or under the button that opened it. */
export interface ContextMenus {
  /** `onhide` is called when the menu goes away, whether or not an entry was chosen. */
  show(at: { x: number; y: number }, entries: ContextMenuItem[], onhide?: () => void): void;
}
