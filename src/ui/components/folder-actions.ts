import { tick } from "svelte";
import { baseName, folderOf, renamedPath, revealFolder } from "../../domain/folders";
import type { FolderModule, ProjectStore } from "../../storage/ProjectStore";
import type { WorkspaceHost } from "../host";
import { NewFolderModal } from "../modals/NewFolderModal";
import { RenameFolderModal } from "../modals/RenameFolderModal";
import type { ProjectState } from "../state";

export function openNewFolder(host: WorkspaceHost, project: ProjectState, module: FolderModule): void {
  new NewFolderModal(host.app, project.store.listFolders(module), async (parent, name) => {
    const result = await project.run((store) => store.createFolder(module, parent, name));
    if (result.ok) revealFolder(project.closedFolders[module], parent);
    return result.ok;
  }).open();
}

export interface MoveRequest {
  host: WorkspaceHost;
  project: ProjectState;
  fileName: string;
  folder: string;
  /** The item the module has open now. */
  active: () => string | null;
  /** Moves the file and resolves to its new path. */
  move: (store: ProjectStore) => Promise<string>;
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
  const { host, project, fileName, folder } = request;
  if (folderOf(fileName) === folder) return;
  const open = request.active() === fileName;
  if (open) {
    // Only asks when the editor holds something it can't save, such as an unresolved disk conflict.
    if (!(await host.confirmLeave())) return;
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
  host: WorkspaceHost;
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
  const { host, project, module, folder } = request;
  new RenameFolderModal(host.app, folder, async (name) => {
    if (name.trim() === baseName(folder)) return true;
    const openItem = request.active();
    const inside = openItem !== null && renamedPath(openItem, folder, "") !== openItem;
    if (inside) {
      if (!(await host.confirmLeave())) return false;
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
  }).open();
}
