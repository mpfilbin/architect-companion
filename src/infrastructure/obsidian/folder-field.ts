import { Setting } from "obsidian";
import { folderLabel } from "../../domain/folders";
import type { FieldHelpKey } from "../../ui/field-help";
import { fieldHelp } from "./field-help";

export interface FolderField {
  name: string;
  help: FieldHelpKey;
  folders: string[];
  value: string;
  onchange: (folder: string) => void;
}

/** A dialog's folder dropdown. Left out while there are no folders, since the top level is then the only choice. */
export function addFolderField(parent: HTMLElement, field: FolderField): void {
  if (field.folders.length === 0) return;
  fieldHelp(new Setting(parent).setName(field.name), field.help).addDropdown((dropdown) => {
    dropdown.addOption("", "Top level");
    for (const folder of field.folders) dropdown.addOption(folder, folderLabel(folder));
    dropdown.setValue(field.value).onChange(field.onchange);
  });
}
