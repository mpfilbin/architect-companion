import { setIcon, setTooltip, type Setting } from "obsidian";
import { FIELD_HELP, type FieldHelpKey } from "../field-help";

/**
 * Appends a (?) icon that shows `text` in Obsidian's tooltip on hover. By default it is keyboard-focusable and
 * carries the text as its accessible name, so the help also reaches keyboard and screen-reader users.
 *
 * Inside a form field's <label> that would become part of the field's name ("Status, Where the risk is in its
 * life cycle..."), and add a Tab stop per field. There the icon is `described`: hidden from assistive technology
 * and not a Tab stop, with the text given to the field as its description (see `describeField`).
 */
export function addHelpIcon(parent: HTMLElement, text: string, described = false): HTMLElement {
  const icon = parent.ownerDocument.createElement("span");
  icon.className = "ac-help-icon";
  setIcon(icon, "help-circle");
  setTooltip(icon, text, { placement: "top" });
  if (described) {
    icon.setAttribute("aria-hidden", "true");
  } else {
    icon.tabIndex = 0;
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", text);
  }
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

/**
 * Gives the control inside `field` the help `text` as its accessible description (`aria-description`, which
 * Obsidian's Chromium supports), so it is not part of the label's own text. Returns the control, or null.
 */
export function describeField(field: HTMLElement, text: string): HTMLElement | null {
  const control = field.querySelector<HTMLElement>("input, select, textarea, button");
  control?.setAttribute("aria-description", text);
  return control;
}
