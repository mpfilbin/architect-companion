import type { App, TAbstractFile } from "obsidian";

export const NOT_TRASHED = "Obsidian could not move it to the trash, so it was not deleted";

/**
 * Moves a file or folder to the trash, as the user's Obsidian setting says, and throws when that failed. Since
 * Obsidian 1.15.1 `trashFile` resolves to false then, and the file is still there: what a delete does after it
 * (retiring a decision's number, dropping report entries) must not run. Older versions resolve to nothing.
 */
export async function trashOrThrow(app: App, file: TAbstractFile): Promise<void> {
  if ((await app.fileManager.trashFile(file)) === false) throw new Error(NOT_TRASHED);
}
