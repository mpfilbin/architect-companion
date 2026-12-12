import { baseName, folderOf, isUnder, isValidFolderPath, joinPath, newFolderName, renamedPath } from "../domain/folders";
import { renamedFileName } from "../domain/slug";
import { withReportFolderRenamed, withReportMoves, withReportRemoved, type ReportKind } from "../domain/report-inclusion";
import type { ReportSelection } from "../domain/types";
import type { FileEntry } from "../kernel/ports/FileSystem";
import { pathTaken } from "./path-taken";
import { projectPath } from "./paths";
import { ensureFolder } from "./project-format";
import type { FolderModule, ProjectCore } from "./ProjectCore";

export const FOLDER_GONE = "That folder no longer exists";

/** The kind a module's items are chosen for the report as in architect.json; notes are chosen in their own index. */
function reportKindOf(module: FolderModule): ReportKind | null {
  return module === "diagrams" ? "diagram" : module === "sketches" ? "sketch" : null;
}

/**
 * What the folders of a module need from the notes: their files and their report entries, which follow the notes when
 * a folder is renamed and go with them when it is deleted. Diagrams and sketches need none of it.
 */
export interface NoteFolderHooks {
  /** The vault paths of the project notes inside the folder at this vault path. */
  noteFilesIn(folderPath: string): string[];
  /** The report entries of the project notes at these vault paths, read before the notes move or go. */
  reportEntriesOf(paths: string[]): Promise<Map<string, string[]>>;
  /** Points report entries read by `reportEntriesOf` at the notes' new paths. */
  followMovedNotes(moves: { entries: string[]; to: string }[]): Promise<void>;
  /** Removes report entries of notes that were deleted. */
  dropReportEntries(entries: string[]): Promise<void>;
}

/** The folders the user groups diagrams, sketches and notes into, and renaming or moving the items in them. */
export class FolderCatalog {
  constructor(
    private readonly core: ProjectCore,
    private readonly notes: NoteFolderHooks,
  ) {}

  private get files() {
    return this.core.files;
  }

  /** The user's folders under a module folder, as paths relative to it, sorted. */
  list(module: FolderModule): string[] {
    const prefix = `${projectPath(this.core.root, module)}/`;
    return this.files
      .folders()
      .filter((folder) => folder.startsWith(prefix))
      .map((folder) => folder.slice(prefix.length))
      .filter((path) => isValidFolderPath(path, module !== "notes"))
      .sort((a, b) => a.localeCompare(b));
  }

  /** Creates a folder inside `parent` ("" for the top level) and returns its path under the module folder. */
  create(module: FolderModule, parent: string, name: string): Promise<string> {
    return this.core.serialize(async () => {
      this.requireFolder(module, parent);
      const trimmed = newFolderName(parent, name, module !== "notes");
      const path = joinPath(parent, trimmed);
      const vaultPath = this.pathOf(module, path);
      const taken = this.core.exists(vaultPath) || this.list(module).some((existing) => existing.toLowerCase() === path.toLowerCase());
      if (taken) throw new Error(`"${trimmed}" already exists there`);
      await ensureFolder(this.files, vaultPath);
      await this.core.touchMeta();
      return path;
    });
  }

  /**
   * Renames a folder, keeping it where it is, and returns its new path under the module folder. Everything in it
   * comes along. renameFile rather than vault.rename, so Obsidian updates links to the files in it.
   */
  rename(module: FolderModule, folder: string, name: string): Promise<string> {
    return this.core.serialize(async () => {
      if (!folder) throw new Error(FOLDER_GONE);
      this.requireFolder(module, folder);
      const parent = folderOf(folder);
      const trimmed = newFolderName(parent, name, module !== "notes");
      if (trimmed === baseName(folder)) return folder;
      const path = joinPath(parent, trimmed);
      const taken = this.list(module).some((existing) => existing.toLowerCase() === path.toLowerCase() && existing !== folder);
      // A change of case only is the folder itself, which Obsidian renames in place.
      const there = this.core.exists(this.pathOf(module, path));
      if (taken || (there && path.toLowerCase() !== folder.toLowerCase())) throw new Error(`"${trimmed}" already exists there`);
      const from = this.pathOf(module, folder);
      if (!this.files.isFolder(from)) throw new Error(FOLDER_GONE);
      const to = this.pathOf(module, path);
      // Report entries of the notes inside follow them to the new folder.
      const before = module === "notes" ? await this.notes.reportEntriesOf(this.notes.noteFilesIn(from)) : new Map<string, string[]>();
      await this.files.rename(from, to);
      await this.notes.followMovedNotes([...before].map(([old, entries]) => ({ entries, to: renamedPath(old, from, to) })));
      const kind = reportKindOf(module);
      await this.core.touchMeta(kind ? (selection) => withReportFolderRenamed(selection, kind, folder, path) : undefined);
      return path;
    });
  }

  /**
   * Deletes a folder and everything in it, to the trash as the user's Obsidian setting says. Every diagram or
   * sketch inside it, at any depth, goes with it.
   */
  delete(module: FolderModule, folder: string): Promise<void> {
    return this.core.serialize(async () => {
      if (!folder) throw new Error(FOLDER_GONE);
      this.requireFolder(module, folder);
      const target = this.pathOf(module, folder);
      if (!this.files.isFolder(target)) throw new Error(FOLDER_GONE);
      // Report entries of the notes inside go with them, as when one note is deleted.
      const inside = module === "notes" ? this.notes.noteFilesIn(target) : [];
      const stale = [...(await this.notes.reportEntriesOf(inside)).values()].flat();
      await this.files.trash(target);
      if (stale.length) await this.notes.dropReportEntries(stale);
      else {
        const kind = reportKindOf(module);
        await this.core.touchMeta(kind ? (selection) => withReportRemoved(selection, kind, (path) => isUnder(path, folder)) : undefined);
      }
    });
  }

  /** How many files of any kind are in a folder, at any depth: what deleting it would trash. */
  fileCount(module: FolderModule, folder: string): number {
    const path = this.pathOf(module, folder);
    return this.files.files().filter((file) => isUnder(file.path, path)).length;
  }

  /** The vault path of a folder under a module folder ("" for the module folder itself). */
  pathOf(module: FolderModule, folder = ""): string {
    if (!isValidFolderPath(folder, module !== "notes")) throw new Error(FOLDER_GONE);
    return projectPath(this.core.root, joinPath(module, folder));
  }

  /** Throws unless `folder` is the top level or an existing folder of the module. */
  requireFolder(module: FolderModule, folder: string): void {
    const path = this.pathOf(module, folder);
    if (folder && !this.files.isFolder(path)) throw new Error(FOLDER_GONE);
  }

  /** What a diagram or sketch's rename or move does to the report's list; nothing for notes, which have their own. */
  private reportFollowing(module: FolderModule, moves: { from: string; to: string }[]) {
    const kind = reportKindOf(module);
    return kind ? (selection: ReportSelection | undefined) => withReportMoves(selection, kind, moves) : undefined;
  }

  /** Renames within the folder, to the slug of `title`. renameFile rather than vault.rename, so Obsidian updates links. */
  async renameItem(module: FolderModule, file: FileEntry, fileName: string, extension: string, noun: string, title: string): Promise<string> {
    const name = renamedFileName(title, extension, noun);
    if (name === baseName(fileName)) return fileName;
    const target = joinPath(folderOf(fileName), name);
    const path = projectPath(this.core.root, `${module}/${target}`);
    if (pathTaken(this.files, path, file.path)) throw new Error(`A ${noun} named ${name} already exists in that folder`);
    await this.files.rename(file.path, path);
    await this.core.touchMeta(this.reportFollowing(module, [{ from: fileName, to: target }]));
    return target;
  }

  /** Moves without renaming. renameFile rather than vault.rename, so Obsidian updates links to the file. */
  async moveItem(module: FolderModule, file: FileEntry, fileName: string, folder: string): Promise<string> {
    this.requireFolder(module, folder);
    if (folderOf(fileName) === folder) return fileName;
    const target = joinPath(folder, baseName(fileName));
    const path = projectPath(this.core.root, `${module}/${target}`);
    if (pathTaken(this.files, path, file.path)) throw new Error(`That folder already has a file named ${file.name}`);
    await this.files.rename(file.path, path);
    await this.core.touchMeta(this.reportFollowing(module, [{ from: fileName, to: target }]));
    return target;
  }
}
