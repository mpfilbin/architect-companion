import { setIcon, setTooltip } from "obsidian";
import type { Icons } from "../../kernel/ports/Icons";

/** The `Icons` port as Obsidian's icon set and tooltips. */
export const obsidianIcons: Icons = {
  setIcon: (el, name) => setIcon(el, name),
  setTooltip: (el, text) => setTooltip(el, text, { placement: "top" }),
};
