/** One line of a context menu. */
export interface ContextMenuEntry {
  label: string;
  /** The icon's name. */
  icon: string;
  /** Shown as a destructive action. */
  warning?: boolean;
  run: () => void;
}

/** Shows the menu that opens on a right click, at the pointer. */
export interface ContextMenus {
  show(at: { x: number; y: number }, entries: ContextMenuEntry[]): void;
}
