import { tick } from "svelte";
import { baseName, folderLabel, folderOf, isUnder, renamedPath, revealFolder } from "../../kernel/folders";
import type { FolderModule, ProjectData } from "../../project/ports/ProjectData";
import type { Dialogs } from "../../kernel/ports/Dialogs";
import type { ProjectState } from "../state";

/** What the folder actions need from the screen showing them: the dialogs, and asking before leaving an unsaved editor. */
export interface FolderUi {
  dialogs: Dialogs;
  /** Asks, if an editor holds something it can't save, whether to leave it. */
  confirmLeave: () => Promise<boolean>;
}

/** The New folder dialog, inside `parent` to begin with ("" for the top level). The folder it goes in is opened. */
export function openNewFolder(dialogs: Dialogs, project: ProjectState, module: FolderModule, parent = ""): void {
  dialogs.newFolder({
    folders: project.store.listFolders(module),
    parent,
    exportsReserved: module !== "notes",
    onsubmit: async (chosen, name) => {
      const result = await project.run((store) => store.createFolder(module, chosen, name));
      if (result.ok) revealFolder(project.closedFolders[module], chosen);
      return result.ok;
    },
  });
}

export interface MoveRequest {
  ui: FolderUi;
  project: ProjectState;
  fileName: string;
  folder: string;
  /** The item the module has open now. */
  active: () => string | null;
  /** Moves the file and resolves to its new path. */
  move: (store: ProjectData) => Promise<string>;
  /** Takes the editor for this path off the screen while its file moves; null puts it back. */
  setMoving: (fileName: string | null) => void;
  onroute: (item: string) => void;
}

/**
 * Moves a diagram or sketch to another folder. The open one keeps its edits and stays open: its editor is
 * closed first (which starts a last save), the file moves once that save has finished, and the module is
 * routed to the new path.
 */
export async function moveToFolder(request: MoveRequest): Promise<void> {
  const { ui, project, fileName, folder } = request;
  if (folderOf(fileName) === folder) return;
  const open = request.active() === fileName;
  if (open) {
    // Only asks when the editor holds something it can't save, such as an unresolved disk conflict.
    if (!(await ui.confirmLeave())) return;
    request.setMoving(fileName);
    await tick();
  }
  await project.settled();
  const result = await project.run(request.move);
  if (!open) return;
  if (result.ok && request.active() === fileName) request.onroute(result.value);
  else request.setMoving(null);
}

export interface RenameFolderRequest {
  ui: FolderUi;
  project: ProjectState;
  module: FolderModule;
  folder: string;
  /** The item the module has open now. */
  active: () => string | null;
  /** Takes the editor for this path off the screen while its folder is renamed; null puts it back. */
  setMoving: (fileName: string | null) => void;
  onroute: (item: string) => void;
}

/**
 * Asks for a new name for a folder and renames it. An item that is open inside it keeps its edits and stays open,
 * as when it is moved: its editor is closed first, the folder is renamed once the last save has finished, and the
 * module is routed to the item's new path. Folders shown closed stay closed under their new names.
 */
export function openRenameFolder(request: RenameFolderRequest): void {
  const { ui, project, module, folder } = request;
  ui.dialogs.renameFolder({ folder, exportsReserved: module !== "notes", onsubmit: async (name) => {
    if (name.trim() === baseName(folder)) return true;
    const openItem = request.active();
    const inside = openItem !== null && renamedPath(openItem, folder, "") !== openItem;
    if (inside) {
      if (!(await ui.confirmLeave())) return false;
      request.setMoving(openItem);
      await tick();
    }
    await project.settled();
    const result = await project.run((store) => store.renameFolder(module, folder, name));
    if (result.ok) {
      const closed = project.closedFolders[module];
      for (const path of [...closed]) {
        const next = renamedPath(path, folder, result.value);
        if (next === path) continue;
        closed.delete(path);
        closed.add(next);
      }
    }
    if (inside && openItem !== null) {
      if (result.ok && request.active() === openItem) request.onroute(renamedPath(openItem, folder, result.value));
      else request.setMoving(null);
    }
    return result.ok;
  } });
}

/** What a module's items are called. */
export type ItemNoun = "diagram" | "sketch" | "note";

/** What renaming or deleting an item or a folder needs to know about the module showing it. */
interface OpenItemRequest {
  ui: FolderUi;
  project: ProjectState;
  /** The item the module has open now. */
  active: () => string | null;
  /** Takes the editor for this path off the screen while its file changes; null puts it back. */
  setMoving: (fileName: string | null) => void;
  onroute: (item: string | null) => void;
}

/**
 * Takes the editor off the screen when the open item is among `affected`, so its last save finishes before its
 * file is renamed or deleted. Returns the open item that is affected (null if none), or false when the user would
 * rather not leave it (`ask`).
 */
async function releaseOpenItem(request: OpenItemRequest, affected: (path: string) => boolean, ask: boolean): Promise<string | null | false> {
  const openItem = request.active();
  const inside = openItem !== null && affected(openItem);
  if (inside && ask && !(await request.ui.confirmLeave())) return false;
  if (inside) {
    request.setMoving(openItem);
    await tick();
  }
  await request.project.settled();
  return inside ? openItem : null;
}

export interface RenameItemRequest extends OpenItemRequest {
  noun: ItemNoun;
  fileName: string;
  title: string;
  /** Whether a typed name can be used; by default, anything not blank. */
  isValid?: (value: string) => boolean;
  /** Renames the file and resolves to its new path. */
  rename: (store: ProjectData, title: string) => Promise<string>;
}

/** Asks for a new name for a diagram or sketch and renames it. The open one stays open, routed to its new path. */
export function openRenameItem(request: RenameItemRequest): void {
  const { ui, project, fileName } = request;
  ui.dialogs.renameItem({ noun: request.noun, title: request.title, isValid: request.isValid, onsubmit: async (title) => {
    // Nothing to do, and the open editor is left alone.
    if (title.trim() === request.title.trim()) return true;
    const open = await releaseOpenItem(request, (path) => path === fileName, true);
    if (open === false) return false;
    const result = await project.run((store) => request.rename(store, title));
    if (open !== null) {
      if (result.ok && result.value !== fileName && request.active() === fileName) request.onroute(result.value);
      else request.setMoving(null);
    }
    return result.ok;
  } });
}

export interface DeleteItemRequest extends OpenItemRequest {
  noun: ItemNoun;
  fileName: string;
  title: string;
  remove: (store: ProjectData) => Promise<void>;
}

/** Asks, then deletes a diagram or sketch. If it is open, the module goes back to its list. */
export async function deleteItem(request: DeleteItemRequest): Promise<void> {
  const { ui, project, noun, fileName } = request;
  const sure = await ui.dialogs.confirm({
    title: `Delete this ${noun}?`,
    message: `"${request.title}" will be removed from the project folder.`,
    confirmText: "Delete",
  });
  if (!sure) return;
  const open = await releaseOpenItem(request, (path) => path === fileName, false);
  const result = await project.run(request.remove);
  if (open === null) return;
  if (result.ok && request.active() === fileName) request.onroute(null);
  else request.setMoving(null);
}

export interface DeleteFolderRequest extends OpenItemRequest {
  module: FolderModule;
  folder: string;
  noun: ItemNoun;
  /** How many diagrams, sketches or notes are in it, at any depth. */
  count: number;
}

/** Asks, then deletes a folder with everything in it. If the open item is inside, the module goes back to its list. */
export async function deleteFolder(request: DeleteFolderRequest): Promise<void> {
  const { ui, project, module, folder, noun, count } = request;
  const plural = `${noun}${noun === "sketch" ? "es" : "s"}`;
  // The folder goes with everything in it, not only what the list shows.
  const others = Math.max(0, project.store.folderFileCount(module, folder) - count);
  const parts = [count > 0 ? `${count} ${count === 1 ? noun : plural}` : "", others > 0 ? `${others} other file${others === 1 ? "" : "s"}` : ""].filter(Boolean);
  const what = parts.length === 0 ? "It is empty." : `Its ${parts.join(" and ")}, and any folders inside it, will be deleted too.`;
  const sure = await ui.dialogs.confirm({
    title: `Delete ${folderLabel(folder)}?`,
    message: `The folder will be removed from the project folder. ${what}`,
    confirmText: "Delete",
  });
  if (!sure) return;
  const open = await releaseOpenItem(request, (path) => isUnder(path, folder), false);
  const result = await project.run((store) => store.deleteFolder(module, folder));
  if (result.ok) {
    const closed = project.closedFolders[module];
    for (const path of [...closed]) if (isUnder(path, folder)) closed.delete(path);
  }
  if (open === null) return;
  if (result.ok && request.active() === open) request.onroute(null);
  else request.setMoving(null);
}
