import type { Setting } from "obsidian";
import { obsidianIcons } from "./ObsidianIcons";
import { addHelpIcon } from "../../ui/components/help";
import { FIELD_HELP, type FieldHelpKey } from "../../ui/field-help";

/** Marks an Obsidian Setting row as a form field: a bold name followed by a (?) help icon. Call after setName. */
export function fieldHelp(setting: Setting, key: FieldHelpKey): Setting {
  setting.settingEl.classList.add("ac-setting-field");
  addHelpIcon(obsidianIcons, setting.nameEl, FIELD_HELP[key]);
  return setting;
}
