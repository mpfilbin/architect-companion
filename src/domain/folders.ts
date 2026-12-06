/**
 * Folders inside a module folder (diagrams/ or sketches/). A folder path is relative to the module folder, uses
 * "/", and is "" for the top level. An item's path is its folder path plus its file name.
 */

/** The module folder's top-level folder for exported files; it is not one of the user's folders. */
export const EXPORTS_FOLDER = "exports";

/** Characters Obsidian can't use in links, or that Windows can't use in names. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/;

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function folderOf(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

export function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

/** "payments/refunds" → "payments / refunds". */
export function folderLabel(folder: string): string {
  return folder.split("/").join(" / ");
}

/** An item's title, prefixed with its folders so equal titles in different folders can be told apart. */
export function titleInFolder(path: string, title: string): string {
  const folder = folderOf(path);
  return folder ? `${folderLabel(folder)} / ${title}` : title;
}

/** Where `path` is once the folder `from` has been renamed to `to`: the path itself, or one below it, is carried along. */
export function renamedPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? `${to}${path.slice(from.length)}` : path;
}

/** Whether `path` is `folder` or inside it, however deep. */
export function isUnder(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/** Opens `folder` and every folder above it, given the set of closed folders. */
export function revealFolder(closed: Set<string>, folder: string): void {
  for (let path = folder; path; path = folderOf(path)) closed.delete(path);
}

/** A folder path the plugin lists and writes into. Lenient about spelling: the user may have made it by hand. */
export function isValidFolderPath(path: string, exportsReserved = true): boolean {
  if (path === "") return true;
  const segments = path.split("/");
  if (exportsReserved && segments[0].toLowerCase() === EXPORTS_FOLDER) return false;
  return segments.every((segment) => segment !== "" && !segment.startsWith(".") && !segment.includes("\\"));
}

/** `path` is a valid folder path followed by a file name that `isValidName` accepts. */
export function isValidItemPath(path: string, isValidName: (name: string) => boolean): boolean {
  if (typeof path !== "string" || path.startsWith("/")) return false;
  return isValidFolderPath(folderOf(path)) && isValidName(baseName(path));
}

/**
 * The name for a new folder inside `parent`, trimmed; throws with the reason when it can't be used. The top-level
 * "exports" folder is reserved for exported files in Diagrams and Sketches (`exportsReserved`), not in Notes.
 */
export function newFolderName(parent: string, input: string, exportsReserved = true): string {
  const name = input.trim();
  if (!name) throw new Error("Folder name is required");
  if (FORBIDDEN.test(name)) throw new Error('Folder names can\'t contain \\ / : * ? " < > | # ^ [ ]');
  if (name.startsWith(".") || name.endsWith(".")) throw new Error("Folder names can't start or end with a dot");
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) throw new Error(`"${name}" is a reserved name on Windows; choose another`);
  if (exportsReserved && !parent && name.toLowerCase() === EXPORTS_FOLDER) throw new Error('"exports" is reserved for exported files');
  return name;
}

export interface FolderNode<T> {
  path: string;
  name: string;
  folders: FolderNode<T>[];
  items: T[];
}

/**
 * The tree behind a module's list: the top level as the root node, folders sorted by name, items in the order
 * given. An item whose folder isn't listed still gets one, so nothing disappears.
 */
export function folderTree<T extends { fileName: string }>(folders: string[], items: T[]): FolderNode<T> {
  const root: FolderNode<T> = { path: "", name: "", folders: [], items: [] };
  const nodes = new Map<string, FolderNode<T>>([["", root]]);
  const node = (path: string): FolderNode<T> => {
    const found = nodes.get(path);
    if (found) return found;
    const made: FolderNode<T> = { path, name: baseName(path), folders: [], items: [] };
    nodes.set(path, made);
    node(folderOf(path)).folders.push(made);
    return made;
  };
  for (const folder of folders) node(folder);
  for (const item of items) node(folderOf(item.fileName)).items.push(item);
  for (const each of nodes.values()) each.folders.sort((a, b) => a.name.localeCompare(b.name));
  return root;
}

/** How many items a folder holds, including those in its subfolders. */
export function itemCount<T>(node: FolderNode<T>): number {
  return node.folders.reduce((sum, child) => sum + itemCount(child), node.items.length);
}
