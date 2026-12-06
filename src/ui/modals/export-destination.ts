import { Notice, Setting } from "obsidian";
import { errorText } from "../../domain/errors";
import type { SaveFilter, SaveOutside } from "../../services/save-outside";
import { fieldHelp } from "../components/help";

/** Where an export goes: the project folder in the vault (as always), or a place the user chooses outside it. */
export type ExportDestination = "project" | "outside";

/** The "Save to" row of an export dialog. Added only where saving outside the vault can work. */
export function addDestinationSetting(parent: HTMLElement, onchange: (destination: ExportDestination) => void): void {
  fieldHelp(new Setting(parent).setName("Save to"), "export.destination").addDropdown((dropdown) => {
    dropdown.addOption("project", "Project folder");
    dropdown.addOption("outside", "Choose a location…");
    dropdown.setValue("project").onChange((value) => onchange(value as ExportDestination));
  });
}

const FILTERS: Record<string, SaveFilter> = {
  svg: { name: "SVG image", extensions: ["svg"] },
  png: { name: "PNG image", extensions: ["png"] },
  pdf: { name: "PDF document", extensions: ["pdf"] },
  md: { name: "Markdown", extensions: ["md"] },
};

/**
 * Saves an export at a place the user picks in the system Save dialog. True when it was saved; false when they
 * cancelled (quietly) or it failed (with a message).
 */
export async function saveOutsideVault(save: SaveOutside, file: { name: string; data: ArrayBuffer | string }): Promise<boolean> {
  const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  try {
    const result = await save({ defaultName: file.name, filters: FILTERS[extension] ? [FILTERS[extension]] : [], data: file.data });
    if (result.status === "cancelled") return false;
    new Notice(`Saved to ${result.path}`);
    return true;
  } catch (error) {
    new Notice(errorText(error));
    return false;
  }
}
