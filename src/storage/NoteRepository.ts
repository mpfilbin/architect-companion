import { today } from "../domain/adr";
import { folderOf, joinPath } from "../domain/folders";
import {
  NOTES_FOLDER,
  NOTES_INDEX,
  linkpathOf,
  noteContent,
  noteFileName,
  sortNotes,
  type MissingNote,
  type NoteInfo,
} from "../domain/notes";
import { normalizePath } from "../kernel/normalize-path";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { Vault } from "../kernel/ports/Vault";
import type { FolderCatalog } from "./FolderCatalog";
import type { NoteFiles } from "./NoteFiles";
import { CANNOT_BE_LINKED, isNoteFile, type NotesIndexFile } from "./NotesIndexFile";
import { pathTaken } from "./path-taken";
import { projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";

const NOTE_GONE = "That note no longer exists";

/** The notes: the project's own, under notes/, and the ones linked in from the rest of the vault. */
export class NoteRepository {
  constructor(
    private readonly core: ProjectCore,
    private readonly vault: Vault,
    private readonly noteFiles: NoteFiles,
    private readonly noteIndex: NotesIndexFile,
    private readonly folders: FolderCatalog,
  ) {}

  private readonly stringifyYaml = (value: unknown): string => this.vault.yaml.stringify(value);

  private info(file: FileEntry, source: NoteInfo["source"], reportPaths: Set<string>): NoteInfo {
    const notesPrefix = `${projectPath(this.core.root, NOTES_FOLDER)}/`;
    const parent = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    const folder = source === "project" ? (parent + "/").slice(notesPrefix.length).replace(/\/$/, "") : parent;
    return { path: file.path, title: file.basename, folder, updatedAt: file.mtime, source, inReport: reportPaths.has(file.path) };
  }

  /** Resolved linked notes as of the last listNotes() call. noteFile() and linkCandidates() read it synchronously. */
  private lastLinked: FileEntry[] = [];

  async list(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }> {
    const { index } = await this.noteIndex.read();
    const reportPaths = new Set(index.report.map((entry) => this.noteIndex.resolve(entry)?.path).filter((p): p is string => !!p));
    const project = this.noteFiles.list().map((file) => this.info(file, "project", reportPaths));
    const seen = new Set(project.map((note) => note.path));
    const linked: NoteInfo[] = [];
    const linkedFiles: FileEntry[] = [];
    const missing: MissingNote[] = [];
    const unresolvedReport = index.report.filter((entry) => !this.noteIndex.resolve(entry));
    const isMissing = (entry: string) => missing.some((note) => note.entry === entry || note.linkpath === linkpathOf(entry));
    for (const entry of index.linked) {
      const file = this.noteIndex.resolve(entry);
      if (!file) {
        if (isMissing(entry)) continue;
        const linkpath = linkpathOf(entry);
        const inReport = unresolvedReport.some((other) => other === entry || linkpathOf(other) === linkpath);
        missing.push({ entry, linkpath, inReport });
      } else if (!seen.has(file.path)) {
        seen.add(file.path);
        linked.push(this.info(file, "linked", reportPaths));
        linkedFiles.push(file);
      }
    }
    // A report entry whose note was deleted or renamed outside the plugin still prints "Missing note" in every
    // report, so it is listed too, to be removed (unlinkNote filters both lists).
    for (const entry of unresolvedReport) {
      if (!isMissing(entry)) missing.push({ entry, linkpath: linkpathOf(entry), inReport: true });
    }
    this.lastLinked = linkedFiles;
    return { notes: [...sortNotes(project), ...sortNotes(linked)], missing };
  }

  /** The note's file, only if it is a project note or a linked note (as of the last listNotes()). */
  noteFile(path: string): FileEntry | null {
    const file = this.core.files.file(path);
    if (!file || !isNoteFile(file)) return null;
    if (this.noteFiles.isProjectNote(file)) return file;
    return this.lastLinked.some((linked) => linked.path === path) ? file : null;
  }

  async read(path: string): Promise<string> {
    // Checked against this call's own listing, not the shared lastLinked cache an overlapping listing may replace.
    const { notes } = await this.list();
    const file = notes.some((note) => note.path === path) ? this.core.files.file(path) : null;
    if (!file || !isNoteFile(file)) throw new Error(NOTE_GONE);
    return this.core.files.readText(file.path);
  }

  /** Creates a note in `folder` under notes/ ("" for the top level). */
  create(title: string, templateId: string, folder = ""): Promise<NoteInfo> {
    return this.core.serialize(async () => {
      this.folders.requireFolder("notes", folder);
      const directory = folder ? `${NOTES_FOLDER}/${folder}` : NOTES_FOLDER;
      // The index's own name counts as taken even before the index exists (case-insensitively, as on macOS/Windows).
      const taken = (candidate: string) =>
        `${directory}/${candidate}`.toLowerCase() === NOTES_INDEX.toLowerCase() || pathTaken(this.core.files, projectPath(this.core.root, `${directory}/${candidate}`));
      const name = noteFileName(title, taken);
      await this.core.writeText(`${directory}/${name}`, noteContent(templateId, title, today(), this.stringifyYaml));
      await this.core.touchMeta();
      const file = this.core.file(`${directory}/${name}`);
      if (!file) throw new Error(NOTE_GONE);
      return this.info(file, "project", new Set());
    });
  }

  /**
   * Renames a project note from its new title, keeping its folder, and returns its new vault path. A report entry
   * for it follows.
   */
  rename(path: string, title: string): Promise<string> {
    return this.core.serialize(async () => {
      const file = this.projectNote(path);
      const name = noteFileName(title, () => false);
      if (name === file.name) return path;
      const target = joinPath(folderOf(file.path), name);
      if (target.toLowerCase() === this.noteIndex.path.toLowerCase() || pathTaken(this.core.files, target, file.path)) {
        throw new Error(`A note named ${name} already exists in that folder`);
      }
      return this.relocateNote(file, target);
    });
  }

  /** Moves a project note into `folder` under notes/ ("" for the top level) and returns its new vault path. */
  move(path: string, folder: string): Promise<string> {
    return this.core.serialize(async () => {
      const file = this.projectNote(path);
      this.folders.requireFolder("notes", folder);
      const target = `${projectPath(this.core.root, folder ? `${NOTES_FOLDER}/${folder}` : NOTES_FOLDER)}/${file.name}`;
      if (target === file.path) return path;
      if (target.toLowerCase() === this.noteIndex.path.toLowerCase() || pathTaken(this.core.files, target, file.path)) {
        throw new Error(`That folder already has a file named ${file.name}`);
      }
      return this.relocateNote(file, target);
    });
  }

  private projectNote(path: string): FileEntry {
    const file = this.core.files.file(path);
    if (!file || !this.noteFiles.isProjectNote(file)) throw new Error(NOTE_GONE);
    return file;
  }

  /** renameFile rather than vault.rename, so Obsidian updates links to the note; its report entry is pointed at the new path too. */
  private async relocateNote(file: FileEntry, target: string): Promise<string> {
    const from = file.path;
    const before = await this.noteIndex.reportEntriesOf([from]);
    await this.core.files.rename(file.path, target);
    await this.noteIndex.followMovedNotes([...before.values()].map((entries) => ({ entries, to: target })));
    await this.core.touchMeta();
    return target;
  }

  delete(path: string): Promise<void> {
    return this.core.serialize(async () => {
      const file = this.core.files.file(path);
      if (!file || !this.noteFiles.isProjectNote(file)) throw new Error(NOTE_GONE);
      // Read the report entries before trashing: once the file is gone, its wikilink no longer resolves to `path`.
      const index = this.core.file(NOTES_INDEX) ? (await this.noteIndex.read()).index : null;
      const stale = index ? index.report.filter((entry) => this.noteIndex.matches(entry, path)) : [];
      await this.core.files.trash(file.path);
      if (stale.length) {
        await this.noteIndex.update((current) => ({ ...current, report: current.report.filter((entry) => !stale.includes(entry)) }));
      } else {
        await this.core.touchMeta();
      }
    });
  }

  link(path: string): Promise<void> {
    return this.core.serialize(async () => {
      // Refuse paths inside the project before looking the file up, so the reason is the same whether or not it exists.
      if (normalizePath(path).startsWith(`${this.core.root}/`)) throw new Error("Choose a note outside this project");
      const file = this.core.files.file(path);
      if (!file || !isNoteFile(file)) throw new Error(NOTE_GONE);
      const entry = this.noteIndex.entryFor(file);
      await this.noteIndex.update((index) =>
        index.linked.some((existing) => this.noteIndex.matches(existing, file.path)) ? index : { ...index, linked: [...index.linked, entry] },
      );
      await this.list();
    });
  }

  unlink(key: string): Promise<void> {
    return this.core.serialize(async () => {
      await this.noteIndex.update((index) => ({
        linked: index.linked.filter((entry) => !this.noteIndex.matches(entry, key)),
        report: index.report.filter((entry) => !this.noteIndex.matches(entry, key)),
      }));
      await this.list();
    });
  }

  setInReport(key: string, include: boolean): Promise<void> {
    return this.core.serialize(async () => {
      // Only a project note or a linked note can be put in the report, not any file of the vault.
      const file = this.noteFile(key);
      await this.noteIndex.update((index) => {
        const without = index.report.filter((entry) => !this.noteIndex.matches(entry, key));
        if (!include) return { ...index, report: without };
        if (!file) throw new Error(NOTE_GONE);
        const entry = this.noteIndex.entryFor(file);
        return { ...index, report: [...without, entry] };
      });
    });
  }

  linkCandidates(): FileEntry[] {
    const linked = new Set(this.lastLinked.map((file) => file.path));
    return this.core.files
      .files()
      .filter((file) => isNoteFile(file) && !file.path.startsWith(`${this.core.root}/`) && !linked.has(file.path) && !CANNOT_BE_LINKED.test(file.path))
      .sort((a, b) => a.path.localeCompare(b.path));
  }
}
