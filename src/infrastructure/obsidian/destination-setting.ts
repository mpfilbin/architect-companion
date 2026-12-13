import { Setting } from "obsidian";
import type { ExportDestination } from "../../kernel/ports/Dialogs";
import { fieldHelp } from "./field-help";

/** The "Save to" row of an export dialog. Added only where saving outside the vault can work. */
export function addDestinationSetting(parent: HTMLElement, onchange: (destination: ExportDestination) => void): void {
  fieldHelp(new Setting(parent).setName("Save to"), "export.destination").addDropdown((dropdown) => {
    dropdown.addOption("project", "Project folder");
    dropdown.addOption("outside", "Choose a location…");
    dropdown.setValue("project").onChange((value) => onchange(value as ExportDestination));
  });
}
