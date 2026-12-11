import { normalizePath } from "../kernel/normalize-path";
import type { FileSystem } from "../kernel/ports/FileSystem";

/**
 * Whether a file or folder of the vault already has this path, ignoring case: macOS and Windows file systems do, and
 * Obsidian's own lookups do not, so `payments` would look free next to a folder named `Payments` and then land in it.
 * `except` is an item being renamed or moved, which is not a collision with itself.
 */
export function pathTaken(files: FileSystem, path: string, except?: string): boolean {
  const wanted = normalizePath(path).toLowerCase();
  const own = except === undefined ? null : normalizePath(except).toLowerCase();
  if (wanted === own) return false;
  // The vault root is always there.
  if (wanted === "/") return true;
  return files.files().some((file) => file.path.toLowerCase() === wanted) || files.folders().some((folder) => folder.toLowerCase() === wanted);
}
