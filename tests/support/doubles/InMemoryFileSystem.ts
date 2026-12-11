import { NOT_TRASHED, noSuchPath } from "../../../src/kernel/files";
import { normalizePath } from "../../../src/kernel/normalize-path";
import type { FileChange, FileEntry, FileSystem } from "../../../src/kernel/ports/FileSystem";

interface Stored {
  data: string | ArrayBuffer;
  mtime: number;
}

function parentOf(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/";
}

function entry(path: string, mtime: number): FileEntry {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return { path, name, basename: dot > 0 ? name.slice(0, dot) : name, extension: dot > 0 ? name.slice(dot + 1) : "", mtime };
}

/**
 * A `FileSystem` held in memory, for tests of code that depends on the port. It passes the same contract as the vault
 * adapter (tests/contract/file-system.ts). Reads are never stale, and renames update no links.
 */
export class InMemoryFileSystem implements FileSystem {
  private readonly stored = new Map<string, Stored>();
  private readonly folderSet = new Set<string>();
  private readonly listeners = new Set<(change: FileChange) => void>();
  private clock = 1;
  /** Set to false to make `trash` refuse, as Obsidian's can. */
  trashWorks = true;

  /** Test helper: writes a file, creating its folders, and tells watchers as a real write would. */
  seed(path: string, data: string | ArrayBuffer): this {
    const target = normalizePath(path);
    this.addFolders(parentOf(target));
    const existed = this.stored.has(target);
    this.stored.set(target, { data, mtime: this.clock++ });
    this.emit({ type: existed ? "modify" : "create", path: target });
    return this;
  }

  /** Test helper: the text of a file, or undefined. */
  text(path: string): string | undefined {
    const found = this.stored.get(normalizePath(path));
    return typeof found?.data === "string" ? found.data : undefined;
  }

  /** How many watchers are listening. */
  watcherCount(): number {
    return this.listeners.size;
  }

  private addFolders(path: string): void {
    for (let folder = path; folder !== "/" && !this.folderSet.has(folder); folder = parentOf(folder)) {
      this.folderSet.add(folder);
      this.emit({ type: "create", path: folder });
    }
  }

  private emit(change: FileChange): void {
    for (const listener of this.listeners) listener(change);
  }

  private existing(path: string): Stored {
    const found = this.stored.get(normalizePath(path));
    if (!found) throw noSuchPath(path);
    return found;
  }

  file(path: string): FileEntry | null {
    const target = normalizePath(path);
    const found = this.stored.get(target);
    return found ? entry(target, found.mtime) : null;
  }

  isFolder(path: string): boolean {
    return this.folderSet.has(normalizePath(path));
  }

  files(): FileEntry[] {
    return [...this.stored].map(([path, { mtime }]) => entry(path, mtime));
  }

  folders(): string[] {
    return [...this.folderSet];
  }

  async readText(path: string): Promise<string> {
    const { data } = this.existing(path);
    return typeof data === "string" ? data : new TextDecoder().decode(data);
  }

  readTextFresh(path: string): Promise<string> {
    return this.readText(path);
  }

  private taken(path: string): boolean {
    return this.stored.has(path) || this.folderSet.has(path) || path === "/";
  }

  async create(path: string, data: string | ArrayBuffer): Promise<FileEntry> {
    const target = normalizePath(path);
    if (this.taken(target)) throw new Error("File already exists.");
    if (parentOf(target) !== "/" && !this.folderSet.has(parentOf(target))) throw new Error(`Folder does not exist: ${parentOf(target)}`);
    const mtime = this.clock++;
    this.stored.set(target, { data, mtime });
    this.emit({ type: "create", path: target });
    return entry(target, mtime);
  }

  async overwrite(path: string, data: string | ArrayBuffer): Promise<void> {
    const found = this.existing(path);
    found.data = data;
    found.mtime = this.clock++;
    this.emit({ type: "modify", path: normalizePath(path) });
  }

  async update(path: string, change: (text: string) => string): Promise<string> {
    const next = change(await this.readText(path));
    await this.overwrite(path, next);
    return next;
  }

  async createFolder(path: string): Promise<void> {
    const target = normalizePath(path);
    if (this.taken(target)) throw new Error("Folder already exists.");
    this.addFolders(target);
  }

  async rename(path: string, to: string): Promise<void> {
    const from = normalizePath(path);
    const target = normalizePath(to);
    if (!this.taken(from) || from === "/") throw noSuchPath(path);
    if (this.taken(target) && target.toLowerCase() !== from.toLowerCase()) throw new Error("Destination file already exists!");
    if (parentOf(target) !== "/" && !this.folderSet.has(parentOf(target))) throw new Error(`Folder does not exist: ${parentOf(target)}`);
    const under = (key: string) => key === from || key.startsWith(`${from}/`);
    const moved = (key: string) => `${target}${key.slice(from.length)}`;
    for (const folder of [...this.folderSet].filter(under)) {
      this.folderSet.delete(folder);
      this.folderSet.add(moved(folder));
    }
    for (const [key, value] of [...this.stored].filter(([key]) => under(key))) {
      this.stored.delete(key);
      this.stored.set(moved(key), value);
      this.emit({ type: "rename", path: moved(key), oldPath: key });
    }
    if (this.folderSet.has(target)) this.emit({ type: "rename", path: target, oldPath: from });
  }

  async trash(path: string): Promise<void> {
    const target = normalizePath(path);
    if (!this.taken(target) || target === "/") throw noSuchPath(path);
    if (!this.trashWorks) throw new Error(NOT_TRASHED);
    const wasFolder = this.folderSet.has(target);
    const under = (key: string) => key === target || key.startsWith(`${target}/`);
    for (const key of [...this.stored.keys()].filter(under)) {
      this.stored.delete(key);
      this.emit({ type: "delete", path: key });
    }
    for (const folder of [...this.folderSet].filter(under)) this.folderSet.delete(folder);
    if (wasFolder) this.emit({ type: "delete", path: target });
  }

  watch(listener: (change: FileChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
