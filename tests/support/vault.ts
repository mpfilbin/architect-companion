import { ObsidianNotifier } from "../../src/infrastructure/obsidian/ObsidianNotifier";
import { obsidianVault } from "../../src/infrastructure/obsidian/vault";
import type { Notifier } from "../../src/kernel/ports/Notifier";
import type { Vault } from "../../src/kernel/ports/Vault";
import { App, TAbstractFile, TFile, TFolder, normalizePath, parseYaml, stringifyYaml } from "obsidian";

type Handler = (...args: unknown[]) => void;

/** In-memory vault implementing the subset of Vault the plugin uses. */
export class FakeVault {
  private contents = new Map<string, string>();
  private binaries = new Map<string, ArrayBuffer>();
  private files = new Map<string, TFile>();
  private folders = new Map<string, TFolder>([["/", new TFolder("/")]]);
  private handlers = new Map<string, Set<Handler>>();
  private clock = 1;

  getAbstractFileByPath(path: string): TAbstractFile | null {
    const p = normalizePath(path);
    return this.files.get(p) ?? this.folders.get(p) ?? null;
  }
  getFileByPath(path: string): TFile | null {
    return this.files.get(normalizePath(path)) ?? null;
  }
  getFolderByPath(path: string): TFolder | null {
    return this.folders.get(normalizePath(path)) ?? null;
  }
  getFiles(): TFile[] {
    return [...this.files.values()];
  }
  getAllFolders(includeRoot = false): TFolder[] {
    return [...this.folders.values()].filter((folder) => includeRoot || folder.path !== "/");
  }
  /** Paths whose cached read is held at an older text, as Obsidian's can be when a file changed outside it. */
  private staleCache = new Map<string, string>();
  /** From now on `cachedRead` of this file returns what it holds now, whatever is written later; `read` stays true. */
  holdStale(path: string): void {
    this.staleCache.set(normalizePath(path), this.contents.get(normalizePath(path)) ?? "");
  }
  async cachedRead(file: TFile): Promise<string> {
    return this.staleCache.get(file.path) ?? this.contents.get(file.path) ?? "";
  }
  async read(file: TFile): Promise<string> {
    return this.contents.get(file.path) ?? "";
  }
  async create(path: string, data: string): Promise<TFile> {
    const p = normalizePath(path);
    if (this.getAbstractFileByPath(p)) throw new Error("File already exists.");
    const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "/";
    if (!this.folders.has(parent)) throw new Error(`Folder does not exist: ${parent}`);
    const file = new TFile(p);
    file.stat.mtime = this.clock++;
    this.files.set(p, file);
    this.contents.set(p, data);
    this.emit("create", file);
    return file;
  }
  async modify(file: TFile, data: string): Promise<void> {
    if (!this.files.has(file.path)) throw new Error("File does not exist.");
    this.binaries.delete(file.path);
    this.contents.set(file.path, data);
    file.stat.mtime = this.clock++;
    this.emit("modify", file);
  }
  async createBinary(path: string, data: ArrayBuffer): Promise<TFile> {
    const file = await this.create(path, "");
    this.contents.delete(file.path);
    this.binaries.set(file.path, data.slice(0));
    return file;
  }
  async modifyBinary(file: TFile, data: ArrayBuffer): Promise<void> {
    if (!this.files.has(file.path)) throw new Error("File does not exist.");
    this.contents.delete(file.path);
    this.binaries.set(file.path, data.slice(0));
    file.stat.mtime = this.clock++;
    this.emit("modify", file);
  }
  async readBinary(file: TFile): Promise<ArrayBuffer> {
    return (this.binaries.get(file.path) ?? new ArrayBuffer(0)).slice(0);
  }
  /** Test hook: runs inside process() before the current content is read (simulates a concurrent edit). */
  onBeforeProcess: ((file: TFile) => void) | null = null;

  /** Test helper: change content without emitting events (an edit the store hasn't seen yet). */
  poke(path: string, data: string): void {
    this.contents.set(normalizePath(path), data);
  }

  async process(file: TFile, fn: (data: string) => string): Promise<string> {
    this.onBeforeProcess?.(file);
    const next = fn(this.contents.get(file.path) ?? "");
    await this.modify(file, next);
    return next;
  }
  async createFolder(path: string): Promise<TFolder> {
    const p = normalizePath(path);
    if (this.getAbstractFileByPath(p)) throw new Error("Folder already exists.");
    const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "/";
    if (!this.folders.has(parent)) await this.createFolder(parent);
    const folder = new TFolder(p);
    this.folders.set(p, folder);
    this.emit("create", folder);
    return folder;
  }
  async delete(file: TAbstractFile): Promise<void> {
    if (file instanceof TFolder) {
      // A folder takes everything below it along, as Obsidian's trash does.
      const under = (p: string) => p === file.path || p.startsWith(`${file.path}/`);
      for (const key of [...this.files.keys()].filter(under)) await this.delete(this.files.get(key)!);
      for (const key of [...this.folders.keys()].filter((p) => p !== file.path && under(p))) this.folders.delete(key);
      this.folders.delete(file.path);
      this.emit("delete", file);
      return;
    }
    this.files.delete(file.path);
    this.contents.delete(file.path);
    this.binaries.delete(file.path);
    this.emit("delete", file);
  }
  /** Moves a file, mutating the same TFile as Obsidian does. */
  async rename(file: TFile | TFolder, path: string): Promise<void> {
    const to = normalizePath(path);
    const from = file.path;
    if (this.getAbstractFileByPath(to) && to.toLowerCase() !== from.toLowerCase()) throw new Error("Destination file already exists!");
    const parent = to.includes("/") ? to.slice(0, to.lastIndexOf("/")) : "/";
    if (!this.folders.has(parent)) throw new Error(`Folder does not exist: ${parent}`);
    if (file instanceof TFolder) {
      // A folder takes everything below it along, as Obsidian does.
      const under = (p: string) => p === from || p.startsWith(`${from}/`);
      const moved = (p: string) => `${to}${p.slice(from.length)}`;
      for (const [key, folder] of [...this.folders]) {
        if (!under(key)) continue;
        this.folders.delete(key);
        const next = moved(key);
        const renamed = new TFolder(next);
        Object.assign(folder, { path: next, name: renamed.name });
        this.folders.set(next, folder);
      }
      for (const [key, entry] of [...this.files]) {
        if (!under(key)) continue;
        const next = moved(key);
        for (const map of [this.contents, this.binaries] as Map<string, unknown>[]) {
          if (!map.has(key)) continue;
          map.set(next, map.get(key));
          map.delete(key);
        }
        this.files.delete(key);
        const renamed = new TFile(next);
        Object.assign(entry, { path: next, name: renamed.name, basename: renamed.basename, extension: renamed.extension });
        this.files.set(next, entry);
        this.emit("rename", entry, key);
      }
      this.emit("rename", file, from);
      return;
    }
    for (const map of [this.files, this.contents, this.binaries] as Map<string, unknown>[]) {
      if (!map.has(from)) continue;
      map.set(to, map.get(from));
      map.delete(from);
    }
    const renamed = new TFile(to);
    Object.assign(file, { path: to, name: renamed.name, basename: renamed.basename, extension: renamed.extension });
    this.emit("rename", file, from);
  }
  on(name: string, cb: Handler): { name: string; cb: Handler } {
    if (!this.handlers.has(name)) this.handlers.set(name, new Set());
    this.handlers.get(name)!.add(cb);
    return { name, cb };
  }
  offref(ref: { name: string; cb: Handler }): void {
    this.handlers.get(ref.name)?.delete(ref.cb);
  }
  listenerCount(): number {
    return [...this.handlers.values()].reduce((sum, set) => sum + set.size, 0);
  }
  emit(name: string, ...args: unknown[]): void {
    for (const cb of this.handlers.get(name) ?? []) cb(...args);
  }
  /** Test helper: write a file, creating parent folders. */
  async seed(path: string, data: string): Promise<TFile> {
    const p = normalizePath(path);
    const parent = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "/";
    if (!this.folders.has(parent)) await this.createFolder(parent);
    const existing = this.getFileByPath(p);
    if (existing) {
      await this.modify(existing, data);
      return existing;
    }
    return this.create(p, data);
  }
  /** Test helper: raw binary content. */
  binary(path: string): ArrayBuffer | undefined {
    return this.binaries.get(normalizePath(path));
  }
  /** Test helper: raw content. */
  text(path: string): string | undefined {
    return this.contents.get(normalizePath(path));
  }
}

/**
 * A fake Obsidian app over an in-memory vault. `ports` and `notifier` are the real Obsidian adapters over it, for tests of code that
 * still needs the whole vault (ProjectStore until Phase 3 of the ports-and-adapters migration splits it).
 */
export function makeApp(): { app: App & { vault: FakeVault }; vault: FakeVault; workspace: any; ports: Vault; notifier: Notifier } {
  const vault = new FakeVault();
  const app = new App() as App & { vault: FakeVault };
  app.vault = vault;
  app.fileManager = {
    // Like Obsidian 1.15.1 and later: true once the file is in the trash.
    trashFile: async (file: TAbstractFile) => {
      await vault.delete(file);
      return true;
    },
    renameFile: async (file: TFile, path: string) => vault.rename(file, path),
    /** Like Obsidian's: parse the frontmatter, let fn mutate it, write it back above the unchanged body. */
    processFrontMatter: async (file: TFile, fn: (frontmatter: Record<string, unknown>) => void) => {
      await vault.process(file, (text) => {
        const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
        const data = (match ? (parseYaml(match[1]) as Record<string, unknown> | null) : null) ?? {};
        fn(data);
        const body = match ? text.slice(match[0].length) : text;
        return `---\n${stringifyYaml(data)}---\n${body}`;
      });
    },
  };
  /** Link resolution like Obsidian's for the cases the plugin uses: exact path (with or without .md), then unique basename. */
  app.metadataCache = {
    getFirstLinkpathDest(linkpath: string, _sourcePath: string): TFile | null {
      const exact = vault.getFileByPath(linkpath) ?? vault.getFileByPath(`${linkpath}.md`);
      if (exact) return exact;
      const name = linkpath.split("/").pop() ?? linkpath;
      return vault.getFiles().find((file) => file.basename === name || file.name === name) ?? null;
    },
    fileToLinktext(file: TFile, _sourcePath: string, omitMdExtension = true): string {
      const strip = omitMdExtension && file.extension === "md";
      const unique = vault.getFiles().filter((other) => other.basename === file.basename).length === 1;
      if (unique) return strip ? file.basename : file.name;
      return strip ? file.path.slice(0, -3) : file.path;
    },
  };
  const workspace: any = {
    leaves: [] as unknown[],
    activeView: null as unknown,
    /** Leaves a test puts in the workspace, each `{ viewType, view }`: what getLeavesOfType finds. */
    typedLeaves: [] as { viewType: string }[],
    getLeavesOfType: (type: string) => workspace.typedLeaves.filter((leaf: { viewType: string }) => leaf.viewType === type),
    /** The active view when it is of the type asked for, as Obsidian's is (null for another kind of view). */
    getActiveViewOfType: (ctor: new (...args: never[]) => unknown) => (workspace.activeView instanceof ctor ? workspace.activeView : null),
    getLeaf: () => {
      const leaf = { viewState: null as unknown, setViewState: async (s: unknown) => { leaf.viewState = s; }, openFile: async (f: TFile) => { leaf.viewState = { file: f.path }; } };
      workspace.leaves.push(leaf);
      return leaf;
    },
    revealLeaf: async () => {},
    requestSaveLayout: () => {},
    handlers: new Map<string, Set<(...args: unknown[]) => void>>(),
    on(name: string, cb: (...args: unknown[]) => void) {
      if (!workspace.handlers.has(name)) workspace.handlers.set(name, new Set());
      workspace.handlers.get(name)!.add(cb);
      return { name, cb };
    },
    offref(ref: { name: string; cb: (...args: unknown[]) => void }) {
      workspace.handlers.get(ref.name)?.delete(ref.cb);
    },
    trigger(name: string, ...args: unknown[]) {
      for (const cb of workspace.handlers.get(name) ?? []) cb(...args);
    },
  };
  app.workspace = workspace;
  return { app, vault, workspace, ports: obsidianVault(app), notifier: new ObsidianNotifier() };
}

/** Writes a minimal app-format project. */
export async function seedProject(vault: FakeVault, root: string, name = "Payments"): Promise<void> {
  await vault.seed(`${root}/architect.json`, `${JSON.stringify({ schemaVersion: 1, name, description: "", created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" }, null, 2)}\n`);
  await vault.createFolder(`${root}/decisions`);
}
