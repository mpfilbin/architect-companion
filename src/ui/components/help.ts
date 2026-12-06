import { setIcon, setTooltip, type Setting } from "obsidian";
import { FIELD_HELP, type FieldHelpKey } from "../field-help";

/**
 * Appends a (?) icon that shows `text` in Obsidian's tooltip on hover. It is keyboard-focusable and carries the
 * text as its accessible name, so the help also reaches keyboard and screen-reader users.
 */
export function addHelpIcon(parent: HTMLElement, text: string): HTMLElement {
  const icon = parent.ownerDocument.createElement("span");
  icon.className = "ac-help-icon";
  icon.tabIndex = 0;
  icon.setAttribute("role", "img");
  setIcon(icon, "help-circle");
  setTooltip(icon, text, { placement: "top" });
  icon.setAttribute("aria-label", text);
  // Inside a <label>, a click would be passed on to the field: on a date field that opens the calendar.
  icon.addEventListener("click", (event) => event.preventDefault());
  parent.appendChild(icon);
  return icon;
}

/** Marks an Obsidian Setting row as a form field: a bold name followed by a (?) help icon. Call after setName. */
export function fieldHelp(setting: Setting, key: FieldHelpKey): Setting {
  setting.settingEl.classList.add("ac-setting-field");
  addHelpIcon(setting.nameEl, FIELD_HELP[key]);
  return setting;
}
