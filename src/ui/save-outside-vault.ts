import { errorText } from "../domain/errors";
import type { Notifier } from "../kernel/ports/Notifier";
import type { SaveFilter, SaveOutside } from "../kernel/ports/ExternalSaver";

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
export async function saveOutsideVault(save: SaveOutside, file: { name: string; data: ArrayBuffer | string }, notifier: Notifier): Promise<boolean> {
  const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
  try {
    const result = await save({ defaultName: file.name, filters: FILTERS[extension] ? [FILTERS[extension]] : [], data: file.data });
    if (result.status === "cancelled") return false;
    notifier.notify(`Saved to ${result.path}`);
    return true;
  } catch (error) {
    notifier.notify(errorText(error));
    return false;
  }
}
