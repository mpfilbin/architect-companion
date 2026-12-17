import { parseJsonText } from "../domain/json-text";
import { errorText } from "../domain/errors";
import { isValidFolderPath, folderOf } from "../domain/folders";
import { keepUnknownFields } from "../domain/preserve";
import { normalizeMeta } from "../domain/normalize";
import type { ProjectMeta, ReportSelection } from "../domain/types";
import type { FolderModule } from "../project/ports/ProjectData";
import type { FileEntry, FileSystem } from "../kernel/ports/FileSystem";
import { PROJECT_FILES, projectPath } from "./paths";
import { NEWER_FORMAT, NOT_A_PROJECT, cannotSave, ensureFolder, isNewerFormat, json, parsedOr, shapeProblem, withoutRetired } from "./project-format";

export type { FolderModule };

export interface StoreProblem {
  file: string;
  message: string;
}

/**
 * What every part of a project's storage shares: where the project is, the queue that keeps writes from racing,
 * which files could not be read, and the guarded reads and writes of its JSON documents and architect.json.
 */
export class ProjectCore {
  readonly problemMap = new Map<string, string>();
  readonly unreadable = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly files: FileSystem,
    readonly root: string,
  ) {}

  problems(): StoreProblem[] {
    return [...this.problemMap.entries()].map(([file, message]) => ({ file, message }));
  }

  async readMeta(): Promise<ProjectMeta> {
    const file = this.file(PROJECT_FILES.meta);
    if (!file) throw new Error(NOT_A_PROJECT);
    let value: unknown;
    try {
      value = parseJsonText(await this.files.readText(file.path));
      this.unreadable.delete(PROJECT_FILES.meta);
    } catch (error) {
      this.unreadable.add(PROJECT_FILES.meta);
      throw new Error(`${PROJECT_FILES.meta} could not be read: ${errorText(error)}`);
    }
    return normalizeMeta(value, this.root);
  }

  /** Runs mutating operations one at a time, so overlapping saves can't race (e.g. both picking the same ADR number). */
  serialize<T>(work: () => Promise<T>): Promise<T> {
    // A project folder renamed or deleted under an open tab must not be recreated by a late save.
    const guarded = () => {
      if (!this.file(PROJECT_FILES.meta)) return Promise.reject(new Error(NOT_A_PROJECT));
      return work();
    };
    const next = this.queue.then(guarded, guarded);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Whether a file or folder has this vault path. */
  exists(path: string): boolean {
    return this.files.file(path) !== null || this.files.isFolder(path);
  }

  file(relative: string): FileEntry | null {
    return this.files.file(projectPath(this.root, relative));
  }

  list(folder: string, extensions: string[]): FileEntry[] {
    const prefix = `${projectPath(this.root, folder)}/`;
    return this.files
      .files()
      .filter((file) => {
        if (!file.path.startsWith(prefix)) return false;
        const rest = file.path.slice(prefix.length);
        return !rest.includes("/") && !file.name.startsWith(".") && extensions.some((ext) => file.name.endsWith(ext));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  pathUnder(module: FolderModule, file: FileEntry): string {
    return file.path.slice(projectPath(this.root, module).length + 1);
  }

  /** A module's files at any depth, leaving out exports and anything in a dot folder. */
  listTree(module: FolderModule, extensions: string[]): FileEntry[] {
    const prefix = `${projectPath(this.root, module)}/`;
    return this.files
      .files()
      .filter((file) => {
        if (!file.path.startsWith(prefix) || file.name.startsWith(".")) return false;
        return isValidFolderPath(folderOf(file.path.slice(prefix.length))) && extensions.some((ext) => file.name.endsWith(ext));
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async readJson<T>(relative: string, normalize: (value: unknown) => T): Promise<T> {
    this.problemMap.delete(relative);
    this.unreadable.delete(relative);
    const file = this.file(relative);
    if (!file) return normalize(null);
    try {
      const parsed: unknown = parseJsonText(await this.files.readText(file.path));
      const normalized = normalize(parsed);
      const problem = shapeProblem(relative, parsed, normalized);
      if (problem) {
        this.problemMap.set(relative, `${relative} could not be read: ${problem}`);
        this.unreadable.add(relative);
      }
      return normalized;
    } catch (error) {
      this.problemMap.set(relative, `${relative} could not be read: ${errorText(error)}`);
      this.unreadable.add(relative);
      return normalize(null);
    }
  }

  /**
   * Re-reads `relative` inside vault.process, applies `mutate` to the normalized document and writes it back,
   * so items edited on disk since the last load are preserved. Refuses files that don't parse, and files
   * whose entries the normalizer would drop (saving would delete them).
   */
  async updateDoc<T>(relative: string, normalize: (value: unknown) => T, mutate: (doc: T) => T): Promise<T> {
    if (this.unreadable.has(relative)) throw new Error(cannotSave(relative));
    await this.assertKnownFormat();
    const existing = this.file(relative);
    let result: T | undefined;
    if (!existing) {
      result = mutate(normalize(null));
      await this.writeText(relative, json(result));
    } else {
      await this.files.update(existing.path, (data) => {
        let parsed: unknown;
        try {
          parsed = parseJsonText(data);
        } catch {
          this.unreadable.add(relative);
          throw new Error(cannotSave(relative));
        }
        const normalized = normalize(parsed);
        const problem = shapeProblem(relative, parsed, normalized);
        if (problem) {
          this.unreadable.add(relative);
          this.problemMap.set(relative, `${relative} could not be read: ${problem}`);
          throw new Error(cannotSave(relative));
        }
        result = mutate(normalized);
        return json(keepUnknownFields(withoutRetired(relative, parsed), result));
      });
    }
    await this.touchMeta();
    return result as T;
  }

  /** Refuses to edit a project a newer format wrote: this version may not understand what it would be changing. */
  async assertKnownFormat(): Promise<void> {
    const file = this.file(PROJECT_FILES.meta);
    if (file && isNewerFormat(parsedOr(await this.files.readText(file.path), null))) throw new Error(NEWER_FORMAT);
  }

  /** Ids of items that were deleted (see `ProjectMeta.retiredIds`). */
  async retiredIds(): Promise<Set<string>> {
    try {
      return new Set((await this.readMeta()).retiredIds);
    } catch {
      // An unreadable architect.json is reported on load; numbering falls back to the items that exist.
      return new Set();
    }
  }

  /** Remembers that `id` belonged to an item that is gone, best-effort like touchMeta: the delete has happened. */
  async retire(id: string): Promise<void> {
    try {
      await this.changeMeta((meta) => (meta.retiredIds.includes(id) ? meta : { ...meta, retiredIds: [...meta.retiredIds, id] }));
    } catch {
      // architect.json is unreadable or couldn't be written; the next load reports it.
    }
  }

  /**
   * Stamps the project with at least this format version, so an older version opens it read-only. Fails the save if it
   * cannot. Returns the version it was before when this raised it, or null when it was already enough.
   */
  async requireFormat(version: number): Promise<number | null> {
    let before: number | null = null;
    await this.changeMeta((meta) => {
      if (meta.schemaVersion >= version) return meta;
      before = meta.schemaVersion;
      return { ...meta, schemaVersion: version };
    });
    return before;
  }

  /**
   * Changes architect.json from the text on disk, read inside `vault.process`, never from a cached read (which can be
   * older than the file when it was changed outside Obsidian: a stale copy would write an old name or format back).
   * Fields this version does not know are kept. Refuses a file that doesn't parse, or one a newer version stamped.
   */
  async changeMeta(change: (current: ProjectMeta) => ProjectMeta): Promise<ProjectMeta> {
    if (this.unreadable.has(PROJECT_FILES.meta)) {
      throw new Error(cannotSave(PROJECT_FILES.meta));
    }
    const file = this.file(PROJECT_FILES.meta);
    if (!file) throw new Error(NOT_A_PROJECT);
    let result!: ProjectMeta;
    await this.files.update(file.path, (data) => {
      let onDisk: unknown;
      try {
        onDisk = parseJsonText(data);
      } catch {
        this.unreadable.add(PROJECT_FILES.meta);
        throw new Error(cannotSave(PROJECT_FILES.meta));
      }
      if (isNewerFormat(onDisk)) throw new Error(NEWER_FORMAT);
      const current = normalizeMeta(onDisk, this.root);
      result = change(current);
      if (result === current) return data;
      // Nothing is written for a project that has never deleted a numbered item.
      const { retiredIds, ...rest } = result;
      return json(keepUnknownFields(onDisk, retiredIds.length > 0 ? result : rest));
    });
    return result;
  }

  async writeText(relative: string, text: string): Promise<void> {
    const path = projectPath(this.root, relative);
    const existing = this.files.file(path);
    if (existing) {
      await this.files.update(existing.path, () => text);
      return;
    }
    const parent = path.slice(0, path.lastIndexOf("/"));
    await ensureFolder(this.files, parent);
    await this.files.create(path, text);
  }

  /**
   * Best-effort: bumps architect.json's `updated` after a data write. A failure here must not fail the save,
   * since the data is already on disk and a retry would write it again (e.g. a duplicate new item).
   */
  /** Stamps the project as changed; `report` also updates the diagrams and sketches chosen for the report. */
  async touchMeta(report?: (selection: ReportSelection | undefined) => ReportSelection | undefined): Promise<void> {
    try {
      await this.changeMeta((meta) => {
        const next: ProjectMeta = { ...meta, updated: new Date().toISOString() };
        const selection = report?.(meta.report);
        if (report) {
          if (selection) next.report = selection;
          else delete next.report;
        }
        return next;
      });
    } catch {
      // architect.json is unreadable or couldn't be written; the next load reports it.
    }
  }
}
