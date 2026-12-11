/** Shown when the trash refused a file, which is then still there. */
export const NOT_TRASHED = "Obsidian could not move it to the trash, so it was not deleted";

/** A vault path no file or folder has. */
export function noSuchPath(path: string): Error {
  return new Error(`Nothing is at ${path}`);
}
