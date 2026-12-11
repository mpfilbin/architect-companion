import type { App, TAbstractFile, TFile } from "obsidian";
import { NOT_TRASHED, noSuchPath } from "../../kernel/files";
import type { FileChange, FileEntry, FileSystem } from "../../kernel/ports/FileSystem";

function entry(file: TFile): FileEntry {
  return { path: file.path, name: file.name, basename: file.basename, extension: file.extension, mtime: file.stat.mtime };
}

/** The `FileSystem` port over Obsidian's vault and file manager. */
export class VaultFileSystem implements FileSystem {
  constructor(private readonly app: App) {}

  private existing(path: string): TAbstractFile {
    const found = this.app.vault.getAbstractFileByPath(path);
    if (!found) throw noSuchPath(path);
    return found;
  }

  private existingFile(path: string): TFile {
    const found = this.app.vault.getFileByPath(path);
    if (!found) throw noSuchPath(path);
    return found;
  }

  file(path: string): FileEntry | null {
    const found = this.app.vault.getFileByPath(path);
    return found ? entry(found) : null;
  }

  isFolder(path: string): boolean {
    return this.app.vault.getFolderByPath(path) !== null;
  }

  files(): FileEntry[] {
    return this.app.vault.getFiles().map(entry);
  }

  folders(): string[] {
    return this.app.vault.getAllFolders(false).map((folder) => folder.path);
  }

  async readText(path: string): Promise<string> {
    return this.app.vault.cachedRead(this.existingFile(path));
  }

  async readTextFresh(path: string): Promise<string> {
    return this.app.vault.read(this.existingFile(path));
  }

  async create(path: string, data: string | ArrayBuffer): Promise<FileEntry> {
    return entry(typeof data === "string" ? await this.app.vault.create(path, data) : await this.app.vault.createBinary(path, data));
  }

  async overwrite(path: string, data: string | ArrayBuffer): Promise<void> {
    const file = this.existingFile(path);
    if (typeof data === "string") await this.app.vault.modify(file, data);
    else await this.app.vault.modifyBinary(file, data);
  }

  async update(path: string, change: (text: string) => string): Promise<string> {
    return this.app.vault.process(this.existingFile(path), change);
  }

  async createFolder(path: string): Promise<void> {
    await this.app.vault.createFolder(path);
  }

  async rename(path: string, to: string): Promise<void> {
    await this.app.fileManager.renameFile(this.existing(path), to);
  }

  /**
   * Since Obsidian 1.15.1 `trashFile` resolves to false when it failed, and the file is still there: what a delete
   * does after it (retiring a decision's number, dropping report entries) must not run. Older versions resolve to
   * nothing.
   */
  async trash(path: string): Promise<void> {
    if ((await this.app.fileManager.trashFile(this.existing(path))) === false) throw new Error(NOT_TRASHED);
  }

  watch(listener: (change: FileChange) => void): () => void {
    const vault = this.app.vault;
    const refs = [
      vault.on("create", (file) => listener({ type: "create", path: file.path })),
      vault.on("modify", (file) => listener({ type: "modify", path: file.path })),
      vault.on("delete", (file) => listener({ type: "delete", path: file.path })),
      vault.on("rename", (file, oldPath) => listener({ type: "rename", path: file.path, oldPath })),
    ];
    return () => refs.forEach((ref) => vault.offref(ref));
  }
}

