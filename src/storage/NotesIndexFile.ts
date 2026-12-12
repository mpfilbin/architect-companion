import { errorText } from "../domain/errors";
import { NOTES_INDEX, NOTES_INDEX_BODY, linkpathOf, parseNotesIndex, splitFrontmatter, wikilink, type NotesIndex } from "../domain/notes";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { Vault } from "../kernel/ports/Vault";
import { projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";
import { cannotSave } from "./project-format";

/** Characters that end a note's name inside a [[wikilink]]. */
export const CANNOT_BE_LINKED = /[#^[\]|]/;

/** A Markdown note: `.md`, but not an Excalidraw drawing (`*.excalidraw.md`), whose text is compressed scene data. */
export function isNoteFile(file: FileEntry): boolean {
  return file.extension === "md" && !file.name.toLowerCase().endsWith(".excalidraw.md");
}

/**
 * The notes index, the Markdown file whose frontmatter lists the notes linked from outside the project and the notes
 * chosen for the report. Its entries are wikilinks, so they follow a note that Obsidian renames or moves.
 */
export class NotesIndexFile {
  constructor(
    private readonly core: ProjectCore,
    private readonly vault: Vault,
  ) {}

  private get files() {
    return this.core.files;
  }

  /** The index's vault path. */
  get path(): string {
    return projectPath(this.core.root, NOTES_INDEX);
  }

  /**
   * Reads the index. `unreadable` is this read's own verdict, so a caller about to write need not consult the
   * shared `unreadable` set, which an overlapping read may have changed in the meantime.
   */
  async read(): Promise<{ index: NotesIndex; unreadable: boolean }> {
    this.core.problemMap.delete(NOTES_INDEX);
    this.core.unreadable.delete(NOTES_INDEX);
    const file = this.core.file(NOTES_INDEX);
    if (!file) return { index: { linked: [], report: [] }, unreadable: false };
    try {
      const { yaml } = splitFrontmatter(await this.files.readText(file.path));
      return { index: parseNotesIndex(yaml === null ? null : this.vault.yaml.parse(yaml)), unreadable: false };
    } catch (error) {
      this.core.problemMap.set(NOTES_INDEX, `${NOTES_INDEX} could not be read: ${errorText(error)}`);
      this.core.unreadable.add(NOTES_INDEX);
      return { index: { linked: [], report: [] }, unreadable: true };
    }
  }

  /** Applies `mutate` to the index's lists through processFrontMatter, creating the index first if needed. */
  async update(mutate: (index: NotesIndex) => NotesIndex): Promise<void> {
    if ((await this.read()).unreadable) throw new Error(cannotSave(NOTES_INDEX));
    let file = this.core.file(NOTES_INDEX);
    if (!file) {
      await this.core.writeText(NOTES_INDEX, `---\nlinked: []\nreport: []\n---\n${NOTES_INDEX_BODY}`);
      file = this.core.file(NOTES_INDEX);
      if (!file) throw new Error(cannotSave(NOTES_INDEX));
    }
    await this.vault.frontMatter.update(file.path, (frontmatter) => {
      const next = mutate(parseNotesIndex(frontmatter));
      // Keep entries the index doesn't manage (hand-written paths, other values) instead of silently dropping them.
      const unmanaged = (value: unknown): unknown[] =>
        (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter(
          (entry) => typeof entry !== "string" || !linkpathOf(entry),
        );
      frontmatter.linked = [...next.linked, ...unmanaged(frontmatter.linked)];
      frontmatter.report = [...next.report, ...unmanaged(frontmatter.report)];
    });
    await this.core.touchMeta();
  }

  /** The note an entry points at, or null when it points at nothing (or at something that is not a note). */
  resolve(entry: string): FileEntry | null {
    const linkpath = linkpathOf(entry);
    if (!linkpath) return null;
    const path = this.vault.links.resolve(linkpath, this.path);
    const file = path === null ? null : this.files.file(path);
    return file && isNoteFile(file) ? file : null;
  }

  /** True when `entry` points at `key`: the same raw entry, or the same resolved vault path. */
  matches(entry: string, key: string): boolean {
    return entry === key || this.resolve(entry)?.path === key;
  }

  /**
   * The index entry for a note: its full vault path, not the shortest link text, so a note created later with the
   * same name (for example in notes/, next to the index) can't take the link over.
   */
  entryFor(file: FileEntry): string {
    // Obsidian reads # as a heading, ^ as a block, | as an alias in a link, so such a note cannot be named by one.
    if (CANNOT_BE_LINKED.test(file.path)) throw new Error(`"${file.name}" has characters a link cannot hold (# ^ [ ] |); rename it first`);
    return this.entryForPath(file.path);
  }

  private entryForPath(path: string): string {
    return wikilink(path.replace(/\.md$/i, ""));
  }

  /** The report entries of the project notes at these vault paths, read before the notes move or go. */
  async reportEntriesOf(paths: string[]): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    if (paths.length === 0 || !this.core.file(NOTES_INDEX)) return found;
    const { index } = await this.read();
    for (const path of paths) {
      const entries = index.report.filter((entry) => this.matches(entry, path));
      if (entries.length) found.set(path, entries);
    }
    return found;
  }

  /** Points report entries read by `reportEntriesOf` at the notes' new paths (Obsidian may already have, then nothing is stale). */
  async followMovedNotes(moves: { entries: string[]; to: string }[]): Promise<void> {
    if (moves.length === 0) return;
    const next = new Map<string, string>();
    for (const move of moves) for (const entry of move.entries) next.set(entry, this.entryForPath(move.to));
    await this.update((index) => ({ ...index, report: index.report.map((entry) => next.get(entry) ?? entry) }));
  }

  /** Removes report entries of notes that were deleted. */
  dropReportEntries(stale: string[]): Promise<void> {
    return this.update((index) => ({ ...index, report: index.report.filter((entry) => !stale.includes(entry)) }));
  }
}
