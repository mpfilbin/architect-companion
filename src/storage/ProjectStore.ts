import { today } from "../domain/adr";
import { normalizePath } from "../kernel/normalize-path";
import type { FileEntry, FileSystem } from "../kernel/ports/FileSystem";
import type { Vault } from "../kernel/ports/Vault";
import { pathTaken } from "./path-taken";
import { ArchitectureRepository } from "./ArchitectureRepository";
import { CollectionRepository } from "./CollectionRepository";
import * as collections from "./collections";
import { DecisionRepository } from "./DecisionRepository";
import { DiagramRepository } from "./DiagramRepository";
import { FolderCatalog } from "./FolderCatalog";
import { SketchRepository } from "./SketchRepository";
import { DocumentRepository } from "./DocumentRepository";
import { QualityRepository } from "./QualityRepository";
import { ProjectCore, type FolderModule, type StoreProblem } from "./ProjectCore";
import { NEWER_FORMAT, NOT_A_PROJECT, cannotSave, ensureFolder, json } from "./project-format";

export { NEWER_FORMAT, NOT_A_PROJECT };
export type { FolderModule, StoreProblem };
import {
  type DiagramDoc,
  type DiagramInfo,
} from "../domain/diagrams";
import { errorText } from "../domain/errors";
import { folderOf, isUnder, joinPath } from "../domain/folders";
import {
  NOTES_FOLDER,
  NOTES_INDEX,
  NOTES_INDEX_BODY,
  linkpathOf,
  noteContent,
  noteFileName,
  parseNotesIndex,
  sortNotes,
  splitFrontmatter,
  wikilink,
  type MissingNote,
  type NoteInfo,
  type NotesIndex,
} from "../domain/notes";
import {
  type SketchDoc,
  type SketchInfo,
} from "../domain/sketches";
import {
  normalizeArchitecture,
  normalizePrinciples,
  normalizeChangeRequests,
  normalizeReviews,
  normalizeRoadmap,
  normalizeStakeholders,
  normalizeVision,
  normalizeQuality,
  normalizeRequirements,
  normalizeRisks,
} from "../domain/normalize";
import { slugify } from "../domain/slug";
import { inReport, withReportChoice, type ReportKind } from "../domain/report-inclusion";
import {
  BASE_SCHEMA_VERSION,
  SCHEMA_VERSION,
  type Adr,
  type ArchitectureDoc,
  type ArchitectureRisk,
  type BuildingBlock,
  type Principle,
  type PrinciplesDoc,
  type ComplianceReview,
  type ReviewsDoc,
  type ChangeRequest,
  type ChangeRequestsDoc,
  type RoadmapDoc,
  type Stakeholder,
  type StakeholdersDoc,
  type Transition,
  type WorkPackage,
  type VisionDoc,
  type ProjectMeta,
  type ProjectSnapshot,
  type QualityItem,
  type Requirement,
  type RequirementsDoc,
  type RisksDoc,
  type TradeoffNote,
} from "../domain/types";
import {
  PROJECT_FILES,
  PROJECT_FOLDERS,
  assertProjectRoot,
  projectPath,
} from "./paths";

const NOTE_GONE = "That note no longer exists";
/** Below these, exports mirror the folders of the diagram or sketch they came from. */
const EXPORT_ROOTS = ["diagrams/exports/", "report-assets/", "sketches/exports/"];
const EXPORT_FILES = new Set(["Architecture report.md", "Architecture report.pdf"]);

function isAllowedExport(relative: string): boolean {
  if (EXPORT_FILES.has(relative)) return true;
  const root = EXPORT_ROOTS.find((candidate) => relative.startsWith(candidate));
  if (!root) return false;
  return relative
    .slice(root.length)
    .split("/")
    .every((segment) => segment !== "" && !segment.startsWith(".") && !segment.includes("\\"));
}


/** Characters that end a note's name inside a [[wikilink]]. */
const CANNOT_BE_LINKED = /[#^[\]|]/;



/** Reads and writes one project folder through the vault API (the app's project-store.ts). */
export class ProjectStore {
  readonly root: string;
  readonly core: ProjectCore;
  private readonly principles: CollectionRepository<PrinciplesDoc, Principle>;
  private readonly requirements: CollectionRepository<RequirementsDoc, Requirement>;
  private readonly risks: CollectionRepository<RisksDoc, ArchitectureRisk>;
  private readonly stakeholders: CollectionRepository<StakeholdersDoc, Stakeholder>;
  private readonly reviews: CollectionRepository<ReviewsDoc, ComplianceReview>;
  private readonly changeRequests: CollectionRepository<ChangeRequestsDoc, ChangeRequest>;
  private readonly workPackages: CollectionRepository<RoadmapDoc, WorkPackage>;
  private readonly transitions: CollectionRepository<RoadmapDoc, Transition>;
  private readonly quality: QualityRepository;
  private readonly decisions: DecisionRepository;
  private readonly folders: FolderCatalog;
  private readonly diagrams: DiagramRepository;
  private readonly sketches: SketchRepository;
  private readonly vision: DocumentRepository<VisionDoc>;
  private readonly architecture: ArchitectureRepository;
  private readonly files: FileSystem;
  private readonly parseYaml = (text: string): unknown => this.vault.yaml.parse(text);
  private readonly stringifyYaml = (value: unknown): string => this.vault.yaml.stringify(value);

  private constructor(private readonly vault: Vault, root: string) {
    this.root = assertProjectRoot(root);
    this.files = vault.files;
    this.core = new ProjectCore(vault.files, this.root);
    this.principles = new CollectionRepository(this.core, collections.principles);
    this.requirements = new CollectionRepository(this.core, collections.requirements);
    this.risks = new CollectionRepository(this.core, collections.risks);
    this.stakeholders = new CollectionRepository(this.core, collections.stakeholders);
    this.reviews = new CollectionRepository(this.core, collections.reviews);
    this.changeRequests = new CollectionRepository(this.core, collections.changeRequests);
    this.workPackages = new CollectionRepository(this.core, collections.workPackages);
    this.transitions = new CollectionRepository(this.core, collections.transitions);
    this.quality = new QualityRepository(this.core);
    this.decisions = new DecisionRepository(this.core, vault.yaml);
    this.folders = new FolderCatalog(this.core, {
      noteFilesIn: (folderPath) => this.projectNoteFiles().filter((note) => isUnder(note.path, folderPath)).map((note) => note.path),
      reportEntriesOf: (paths) => this.reportEntriesOf(paths),
      followMovedNotes: (moves) => this.followMovedNotes(moves),
      dropReportEntries: (stale) => this.updateNotesIndex((index) => ({ ...index, report: index.report.filter((entry) => !stale.includes(entry)) })),
    });
    this.diagrams = new DiagramRepository(this.core, this.folders);
    this.sketches = new SketchRepository(this.core, this.folders);
    this.vision = new DocumentRepository(this.core, PROJECT_FILES.vision, normalizeVision);
    this.architecture = new ArchitectureRepository(this.core);
  }

  static async open(vault: Vault, root: string): Promise<ProjectStore> {
    const store = new ProjectStore(vault, root);
    if (!store.core.file(PROJECT_FILES.meta)) throw new Error(NOT_A_PROJECT);
    await store.core.readMeta();
    return store;
  }

  static async create(vault: Vault, parentPath: string, name: string, description: string): Promise<ProjectStore> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    const parent = normalizePath(parentPath || "/");
    const root = parent === "/" ? slugify(trimmed) : `${parent}/${slugify(trimmed)}`;
    if (pathTaken(vault.files, root)) {
      throw new Error("A folder with that name already exists in the chosen location");
    }
    const store = new ProjectStore(vault, root);
    await ensureFolder(vault.files, store.root);
    await store.writeScaffold(trimmed, description);
    return store;
  }

  static async initialize(vault: Vault, folderPath: string, name: string, description: string): Promise<ProjectStore> {
    const store = new ProjectStore(vault, folderPath);
    if (!vault.files.isFolder(store.root)) throw new Error("Choose a folder");
    if (store.core.file(PROJECT_FILES.meta)) throw new Error("This folder is already an Architect Companion project");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    await store.writeScaffold(trimmed, description);
    return store;
  }

  problems(): StoreProblem[] {
    return this.core.problems();
  }

  async loadAll(): Promise<ProjectSnapshot> {
    const meta = await this.core.readMeta();
    if (meta.schemaVersion > SCHEMA_VERSION) this.core.problemMap.set(PROJECT_FILES.meta, NEWER_FORMAT);
    else this.core.problemMap.delete(PROJECT_FILES.meta);
    const [vision, stakeholders, principles, roadmap, reviews, changeRequests, architecture, quality, requirements, risks, adrs] = await Promise.all([
      this.core.readJson(PROJECT_FILES.vision, normalizeVision),
      this.core.readJson(PROJECT_FILES.stakeholders, normalizeStakeholders),
      this.core.readJson(PROJECT_FILES.principles, normalizePrinciples),
      this.core.readJson(PROJECT_FILES.roadmap, normalizeRoadmap),
      this.core.readJson(PROJECT_FILES.reviews, normalizeReviews),
      this.core.readJson(PROJECT_FILES.changeRequests, normalizeChangeRequests),
      this.core.readJson(PROJECT_FILES.architecture, normalizeArchitecture),
      this.core.readJson(PROJECT_FILES.quality, normalizeQuality),
      this.core.readJson(PROJECT_FILES.requirements, normalizeRequirements),
      this.core.readJson(PROJECT_FILES.risks, normalizeRisks),
      this.decisions.list(),
    ]);
    const noteCount = await this.countNotes();
    return {
      meta,
      vision,
      stakeholders,
      principles,
      roadmap,
      reviews,
      changeRequests,
      architecture,
      quality,
      requirements,
      risks,
      adrs,
      diagramCount: this.listDiagrams().length,
      sketchCount: this.listSketches().length,
      noteCount,
    };
  }

  listAdrs(): Promise<Adr[]> {
    return this.decisions.list();
  }

  readAdr(fileName: string): Promise<Adr> {
    return this.decisions.read(fileName);
  }

  saveAdr(input: Adr): Promise<Adr> {
    return this.decisions.save(input);
  }

  deleteAdr(fileName: string): Promise<void> {
    return this.decisions.delete(fileName);
  }

  adrFile(fileName: string): FileEntry | null {
    return this.decisions.file(fileName);
  }

  updateMeta(name: string, description: string): Promise<ProjectMeta> {
    return this.core.serialize(() => this.doUpdateMeta(name, description));
  }

  private async doUpdateMeta(name: string, description: string): Promise<ProjectMeta> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    return this.core.changeMeta((current) => ({ ...current, name: trimmed, description: description.trim(), updated: new Date().toISOString() }));
  }

  listDiagrams(): DiagramInfo[] {
    return this.diagrams.list();
  }

  diagramFile(fileName: string): FileEntry | null {
    return this.diagrams.file(fileName);
  }

  readDiagram(fileName: string): Promise<DiagramDoc> {
    return this.diagrams.read(fileName);
  }

  createDiagram(title: string, type: string, source: string, folder = ""): Promise<DiagramDoc> {
    return this.diagrams.create(title, type, source, folder);
  }

  saveDiagramSource(fileName: string, source: string): Promise<DiagramDoc> {
    return this.diagrams.saveSource(fileName, source);
  }

  deleteDiagram(fileName: string): Promise<void> {
    return this.diagrams.delete(fileName);
  }

  /** Renames a diagram to `title`, keeping its folder and type, and returns its new path. */
  renameDiagram(fileName: string, title: string): Promise<string> {
    return this.diagrams.rename(fileName, title);
  }

  /** Moves a diagram into `folder` ("" for the top level) and returns its new path. */
  moveDiagram(fileName: string, folder: string): Promise<string> {
    return this.diagrams.move(fileName, folder);
  }

  /** The user's folders under a module folder, as paths relative to it, sorted. */
  listFolders(module: FolderModule): string[] {
    return this.folders.list(module);
  }

  /** Creates a folder inside `parent` ("" for the top level) and returns its path under the module folder. */
  createFolder(module: FolderModule, parent: string, name: string): Promise<string> {
    return this.folders.create(module, parent, name);
  }

  /** Renames a folder, keeping it where it is, and returns its new path. Everything in it comes along. */
  renameFolder(module: FolderModule, folder: string, name: string): Promise<string> {
    return this.folders.rename(module, folder, name);
  }

  /** Deletes a folder and everything in it. Every diagram or sketch inside it, at any depth, goes with it. */
  deleteFolder(module: FolderModule, folder: string): Promise<void> {
    return this.folders.delete(module, folder);
  }

  /** How many files of any kind are in a folder, at any depth: what deleting it would trash. */
  folderFileCount(module: FolderModule, folder: string): number {
    return this.folders.fileCount(module, folder);
  }

  /** The vault path of a folder under a module folder ("" for the module folder itself). */
  folderPath(module: FolderModule, folder = ""): string {
    return this.folders.pathOf(module, folder);
  }

  /** Throws unless `folder` is the top level or an existing folder of the module. */
  requireFolder(module: FolderModule, folder: string): void {
    this.folders.requireFolder(module, folder);
  }

  /** The diagrams chosen for the report: all of them until a choice has been made. */
  async reportDiagrams(): Promise<DiagramInfo[]> {
    return inReport((await this.core.readMeta()).report, "diagram", this.listDiagrams());
  }

  /** The sketches chosen for the report: all of them until a choice has been made. */
  async reportSketches(): Promise<SketchInfo[]> {
    return inReport((await this.core.readMeta()).report, "sketch", this.listSketches());
  }

  /** Puts a diagram or sketch in the report, or takes it out. The first choice writes the list of everything else as it is. */
  setReportIncluded(kind: ReportKind, fileName: string, include: boolean): Promise<void> {
    return this.core.serialize(async () => {
      if (kind === "diagram") this.diagrams.existing(fileName);
      else this.sketches.existing(fileName);
      const all = (kind === "diagram" ? this.listDiagrams() : this.listSketches()).map((info) => info.fileName);
      // Not touchMeta, which ignores a failed save: the user asked for this one, so a failure must reach them.
      await this.core.changeMeta((meta) => ({ ...meta, updated: new Date().toISOString(), report: withReportChoice(meta.report, kind, all, fileName, include) }));
    });
  }

  listSketches(): SketchInfo[] {
    return this.sketches.list();
  }

  readSketch(fileName: string): Promise<SketchDoc> {
    return this.sketches.read(fileName);
  }

  createSketch(title: string, folder = ""): Promise<SketchDoc> {
    return this.sketches.create(title, folder);
  }

  saveSketch(fileName: string, text: string): Promise<SketchDoc> {
    return this.sketches.save(fileName, text);
  }

  deleteSketch(fileName: string): Promise<void> {
    return this.sketches.delete(fileName);
  }

  /** Renames a sketch to `title`, keeping its folder, and returns its new path. */
  renameSketch(fileName: string, title: string): Promise<string> {
    return this.sketches.rename(fileName, title);
  }

  /** Moves a sketch into `folder` ("" for the top level) and returns its new path. */
  moveSketch(fileName: string, folder: string): Promise<string> {
    return this.sketches.move(fileName, folder);
  }

  /** Project notes: .md files under notes/ at any depth, except the index and dot files or folders. */
  /** A Markdown note: `.md`, but not an Excalidraw drawing (`*.excalidraw.md`), whose text is compressed scene data. */
  private isNoteFile(file: FileEntry): boolean {
    return file.extension === "md" && !file.name.toLowerCase().endsWith(".excalidraw.md");
  }

  /**
   * The index entry for a note: its full vault path, not the shortest link text, so a note created later with the
   * same name (for example in notes/, next to the index) can't take the link over.
   */
  private indexEntry(file: FileEntry): string {
    // Obsidian reads # as a heading, ^ as a block, | as an alias in a link, so such a note cannot be named by one.
    if (CANNOT_BE_LINKED.test(file.path)) throw new Error(`"${file.name}" has characters a link cannot hold (# ^ [ ] |); rename it first`);
    return this.entryForPath(file.path);
  }

  private entryForPath(path: string): string {
    return wikilink(path.replace(/\.md$/i, ""));
  }

  /** The report entries of the project notes at these vault paths, read before the notes move or go. */
  private async reportEntriesOf(paths: string[]): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    if (paths.length === 0 || !this.core.file(NOTES_INDEX)) return found;
    const { index } = await this.readNotesIndex();
    for (const path of paths) {
      const entries = index.report.filter((entry) => this.entryMatches(entry, path));
      if (entries.length) found.set(path, entries);
    }
    return found;
  }

  /** Points report entries read by reportEntriesOf at the notes' new paths (Obsidian may already have, then nothing is stale). */
  private async followMovedNotes(moves: { entries: string[]; to: string }[]): Promise<void> {
    if (moves.length === 0) return;
    const next = new Map<string, string>();
    for (const move of moves) for (const entry of move.entries) next.set(entry, this.entryForPath(move.to));
    await this.updateNotesIndex((index) => ({ ...index, report: index.report.map((entry) => next.get(entry) ?? entry) }));
  }

  private projectNoteFiles(): FileEntry[] {
    const prefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const index = projectPath(this.root, NOTES_INDEX);
    return this.files.files().filter((file) => {
      if (!file.path.startsWith(prefix) || file.path === index || !this.isNoteFile(file)) return false;
      return !file.path.slice(prefix.length).split("/").some((segment) => segment.startsWith("."));
    });
  }

  private isProjectNote(file: FileEntry): boolean {
    return this.projectNoteFiles().some((candidate) => candidate.path === file.path);
  }

  private indexPath(): string {
    return projectPath(this.root, NOTES_INDEX);
  }

  private resolveEntry(entry: string): FileEntry | null {
    const linkpath = linkpathOf(entry);
    if (!linkpath) return null;
    const path = this.vault.links.resolve(linkpath, this.indexPath());
    const file = path === null ? null : this.files.file(path);
    return file && this.isNoteFile(file) ? file : null;
  }

  /**
   * Reads the index. `unreadable` is this read's own verdict, so a caller about to write need not consult the
   * shared `unreadable` set, which an overlapping read may have changed in the meantime.
   */
  private async readNotesIndex(): Promise<{ index: NotesIndex; unreadable: boolean }> {
    this.core.problemMap.delete(NOTES_INDEX);
    this.core.unreadable.delete(NOTES_INDEX);
    const file = this.core.file(NOTES_INDEX);
    if (!file) return { index: { linked: [], report: [] }, unreadable: false };
    try {
      const { yaml } = splitFrontmatter(await this.files.readText(file.path));
      return { index: parseNotesIndex(yaml === null ? null : this.parseYaml(yaml)), unreadable: false };
    } catch (error) {
      this.core.problemMap.set(NOTES_INDEX, `${NOTES_INDEX} could not be read: ${errorText(error)}`);
      this.core.unreadable.add(NOTES_INDEX);
      return { index: { linked: [], report: [] }, unreadable: true };
    }
  }

  /** Applies `mutate` to the index's lists through processFrontMatter, creating the index first if needed. */
  private async updateNotesIndex(mutate: (index: NotesIndex) => NotesIndex): Promise<void> {
    if ((await this.readNotesIndex()).unreadable) throw new Error(cannotSave(NOTES_INDEX));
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

  /** True when `entry` points at `key`: the same raw entry, or the same resolved vault path. */
  private entryMatches(entry: string, key: string): boolean {
    return entry === key || this.resolveEntry(entry)?.path === key;
  }

  private info(file: FileEntry, source: NoteInfo["source"], reportPaths: Set<string>): NoteInfo {
    const notesPrefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const parent = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    const folder = source === "project" ? (parent + "/").slice(notesPrefix.length).replace(/\/$/, "") : parent;
    return { path: file.path, title: file.basename, folder, updatedAt: file.mtime, source, inReport: reportPaths.has(file.path) };
  }

  /** Resolved linked notes as of the last listNotes() call. noteFile() and linkCandidates() read it synchronously. */
  private lastLinked: FileEntry[] = [];

  async listNotes(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }> {
    const { index } = await this.readNotesIndex();
    const reportPaths = new Set(index.report.map((entry) => this.resolveEntry(entry)?.path).filter((p): p is string => !!p));
    const project = this.projectNoteFiles().map((file) => this.info(file, "project", reportPaths));
    const seen = new Set(project.map((note) => note.path));
    const linked: NoteInfo[] = [];
    const linkedFiles: FileEntry[] = [];
    const missing: MissingNote[] = [];
    const unresolvedReport = index.report.filter((entry) => !this.resolveEntry(entry));
    const isMissing = (entry: string) => missing.some((note) => note.entry === entry || note.linkpath === linkpathOf(entry));
    for (const entry of index.linked) {
      const file = this.resolveEntry(entry);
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
    const file = this.files.file(path);
    if (!file || !this.isNoteFile(file)) return null;
    if (this.isProjectNote(file)) return file;
    return this.lastLinked.some((linked) => linked.path === path) ? file : null;
  }

  async readNote(path: string): Promise<string> {
    // Checked against this call's own listing, not the shared lastLinked cache an overlapping listing may replace.
    const { notes } = await this.listNotes();
    const file = notes.some((note) => note.path === path) ? this.files.file(path) : null;
    if (!file || !this.isNoteFile(file)) throw new Error(NOTE_GONE);
    return this.files.readText(file.path);
  }

  /** Creates a note in `folder` under notes/ ("" for the top level). */
  createNote(title: string, templateId: string, folder = ""): Promise<NoteInfo> {
    return this.core.serialize(async () => {
      this.requireFolder("notes", folder);
      const directory = folder ? `${NOTES_FOLDER}/${folder}` : NOTES_FOLDER;
      // The index's own name counts as taken even before the index exists (case-insensitively, as on macOS/Windows).
      const taken = (candidate: string) =>
        `${directory}/${candidate}`.toLowerCase() === NOTES_INDEX.toLowerCase() || pathTaken(this.files, projectPath(this.root, `${directory}/${candidate}`));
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
  renameNote(path: string, title: string): Promise<string> {
    return this.core.serialize(async () => {
      const file = this.projectNote(path);
      const name = noteFileName(title, () => false);
      if (name === file.name) return path;
      const target = joinPath(folderOf(file.path), name);
      if (target.toLowerCase() === this.indexPath().toLowerCase() || pathTaken(this.files, target, file.path)) {
        throw new Error(`A note named ${name} already exists in that folder`);
      }
      return this.relocateNote(file, target);
    });
  }

  /** Moves a project note into `folder` under notes/ ("" for the top level) and returns its new vault path. */
  moveNote(path: string, folder: string): Promise<string> {
    return this.core.serialize(async () => {
      const file = this.projectNote(path);
      this.requireFolder("notes", folder);
      const target = `${projectPath(this.root, folder ? `${NOTES_FOLDER}/${folder}` : NOTES_FOLDER)}/${file.name}`;
      if (target === file.path) return path;
      if (target.toLowerCase() === this.indexPath().toLowerCase() || pathTaken(this.files, target, file.path)) {
        throw new Error(`That folder already has a file named ${file.name}`);
      }
      return this.relocateNote(file, target);
    });
  }

  private projectNote(path: string): FileEntry {
    const file = this.files.file(path);
    if (!file || !this.isProjectNote(file)) throw new Error(NOTE_GONE);
    return file;
  }

  /** renameFile rather than vault.rename, so Obsidian updates links to the note; its report entry is pointed at the new path too. */
  private async relocateNote(file: FileEntry, target: string): Promise<string> {
    const from = file.path;
    const before = await this.reportEntriesOf([from]);
    await this.files.rename(file.path, target);
    await this.followMovedNotes([...before.values()].map((entries) => ({ entries, to: target })));
    await this.core.touchMeta();
    return target;
  }

  deleteNote(path: string): Promise<void> {
    return this.core.serialize(async () => {
      const file = this.files.file(path);
      if (!file || !this.isProjectNote(file)) throw new Error(NOTE_GONE);
      // Read the report entries before trashing: once the file is gone, its wikilink no longer resolves to `path`.
      const index = this.core.file(NOTES_INDEX) ? (await this.readNotesIndex()).index : null;
      const stale = index ? index.report.filter((entry) => this.entryMatches(entry, path)) : [];
      await this.files.trash(file.path);
      if (stale.length) {
        await this.updateNotesIndex((current) => ({ ...current, report: current.report.filter((entry) => !stale.includes(entry)) }));
      } else {
        await this.core.touchMeta();
      }
    });
  }

  linkNote(path: string): Promise<void> {
    return this.core.serialize(async () => {
      // Refuse paths inside the project before looking the file up, so the reason is the same whether or not it exists.
      if (normalizePath(path).startsWith(`${this.root}/`)) throw new Error("Choose a note outside this project");
      const file = this.files.file(path);
      if (!file || !this.isNoteFile(file)) throw new Error(NOTE_GONE);
      const entry = this.indexEntry(file);
      await this.updateNotesIndex((index) =>
        index.linked.some((existing) => this.entryMatches(existing, file.path)) ? index : { ...index, linked: [...index.linked, entry] },
      );
      await this.listNotes();
    });
  }

  unlinkNote(key: string): Promise<void> {
    return this.core.serialize(async () => {
      await this.updateNotesIndex((index) => ({
        linked: index.linked.filter((entry) => !this.entryMatches(entry, key)),
        report: index.report.filter((entry) => !this.entryMatches(entry, key)),
      }));
      await this.listNotes();
    });
  }

  setInReport(key: string, include: boolean): Promise<void> {
    return this.core.serialize(async () => {
      // Only a project note or a linked note can be put in the report, not any file of the vault.
      const file = this.noteFile(key);
      await this.updateNotesIndex((index) => {
        const without = index.report.filter((entry) => !this.entryMatches(entry, key));
        if (!include) return { ...index, report: without };
        if (!file) throw new Error(NOTE_GONE);
        const entry = this.indexEntry(file);
        return { ...index, report: [...without, entry] };
      });
    });
  }

  linkCandidates(): FileEntry[] {
    const linked = new Set(this.lastLinked.map((file) => file.path));
    return this.files
      .files()
      .filter((file) => this.isNoteFile(file) && !file.path.startsWith(`${this.root}/`) && !linked.has(file.path) && !CANNOT_BE_LINKED.test(file.path))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  /** The report list, resolved, with link text relative to `fromRelative` (a project-relative path). */
  async reportNotes(fromRelative: string): Promise<{ title: string; missing: boolean; linktext: string; path: string | null; markdown: string }[]> {
    const { index } = await this.readNotesIndex();
    const from = projectPath(this.root, fromRelative);
    const out = [];
    for (const entry of index.report) {
      const file = this.resolveEntry(entry);
      if (!file) {
        const linkpath = linkpathOf(entry);
        out.push({ title: linkpath.split("/").pop() ?? linkpath, missing: true, linktext: linkpath, path: null, markdown: "" });
      } else {
        out.push({
          title: file.basename,
          missing: false,
          linktext: this.vault.links.linktext(file.path, from),
          path: file.path,
          markdown: await this.files.readText(file.path),
        });
      }
    }
    return out;
  }

  private async countNotes(): Promise<number> {
    const { notes } = await this.listNotes();
    return notes.length;
  }

  exportExists(relative: string): boolean {
    return isAllowedExport(relative) && this.core.file(relative) !== null;
  }

  /** Writes a diagram export or report file. Only the fixed export locations are allowed (C-1). */
  writeExport(relative: string, data: ArrayBuffer | string): Promise<FileEntry> {
    return this.core.serialize(async () => {
      if (!isAllowedExport(relative)) throw new Error("Export path is not allowed");
      const path = projectPath(this.root, relative);
      if (this.files.file(path)) {
        await this.files.overwrite(path, data);
        return this.files.file(path)!;
      }
      await ensureFolder(this.files, path.slice(0, path.lastIndexOf("/")));
      return this.files.create(path, data);
    });
  }

  /** Calls onChange (debounced) after any create/modify/delete/rename under the root. */
  watch(onChange: () => void, delayMs = 300): () => void {
    const prefix = `${this.root}/`;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hit = (path: string, oldPath?: string) => {
      const inside = path.startsWith(prefix) || (typeof oldPath === "string" && oldPath.startsWith(prefix));
      if (!inside) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChange();
      }, delayMs);
    };
    const stop = this.files.watch((change) => hit(change.path, change.type === "rename" ? change.oldPath : undefined));
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }

  /** Saves a principle by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertPrinciple(item: Principle, options: { isNew?: boolean } = {}): Promise<Principle> {
    return this.principles.upsert(item, options);
  }

  deletePrinciple(id: string): Promise<void> {
    return this.principles.delete(id);
  }

  /** Saves a compliance review by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertReview(item: ComplianceReview, options: { isNew?: boolean } = {}): Promise<ComplianceReview> {
    return this.reviews.upsert(item, options);
  }

  deleteReview(id: string): Promise<void> {
    return this.reviews.delete(id);
  }

  /** Saves a change request by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertChangeRequest(item: ChangeRequest, options: { isNew?: boolean } = {}): Promise<ChangeRequest> {
    return this.changeRequests.upsert(item, options);
  }

  deleteChangeRequest(id: string): Promise<void> {
    return this.changeRequests.delete(id);
  }

  /** Saves a stakeholder by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertStakeholder(item: Stakeholder, options: { isNew?: boolean } = {}): Promise<Stakeholder> {
    return this.stakeholders.upsert(item, options);
  }

  deleteStakeholder(id: string): Promise<void> {
    return this.stakeholders.delete(id);
  }

  /** Saves a work package by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertWorkPackage(item: WorkPackage, options: { isNew?: boolean } = {}): Promise<WorkPackage> {
    return this.workPackages.upsert(item, options);
  }

  deleteWorkPackage(id: string): Promise<void> {
    return this.workPackages.delete(id);
  }

  /** Saves a transition by id; a new one goes last in the order. */
  upsertTransition(item: Transition, options: { isNew?: boolean } = {}): Promise<Transition> {
    return this.transitions.upsert(item, options);
  }

  /** Removes a transition; its work packages become unscheduled. */
  deleteTransition(id: string): Promise<void> {
    return this.transitions.delete(id);
  }

  /**
   * Saves a requirement by id. With `isNew`, an id already taken on disk (another tab or a sync got there first)
   * is renumbered instead of overwriting that item; the returned item carries the id actually stored.
   */
  upsertRequirement(item: Requirement, options: { isNew?: boolean } = {}): Promise<Requirement> {
    return this.requirements.upsert(item, options);
  }

  deleteRequirement(id: string): Promise<void> {
    return this.requirements.delete(id);
  }

  moveTransition(id: string, toIndex: number): Promise<void> {
    return this.transitions.move(id, toIndex);
  }

  upsertQualityItem(item: QualityItem): Promise<QualityItem> {
    return this.quality.upsertItem(item);
  }

  deleteQualityItem(id: string): Promise<void> {
    return this.quality.deleteItem(id);
  }

  /** Moves a characteristic to `toIndex` in the ranking. The list order is the rank, so this is the only write. */
  moveQualityItem(id: string, toIndex: number): Promise<void> {
    return this.quality.moveItem(id, toIndex);
  }

  /** Trade-off notes are keyed by their (leftId, rightId) pair, as in the app; an existing note keeps its id. */
  upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote> {
    return this.quality.upsertTradeoff(note);
  }

  /** Saves the project's vision and scope, the one document in vision/vision.json. */
  saveVision(doc: VisionDoc): Promise<VisionDoc> {
    return this.vision.update(() => normalizeVision(doc));
  }

  setPrimaryStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.architecture.setPrimaryStyle(styleId);
  }

  /** Records the style the system has today; empty clears it. */
  setBaselineStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.architecture.setBaselineStyle(styleId);
  }

  setIntegrationPattern(value: string): Promise<ArchitectureDoc> {
    return this.architecture.setIntegrationPattern(value);
  }

  upsertBlock(block: BuildingBlock): Promise<BuildingBlock> {
    return this.architecture.upsertBlock(block);
  }

  removeBlock(id: string): Promise<void> {
    return this.architecture.removeBlock(id);
  }

  /** Saves a risk by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertRisk(risk: ArchitectureRisk, options: { isNew?: boolean } = {}): Promise<ArchitectureRisk> {
    return this.risks.upsert(risk, options);
  }

  deleteRisk(id: string): Promise<void> {
    return this.risks.delete(id);
  }

  private async writeScaffold(name: string, description: string): Promise<void> {
    for (const folder of PROJECT_FOLDERS) await ensureFolder(this.files, projectPath(this.root, folder));
    const now = new Date().toISOString();
    await this.core.writeText(
      PROJECT_FILES.meta,
      json({ schemaVersion: BASE_SCHEMA_VERSION, name, description: description.trim(), created: now, updated: now }),
    );
    const defaults: [string, unknown][] = [
      [PROJECT_FILES.architecture, { primaryStyleId: "", integrationPattern: "", blocks: [] }],
      [PROJECT_FILES.quality, { items: [], tradeoffs: [] }],
      [PROJECT_FILES.requirements, { items: [] }],
      [PROJECT_FILES.risks, { items: [] }],
    ];
    for (const [relative, value] of defaults) {
      if (!this.core.file(relative)) await this.core.writeText(relative, json(value));
    }
  }
}
