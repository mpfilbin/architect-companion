import { normalizePath, parseYaml, stringifyYaml, type App, type TAbstractFile, type TFile } from "obsidian";
import { ADR_STATUSES, adrFileName, adrIdFromFileName, applySupersede, nextAdrId, parseAdr, releaseSupersede, serializeAdr, today } from "../domain/adr";
import { styleById } from "../domain/catalog";
import { moveById, removeById, replaceById } from "../domain/collections";
import { parseJsonText } from "../domain/json-text";
import { VaultFileSystem } from "../infrastructure/obsidian/VaultFileSystem";
import type { FileSystem } from "../kernel/ports/FileSystem";
import { pathTaken } from "./path-taken";
import { trashOrThrow } from "./trash";
import { keepUnknownFields } from "../domain/preserve";
import { blankPrinciple } from "../domain/principles";
import { blankChangeRequest } from "../domain/change-requests";
import { blankReview } from "../domain/reviews";
import { blankTransition, blankWorkPackage } from "../domain/roadmap";
import { blankStakeholder } from "../domain/stakeholders";
import {
  diagramExtension,
  diagramFileName,
  diagramTitle,
  diagramTypeForFile,
  isDiagramType,
  isValidDiagramFileName,
  isValidDiagramPath,
  withTrailingNewline,
  type DiagramDoc,
  type DiagramInfo,
} from "../domain/diagrams";
import { errorText } from "../domain/errors";
import { baseName, folderOf, isUnder, isValidFolderPath, joinPath, newFolderName, renamedPath } from "../domain/folders";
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
  isValidSketchFileName,
  isValidSketchPath,
  parseSketch,
  sketchFileName,
  sketchTitle,
  type SketchDoc,
  type SketchInfo,
} from "../domain/sketches";
import {
  isRecord,
  normalizeArchitecture,
  normalizeMeta,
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
import { blankRequirement } from "../domain/requirements";
import { blankRisk } from "../domain/risks";
import { renamedFileName, slugify } from "../domain/slug";
import { inReport, withReportChoice, withReportFolderRenamed, withReportMoves, withReportRemoved, type ReportKind } from "../domain/report-inclusion";
import {
  BASE_SCHEMA_VERSION,
  BUSINESS_FORMAT,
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
  type ReportSelection,
  type ProjectSnapshot,
  type QualityDoc,
  type QualityItem,
  type Requirement,
  type RequirementsDoc,
  type RisksDoc,
  type TradeoffNote,
} from "../domain/types";
import {
  DIAGRAM_EXTENSIONS,
  PROJECT_FILES,
  PROJECT_FOLDERS,
  SKETCH_EXTENSION,
  assertProjectRoot,
  decisionPath,
  projectPath,
} from "./paths";

export interface StoreProblem {
  file: string;
  message: string;
}

export const NOT_A_PROJECT = "This folder is not an Architect Companion project";
const GONE = "That decision no longer exists";
const DIAGRAM_INVALID = "Diagram file name is not valid";
const DIAGRAM_GONE = "That diagram no longer exists";
const SKETCH_INVALID = "Sketch file name is not valid";
const SKETCH_GONE = "That sketch no longer exists";
const NOTE_GONE = "That note no longer exists";
const FOLDER_GONE = "That folder no longer exists";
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

/** The module folders whose files the user can group into folders. */
export type FolderModule = "diagrams" | "sketches" | "notes";

/** The kind a module's items are chosen for the report as in architect.json; notes are chosen in their own index. */
function reportKindOf(module: FolderModule): ReportKind | null {
  return module === "diagrams" ? "diagram" : module === "sketches" ? "sketch" : null;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export const NEWER_FORMAT = "This project uses a newer format than this version of Architect Companion. Update the plugin before editing it.";

/** Whether architect.json says a newer version of the format wrote this project. */
function isNewerFormat(meta: unknown): boolean {
  return isRecord(meta) && typeof meta.schemaVersion === "number" && meta.schemaVersion > SCHEMA_VERSION;
}

/** Fields this plugin once stored and removed on purpose, by file. Saving drops them, unlike fields it never knew. */
const RETIRED_FIELDS: Record<string, string[]> = {
  [PROJECT_FILES.architecture]: ["rationale"],
};

function withoutRetired(relative: string, parsed: unknown): unknown {
  const retired = RETIRED_FIELDS[relative];
  if (!retired || !isRecord(parsed)) return parsed;
  return Object.fromEntries(Object.entries(parsed).filter(([key]) => !retired.includes(key)));
}

function parsedOr(text: string, fallback: unknown): unknown {
  try {
    return parseJsonText(text);
  } catch {
    return fallback;
  }
}

/** File names that sit in a decisions folder without being a decision. */
const NOT_A_DECISION = /^(readme|index|template)\.md$|^_/i;

/** Characters that end a note's name inside a [[wikilink]]. */
const CANNOT_BE_LINKED = /[#^[\]|]/;

function cannotSave(relative: string): string {
  return `${relative} could not be read; fix or remove it before saving`;
}

/** The list-valued keys of each item file. Saving rewrites them, so they must load without losing entries. */
const COLLECTIONS: Record<string, string[]> = {
  [PROJECT_FILES.architecture]: ["blocks"],
  [PROJECT_FILES.quality]: ["items", "tradeoffs"],
  [PROJECT_FILES.requirements]: ["items"],
  [PROJECT_FILES.risks]: ["items"],
  [PROJECT_FILES.principles]: ["items"],
  [PROJECT_FILES.stakeholders]: ["items"],
  [PROJECT_FILES.roadmap]: ["transitions", "workPackages"],
  [PROJECT_FILES.reviews]: ["items"],
  [PROJECT_FILES.changeRequests]: ["items"],
};

/**
 * Why saving `normalized` back over `parsed` would lose data, or null when it wouldn't:
 * the root isn't an object, a collection isn't a list, or the normalizer dropped entries (e.g. ones with no id).
 */
function shapeProblem(relative: string, parsed: unknown, normalized: unknown): string | null {
  if (relative === PROJECT_FILES.vision) return visionProblem(parsed);
  const keys = COLLECTIONS[relative];
  if (!keys) return null;
  if (!isRecord(parsed)) return "expected a JSON object";
  const doc = normalized as Record<string, unknown[]>;
  for (const key of keys) {
    const raw = parsed[key];
    if (raw === undefined) continue;
    if (!Array.isArray(raw)) return `"${key}" is not a list`;
    const dropped = raw.length - doc[key].length;
    if (dropped > 0) return `${dropped} ${dropped === 1 ? "entry" : "entries"} in "${key}" could not be loaded (missing an id?)`;
    // Deleting or replacing goes by id, so two entries with one id would be deleted together or only one of them edited.
    const seen = new Set<string>();
    for (const entry of doc[key] as { id?: unknown }[]) {
      if (typeof entry.id !== "string") continue;
      if (seen.has(entry.id)) return `"${key}" has more than one entry with the id ${entry.id}`;
      seen.add(entry.id);
    }
  }
  return null;
}

/** The vision's lists hold text; an entry of another kind (something a newer version stored) would be dropped on save. */
const VISION_LISTS = ["drivers", "goals", "inScope", "outOfScope"];

function visionProblem(parsed: unknown): string | null {
  if (!isRecord(parsed)) return "expected a JSON object";
  for (const key of VISION_LISTS) {
    const raw = parsed[key];
    if (raw === undefined || typeof raw === "string") continue;
    if (!Array.isArray(raw)) return `"${key}" is not a list`;
    if (raw.some((entry) => typeof entry !== "string")) return `"${key}" has entries that are not text`;
  }
  return null;
}

/**
 * `id` if no item in `items` has it and no deleted item had it, otherwise the same prefix with the next free number
 * (blankRequirement/blankRisk rule, skipping deleted ones).
 */
function freeId<T extends { id: string }>(id: string, items: T[], next: (items: T[]) => string, retired: ReadonlySet<string>): string {
  const taken = (candidate: string) => retired.has(candidate) || items.some((existing) => existing.id === candidate);
  if (!taken(id)) return id;
  const prefix = id.split("-")[0];
  const digits = next(items).split("-")[1];
  let number = Number.parseInt(digits, 10);
  while (taken(`${prefix}-${String(number).padStart(digits.length, "0")}`)) number += 1;
  return `${prefix}-${String(number).padStart(digits.length, "0")}`;
}

async function ensureFolder(app: App, path: string): Promise<void> {
  if (app.vault.getFolderByPath(path)) return;
  const slash = path.lastIndexOf("/");
  if (slash > 0) await ensureFolder(app, path.slice(0, slash));
  try {
    await app.vault.createFolder(path);
  } catch (error) {
    if (!app.vault.getFolderByPath(path)) throw error;
  }
}

/** Reads and writes one project folder through the vault API (the app's project-store.ts). */
export class ProjectStore {
  readonly root: string;
  private readonly problemMap = new Map<string, string>();
  private readonly unreadable = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  /** The vault through the `FileSystem` port; the rest of this class moves onto it in the next step of Phase 1. */
  private readonly files: FileSystem;

  private constructor(private readonly app: App, root: string) {
    this.root = assertProjectRoot(root);
    this.files = new VaultFileSystem(app);
  }

  static async open(app: App, root: string): Promise<ProjectStore> {
    const store = new ProjectStore(app, root);
    if (!store.file(PROJECT_FILES.meta)) throw new Error(NOT_A_PROJECT);
    await store.readMeta();
    return store;
  }

  static async create(app: App, parentPath: string, name: string, description: string): Promise<ProjectStore> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    const parent = normalizePath(parentPath || "/");
    const root = parent === "/" ? slugify(trimmed) : `${parent}/${slugify(trimmed)}`;
    if (pathTaken(new VaultFileSystem(app), root)) {
      throw new Error("A folder with that name already exists in the chosen location");
    }
    const store = new ProjectStore(app, root);
    await ensureFolder(app, store.root);
    await store.writeScaffold(trimmed, description);
    return store;
  }

  static async initialize(app: App, folderPath: string, name: string, description: string): Promise<ProjectStore> {
    const store = new ProjectStore(app, folderPath);
    if (!app.vault.getFolderByPath(store.root)) throw new Error("Choose a folder");
    if (store.file(PROJECT_FILES.meta)) throw new Error("This folder is already an Architect Companion project");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    await store.writeScaffold(trimmed, description);
    return store;
  }

  problems(): StoreProblem[] {
    return [...this.problemMap.entries()].map(([file, message]) => ({ file, message }));
  }

  async readMeta(): Promise<ProjectMeta> {
    const file = this.file(PROJECT_FILES.meta);
    if (!file) throw new Error(NOT_A_PROJECT);
    let value: unknown;
    try {
      value = parseJsonText(await this.app.vault.cachedRead(file));
      this.unreadable.delete(PROJECT_FILES.meta);
    } catch (error) {
      this.unreadable.add(PROJECT_FILES.meta);
      throw new Error(`${PROJECT_FILES.meta} could not be read: ${errorText(error)}`);
    }
    return normalizeMeta(value, this.root);
  }

  async loadAll(): Promise<ProjectSnapshot> {
    const meta = await this.readMeta();
    if (meta.schemaVersion > SCHEMA_VERSION) this.problemMap.set(PROJECT_FILES.meta, NEWER_FORMAT);
    else this.problemMap.delete(PROJECT_FILES.meta);
    const [vision, stakeholders, principles, roadmap, reviews, changeRequests, architecture, quality, requirements, risks, adrs] = await Promise.all([
      this.readJson(PROJECT_FILES.vision, normalizeVision),
      this.readJson(PROJECT_FILES.stakeholders, normalizeStakeholders),
      this.readJson(PROJECT_FILES.principles, normalizePrinciples),
      this.readJson(PROJECT_FILES.roadmap, normalizeRoadmap),
      this.readJson(PROJECT_FILES.reviews, normalizeReviews),
      this.readJson(PROJECT_FILES.changeRequests, normalizeChangeRequests),
      this.readJson(PROJECT_FILES.architecture, normalizeArchitecture),
      this.readJson(PROJECT_FILES.quality, normalizeQuality),
      this.readJson(PROJECT_FILES.requirements, normalizeRequirements),
      this.readJson(PROJECT_FILES.risks, normalizeRisks),
      this.listAdrs(),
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

  async listAdrs(): Promise<Adr[]> {
    for (const key of [...this.problemMap.keys()]) {
      if (key.startsWith("decisions/")) this.problemMap.delete(key);
    }
    // A README or index in the folder describes the decisions; it is not one, and saving it would restructure it.
    const files = this.list("decisions", [".md"]).filter((file) => !NOT_A_DECISION.test(file.name));
    const adrs = await Promise.all(
      files.map(async (file) => {
        const { adr, problem } = parseAdr(file.name, await this.app.vault.cachedRead(file), parseYaml);
        if (problem) this.problemMap.set(`decisions/${file.name}`, problem);
        return adr;
      }),
    );
    return adrs.sort((a, b) => b.id.localeCompare(a.id));
  }

  async readAdr(fileName: string): Promise<Adr> {
    const file = this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    return parseAdr(fileName, await this.app.vault.cachedRead(file), parseYaml).adr;
  }

  /** Runs mutating operations one at a time, so overlapping saves can't race (e.g. both picking the same ADR number). */
  private serialize<T>(work: () => Promise<T>): Promise<T> {
    // A project folder renamed or deleted under an open tab must not be recreated by a late save.
    const guarded = () => {
      if (!this.file(PROJECT_FILES.meta)) return Promise.reject(new Error(NOT_A_PROJECT));
      return work();
    };
    const next = this.queue.then(guarded, guarded);
    this.queue = next.catch(() => undefined);
    return next;
  }

  saveAdr(input: Adr): Promise<Adr> {
    return this.serialize(() => this.doSaveAdr(input));
  }

  deleteAdr(fileName: string): Promise<void> {
    return this.serialize(() => this.doDeleteAdr(fileName));
  }

  updateMeta(name: string, description: string): Promise<ProjectMeta> {
    return this.serialize(() => this.doUpdateMeta(name, description));
  }

  private async doSaveAdr(input: Adr): Promise<Adr> {
    await this.assertKnownFormat();
    const title = input.title.trim();
    if (!title) throw new Error("Decision title is required");
    const existing = await this.listAdrs();
    let fileName = input.fileName;
    let id = input.id;
    if (!fileName) {
      id = nextAdrId([...existing, ...[...(await this.retiredIds())].map((retired) => ({ id: retired }))]);
      fileName = adrFileName(id, title);
      if (pathTaken(this.files, decisionPath(this.root, fileName))) {
        throw new Error("A decision with that file name already exists");
      }
    }
    const adrPath = decisionPath(this.root, fileName);
    // An open decision whose file was deleted meanwhile is not brought back by its editor's save.
    if (input.fileName && !this.app.vault.getFileByPath(adrPath)) throw new Error(GONE);
    const adr: Adr = {
      ...input,
      fileName,
      // A decision whose file name carries no number is numbered now, so that links to it are unambiguous.
      id: id || adrIdFromFileName(fileName) || nextAdrId([...existing, ...[...(await this.retiredIds())].map((retired) => ({ id: retired }))]),
      title,
      status: ADR_STATUSES.includes(input.status) ? input.status : "proposed",
      date: input.date || today(),
      tags: input.tags.map((tag) => tag.trim()).filter(Boolean),
    };
    const text = serializeAdr(adr, stringifyYaml);
    await this.writeText(`decisions/${fileName}`, text);
    const previous = existing.find((item) => item.fileName === fileName);
    await this.rewriteDecision(releaseSupersede(previous, adr, existing));
    await this.rewriteDecision(applySupersede(adr, existing));
    await this.touchMeta();
    return parseAdr(fileName, text, parseYaml).adr;
  }

  /**
   * Writes another decision back after a supersede changed it. Never one whose frontmatter could not be parsed (that
   * would discard it), nor one that was deleted meanwhile (writing it would bring it back).
   */
  private async rewriteDecision(adr: Adr | null): Promise<void> {
    if (!adr || this.problemMap.has(`decisions/${adr.fileName}`)) return;
    if (!this.app.vault.getFileByPath(decisionPath(this.root, adr.fileName))) return;
    await this.writeText(`decisions/${adr.fileName}`, serializeAdr(adr, stringifyYaml));
  }

  private async doDeleteAdr(fileName: string): Promise<void> {
    await this.assertKnownFormat();
    const file = this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    const deleted = parseAdr(fileName, await this.app.vault.cachedRead(file), parseYaml).adr;
    const others = (await this.listAdrs()).filter((item) => item.fileName !== fileName);
    await trashOrThrow(this.app, file);
    // What it superseded is no longer superseded by it.
    await this.rewriteDecision(releaseSupersede(deleted, null, others));
    if (deleted.id) await this.retire(deleted.id);
    await this.touchMeta();
  }

  private async doUpdateMeta(name: string, description: string): Promise<ProjectMeta> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    return this.changeMeta((current) => ({ ...current, name: trimmed, description: description.trim(), updated: new Date().toISOString() }));
  }

  listDiagrams(): DiagramInfo[] {
    return this.listTree("diagrams", DIAGRAM_EXTENSIONS)
      .filter((file) => isValidDiagramFileName(file.name))
      .map((file) => this.diagramInfo(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  diagramFile(fileName: string): TFile | null {
    if (!isValidDiagramPath(fileName)) return null;
    return this.file(`diagrams/${fileName}`);
  }

  async readDiagram(fileName: string): Promise<DiagramDoc> {
    const file = this.existingDiagram(fileName);
    return { ...this.diagramInfo(file), source: await this.app.vault.read(file) };
  }

  createDiagram(title: string, type: string, source: string, folder = ""): Promise<DiagramDoc> {
    return this.serialize(async () => {
      if (!isDiagramType(type)) throw new Error("Choose a supported diagram type");
      this.requireFolder("diagrams", folder);
      const fileName = joinPath(folder, diagramFileName(title, type, (name) => pathTaken(this.files, projectPath(this.root, `diagrams/${joinPath(folder, name)}`))));
      await this.writeText(`diagrams/${fileName}`, withTrailingNewline(source));
      await this.touchMeta();
      return this.readDiagram(fileName);
    });
  }

  saveDiagramSource(fileName: string, source: string): Promise<DiagramDoc> {
    return this.serialize(async () => {
      const file = this.existingDiagram(fileName);
      const text = withTrailingNewline(source);
      await this.app.vault.process(file, () => text);
      await this.touchMeta();
      return { ...this.diagramInfo(file), source: text };
    });
  }

  deleteDiagram(fileName: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.existingDiagram(fileName);
      await trashOrThrow(this.app, file);
      await this.touchMeta((selection) => withReportRemoved(selection, "diagram", (path) => path === fileName));
    });
  }

  /** Renames a diagram to `title`, keeping its folder and type, and returns its new path. */
  renameDiagram(fileName: string, title: string): Promise<string> {
    return this.serialize(() => {
      const file = this.existingDiagram(fileName);
      return this.renameItem("diagrams", file, fileName, diagramExtension(diagramTypeForFile(file.name)!), "diagram", title);
    });
  }

  /** Moves a diagram into `folder` ("" for the top level) and returns its new path. */
  moveDiagram(fileName: string, folder: string): Promise<string> {
    return this.serialize(() => this.moveItem("diagrams", this.existingDiagram(fileName), fileName, folder));
  }

  /** The user's folders under a module folder, as paths relative to it, sorted. */
  listFolders(module: FolderModule): string[] {
    const prefix = `${projectPath(this.root, module)}/`;
    return this.app.vault
      .getAllFolders()
      .filter((folder) => folder.path.startsWith(prefix))
      .map((folder) => folder.path.slice(prefix.length))
      .filter((path) => isValidFolderPath(path, module !== "notes"))
      .sort((a, b) => a.localeCompare(b));
  }

  /** Creates a folder inside `parent` ("" for the top level) and returns its path under the module folder. */
  createFolder(module: FolderModule, parent: string, name: string): Promise<string> {
    return this.serialize(async () => {
      this.requireFolder(module, parent);
      const trimmed = newFolderName(parent, name, module !== "notes");
      const path = joinPath(parent, trimmed);
      const vaultPath = this.folderPath(module, path);
      const taken =
        this.app.vault.getAbstractFileByPath(vaultPath) !== null ||
        this.listFolders(module).some((existing) => existing.toLowerCase() === path.toLowerCase());
      if (taken) throw new Error(`"${trimmed}" already exists there`);
      await ensureFolder(this.app, vaultPath);
      await this.touchMeta();
      return path;
    });
  }

  /**
   * Renames a folder, keeping it where it is, and returns its new path under the module folder. Everything in it
   * comes along. renameFile rather than vault.rename, so Obsidian updates links to the files in it.
   */
  renameFolder(module: FolderModule, folder: string, name: string): Promise<string> {
    return this.serialize(async () => {
      if (!folder) throw new Error(FOLDER_GONE);
      this.requireFolder(module, folder);
      const parent = folderOf(folder);
      const trimmed = newFolderName(parent, name, module !== "notes");
      if (trimmed === baseName(folder)) return folder;
      const path = joinPath(parent, trimmed);
      const taken = this.listFolders(module).some((existing) => existing.toLowerCase() === path.toLowerCase() && existing !== folder);
      // A change of case only is the folder itself, which Obsidian renames in place.
      const there = this.app.vault.getAbstractFileByPath(this.folderPath(module, path));
      if (taken || (there !== null && path.toLowerCase() !== folder.toLowerCase())) throw new Error(`"${trimmed}" already exists there`);
      const target = this.app.vault.getFolderByPath(this.folderPath(module, folder));
      if (!target) throw new Error(FOLDER_GONE);
      const from = this.folderPath(module, folder);
      const to = this.folderPath(module, path);
      // Report entries of the notes inside follow them to the new folder.
      const before = module === "notes" ? await this.reportEntriesOf(this.projectNoteFiles().filter((note) => isUnder(note.path, from)).map((note) => note.path)) : new Map<string, string[]>();
      await this.app.fileManager.renameFile(target, to);
      await this.followMovedNotes([...before].map(([old, entries]) => ({ entries, to: renamedPath(old, from, to) })));
      const kind = reportKindOf(module);
      await this.touchMeta(kind ? (selection) => withReportFolderRenamed(selection, kind, folder, path) : undefined);
      return path;
    });
  }

  /**
   * Deletes a folder and everything in it, to the trash as the user's Obsidian setting says. Every diagram or
   * sketch inside it, at any depth, goes with it.
   */
  deleteFolder(module: FolderModule, folder: string): Promise<void> {
    return this.serialize(async () => {
      if (!folder) throw new Error(FOLDER_GONE);
      this.requireFolder(module, folder);
      const target = this.app.vault.getFolderByPath(this.folderPath(module, folder));
      if (!target) throw new Error(FOLDER_GONE);
      // Report entries of the notes inside go with them, as when one note is deleted.
      const inside = module === "notes" ? this.projectNoteFiles().filter((note) => isUnder(note.path, target.path)).map((note) => note.path) : [];
      const stale = [...(await this.reportEntriesOf(inside)).values()].flat();
      await trashOrThrow(this.app, target);
      if (stale.length) await this.updateNotesIndex((index) => ({ ...index, report: index.report.filter((entry) => !stale.includes(entry)) }));
      else {
        const kind = reportKindOf(module);
        await this.touchMeta(kind ? (selection) => withReportRemoved(selection, kind, (path) => isUnder(path, folder)) : undefined);
      }
    });
  }

  /** How many files of any kind are in a folder, at any depth: what deleting it would trash. */
  folderFileCount(module: FolderModule, folder: string): number {
    const path = this.folderPath(module, folder);
    return this.app.vault.getFiles().filter((file) => isUnder(file.path, path)).length;
  }

  /** The vault path of a folder under a module folder ("" for the module folder itself). */
  folderPath(module: FolderModule, folder = ""): string {
    if (!isValidFolderPath(folder, module !== "notes")) throw new Error(FOLDER_GONE);
    return projectPath(this.root, joinPath(module, folder));
  }

  /** Throws unless `folder` is the top level or an existing folder of the module. */
  requireFolder(module: FolderModule, folder: string): void {
    const path = this.folderPath(module, folder);
    if (folder && !this.app.vault.getFolderByPath(path)) throw new Error(FOLDER_GONE);
  }

  /** Renames within the folder, to the slug of `title`. renameFile rather than vault.rename, so Obsidian updates links. */
  private async renameItem(module: FolderModule, file: TFile, fileName: string, extension: string, noun: string, title: string): Promise<string> {
    const name = renamedFileName(title, extension, noun);
    if (name === baseName(fileName)) return fileName;
    const target = joinPath(folderOf(fileName), name);
    const path = projectPath(this.root, `${module}/${target}`);
    if (pathTaken(this.files, path, file.path)) throw new Error(`A ${noun} named ${name} already exists in that folder`);
    await this.app.fileManager.renameFile(file, path);
    await this.touchMeta(this.reportFollowing(module, [{ from: fileName, to: target }]));
    return target;
  }

  /** Moves without renaming. renameFile rather than vault.rename, so Obsidian updates links to the file. */
  private async moveItem(module: FolderModule, file: TFile, fileName: string, folder: string): Promise<string> {
    this.requireFolder(module, folder);
    if (folderOf(fileName) === folder) return fileName;
    const target = joinPath(folder, baseName(fileName));
    const path = projectPath(this.root, `${module}/${target}`);
    if (pathTaken(this.files, path, file.path)) throw new Error(`That folder already has a file named ${file.name}`);
    await this.app.fileManager.renameFile(file, path);
    await this.touchMeta(this.reportFollowing(module, [{ from: fileName, to: target }]));
    return target;
  }

  /** The diagrams chosen for the report: all of them until a choice has been made. */
  async reportDiagrams(): Promise<DiagramInfo[]> {
    return inReport((await this.readMeta()).report, "diagram", this.listDiagrams());
  }

  /** The sketches chosen for the report: all of them until a choice has been made. */
  async reportSketches(): Promise<SketchInfo[]> {
    return inReport((await this.readMeta()).report, "sketch", this.listSketches());
  }

  /** What a diagram or sketch's rename or move does to the report's list; nothing for notes, which have their own. */
  private reportFollowing(module: FolderModule, moves: { from: string; to: string }[]) {
    const kind = reportKindOf(module);
    return kind ? (selection: ReportSelection | undefined) => withReportMoves(selection, kind, moves) : undefined;
  }

  /** Puts a diagram or sketch in the report, or takes it out. The first choice writes the list of everything else as it is. */
  setReportIncluded(kind: ReportKind, fileName: string, include: boolean): Promise<void> {
    return this.serialize(async () => {
      if (kind === "diagram") this.existingDiagram(fileName);
      else this.existingSketch(fileName);
      const all = (kind === "diagram" ? this.listDiagrams() : this.listSketches()).map((info) => info.fileName);
      // Not touchMeta, which ignores a failed save: the user asked for this one, so a failure must reach them.
      await this.changeMeta((meta) => ({ ...meta, updated: new Date().toISOString(), report: withReportChoice(meta.report, kind, all, fileName, include) }));
    });
  }

  listSketches(): SketchInfo[] {
    return this.listTree("sketches", [SKETCH_EXTENSION])
      .filter((file) => isValidSketchFileName(file.name))
      .map((file) => this.sketchInfo(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  async readSketch(fileName: string): Promise<SketchDoc> {
    const file = this.existingSketch(fileName);
    const text = await this.app.vault.read(file);
    const parsed = parseSketch(text);
    return { ...this.sketchInfo(file), text, snapshot: parsed.snapshot, ...(parsed.problem ? { problem: parsed.problem } : {}) };
  }

  createSketch(title: string, folder = ""): Promise<SketchDoc> {
    return this.serialize(async () => {
      this.requireFolder("sketches", folder);
      const fileName = joinPath(folder, sketchFileName(title, (name) => pathTaken(this.files, projectPath(this.root, `sketches/${joinPath(folder, name)}`))));
      await this.writeText(`sketches/${fileName}`, "{}\n");
      await this.touchMeta();
      return this.readSketch(fileName);
    });
  }

  saveSketch(fileName: string, text: string): Promise<SketchDoc> {
    return this.serialize(async () => {
      const file = this.existingSketch(fileName);
      await this.app.vault.process(file, () => text);
      await this.touchMeta();
      const parsed = parseSketch(text);
      return { ...this.sketchInfo(file), text, snapshot: parsed.snapshot, ...(parsed.problem ? { problem: parsed.problem } : {}) };
    });
  }

  deleteSketch(fileName: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.existingSketch(fileName);
      await trashOrThrow(this.app, file);
      await this.touchMeta((selection) => withReportRemoved(selection, "sketch", (path) => path === fileName));
    });
  }

  /** Renames a sketch to `title`, keeping its folder, and returns its new path. */
  renameSketch(fileName: string, title: string): Promise<string> {
    return this.serialize(() => this.renameItem("sketches", this.existingSketch(fileName), fileName, SKETCH_EXTENSION, "sketch", title));
  }

  /** Moves a sketch into `folder` ("" for the top level) and returns its new path. */
  moveSketch(fileName: string, folder: string): Promise<string> {
    return this.serialize(() => this.moveItem("sketches", this.existingSketch(fileName), fileName, folder));
  }

  private existingSketch(fileName: string): TFile {
    if (!isValidSketchPath(fileName)) throw new Error(SKETCH_INVALID);
    const file = this.file(`sketches/${fileName}`);
    if (!file) throw new Error(SKETCH_GONE);
    return file;
  }

  private sketchInfo(file: TFile): SketchInfo {
    const fileName = this.pathUnder("sketches", file);
    return { fileName, title: sketchTitle(file.name), updatedAt: file.stat.mtime };
  }

  /** Project notes: .md files under notes/ at any depth, except the index and dot files or folders. */
  /** A Markdown note: `.md`, but not an Excalidraw drawing (`*.excalidraw.md`), whose text is compressed scene data. */
  private isNoteFile(file: TFile): boolean {
    return file.extension === "md" && !file.name.toLowerCase().endsWith(".excalidraw.md");
  }

  /**
   * The index entry for a note: its full vault path, not the shortest link text, so a note created later with the
   * same name (for example in notes/, next to the index) can't take the link over.
   */
  private indexEntry(file: TFile): string {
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
    if (paths.length === 0 || !this.file(NOTES_INDEX)) return found;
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

  private projectNoteFiles(): TFile[] {
    const prefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const index = projectPath(this.root, NOTES_INDEX);
    return this.app.vault.getFiles().filter((file) => {
      if (!file.path.startsWith(prefix) || file.path === index || !this.isNoteFile(file)) return false;
      return !file.path.slice(prefix.length).split("/").some((segment) => segment.startsWith("."));
    });
  }

  private isProjectNote(file: TFile): boolean {
    return this.projectNoteFiles().some((candidate) => candidate.path === file.path);
  }

  private indexPath(): string {
    return projectPath(this.root, NOTES_INDEX);
  }

  private resolveEntry(entry: string): TFile | null {
    const linkpath = linkpathOf(entry);
    if (!linkpath) return null;
    const file = this.app.metadataCache.getFirstLinkpathDest(linkpath, this.indexPath());
    return file && this.isNoteFile(file) ? file : null;
  }

  /**
   * Reads the index. `unreadable` is this read's own verdict, so a caller about to write need not consult the
   * shared `unreadable` set, which an overlapping read may have changed in the meantime.
   */
  private async readNotesIndex(): Promise<{ index: NotesIndex; unreadable: boolean }> {
    this.problemMap.delete(NOTES_INDEX);
    this.unreadable.delete(NOTES_INDEX);
    const file = this.file(NOTES_INDEX);
    if (!file) return { index: { linked: [], report: [] }, unreadable: false };
    try {
      const { yaml } = splitFrontmatter(await this.app.vault.cachedRead(file));
      return { index: parseNotesIndex(yaml === null ? null : parseYaml(yaml)), unreadable: false };
    } catch (error) {
      this.problemMap.set(NOTES_INDEX, `${NOTES_INDEX} could not be read: ${errorText(error)}`);
      this.unreadable.add(NOTES_INDEX);
      return { index: { linked: [], report: [] }, unreadable: true };
    }
  }

  /** Applies `mutate` to the index's lists through processFrontMatter, creating the index first if needed. */
  private async updateNotesIndex(mutate: (index: NotesIndex) => NotesIndex): Promise<void> {
    if ((await this.readNotesIndex()).unreadable) throw new Error(cannotSave(NOTES_INDEX));
    let file = this.file(NOTES_INDEX);
    if (!file) {
      await this.writeText(NOTES_INDEX, `---\nlinked: []\nreport: []\n---\n${NOTES_INDEX_BODY}`);
      file = this.file(NOTES_INDEX);
      if (!file) throw new Error(cannotSave(NOTES_INDEX));
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      const next = mutate(parseNotesIndex(frontmatter));
      // Keep entries the index doesn't manage (hand-written paths, other values) instead of silently dropping them.
      const unmanaged = (value: unknown): unknown[] =>
        (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter(
          (entry) => typeof entry !== "string" || !linkpathOf(entry),
        );
      frontmatter.linked = [...next.linked, ...unmanaged(frontmatter.linked)];
      frontmatter.report = [...next.report, ...unmanaged(frontmatter.report)];
    });
    await this.touchMeta();
  }

  /** True when `entry` points at `key`: the same raw entry, or the same resolved vault path. */
  private entryMatches(entry: string, key: string): boolean {
    return entry === key || this.resolveEntry(entry)?.path === key;
  }

  private info(file: TFile, source: NoteInfo["source"], reportPaths: Set<string>): NoteInfo {
    const notesPrefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const parent = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    const folder = source === "project" ? (parent + "/").slice(notesPrefix.length).replace(/\/$/, "") : parent;
    return { path: file.path, title: file.basename, folder, updatedAt: file.stat.mtime, source, inReport: reportPaths.has(file.path) };
  }

  /** Resolved linked notes as of the last listNotes() call. noteFile() and linkCandidates() read it synchronously. */
  private lastLinked: TFile[] = [];

  async listNotes(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }> {
    const { index } = await this.readNotesIndex();
    const reportPaths = new Set(index.report.map((entry) => this.resolveEntry(entry)?.path).filter((p): p is string => !!p));
    const project = this.projectNoteFiles().map((file) => this.info(file, "project", reportPaths));
    const seen = new Set(project.map((note) => note.path));
    const linked: NoteInfo[] = [];
    const linkedFiles: TFile[] = [];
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
  noteFile(path: string): TFile | null {
    const file = this.app.vault.getFileByPath(path);
    if (!file || !this.isNoteFile(file)) return null;
    if (this.isProjectNote(file)) return file;
    return this.lastLinked.some((linked) => linked.path === path) ? file : null;
  }

  async readNote(path: string): Promise<string> {
    // Checked against this call's own listing, not the shared lastLinked cache an overlapping listing may replace.
    const { notes } = await this.listNotes();
    const file = notes.some((note) => note.path === path) ? this.app.vault.getFileByPath(path) : null;
    if (!file || !this.isNoteFile(file)) throw new Error(NOTE_GONE);
    return this.app.vault.cachedRead(file);
  }

  /** Creates a note in `folder` under notes/ ("" for the top level). */
  createNote(title: string, templateId: string, folder = ""): Promise<NoteInfo> {
    return this.serialize(async () => {
      this.requireFolder("notes", folder);
      const directory = folder ? `${NOTES_FOLDER}/${folder}` : NOTES_FOLDER;
      // The index's own name counts as taken even before the index exists (case-insensitively, as on macOS/Windows).
      const taken = (candidate: string) =>
        `${directory}/${candidate}`.toLowerCase() === NOTES_INDEX.toLowerCase() || pathTaken(this.files, projectPath(this.root, `${directory}/${candidate}`));
      const name = noteFileName(title, taken);
      await this.writeText(`${directory}/${name}`, noteContent(templateId, title, today(), stringifyYaml));
      await this.touchMeta();
      const file = this.file(`${directory}/${name}`);
      if (!file) throw new Error(NOTE_GONE);
      return this.info(file, "project", new Set());
    });
  }

  /**
   * Renames a project note from its new title, keeping its folder, and returns its new vault path. A report entry
   * for it follows.
   */
  renameNote(path: string, title: string): Promise<string> {
    return this.serialize(async () => {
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
    return this.serialize(async () => {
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

  private projectNote(path: string): TFile {
    const file = this.app.vault.getFileByPath(path);
    if (!file || !this.isProjectNote(file)) throw new Error(NOTE_GONE);
    return file;
  }

  /** renameFile rather than vault.rename, so Obsidian updates links to the note; its report entry is pointed at the new path too. */
  private async relocateNote(file: TFile, target: string): Promise<string> {
    const from = file.path;
    const before = await this.reportEntriesOf([from]);
    await this.app.fileManager.renameFile(file, target);
    await this.followMovedNotes([...before.values()].map((entries) => ({ entries, to: target })));
    await this.touchMeta();
    return target;
  }

  deleteNote(path: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.app.vault.getFileByPath(path);
      if (!file || !this.isProjectNote(file)) throw new Error(NOTE_GONE);
      // Read the report entries before trashing: once the file is gone, its wikilink no longer resolves to `path`.
      const index = this.file(NOTES_INDEX) ? (await this.readNotesIndex()).index : null;
      const stale = index ? index.report.filter((entry) => this.entryMatches(entry, path)) : [];
      await trashOrThrow(this.app, file);
      if (stale.length) {
        await this.updateNotesIndex((current) => ({ ...current, report: current.report.filter((entry) => !stale.includes(entry)) }));
      } else {
        await this.touchMeta();
      }
    });
  }

  linkNote(path: string): Promise<void> {
    return this.serialize(async () => {
      // Refuse paths inside the project before looking the file up, so the reason is the same whether or not it exists.
      if (normalizePath(path).startsWith(`${this.root}/`)) throw new Error("Choose a note outside this project");
      const file = this.app.vault.getFileByPath(path);
      if (!file || !this.isNoteFile(file)) throw new Error(NOTE_GONE);
      const entry = this.indexEntry(file);
      await this.updateNotesIndex((index) =>
        index.linked.some((existing) => this.entryMatches(existing, file.path)) ? index : { ...index, linked: [...index.linked, entry] },
      );
      await this.listNotes();
    });
  }

  unlinkNote(key: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateNotesIndex((index) => ({
        linked: index.linked.filter((entry) => !this.entryMatches(entry, key)),
        report: index.report.filter((entry) => !this.entryMatches(entry, key)),
      }));
      await this.listNotes();
    });
  }

  setInReport(key: string, include: boolean): Promise<void> {
    return this.serialize(async () => {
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

  linkCandidates(): TFile[] {
    const linked = new Set(this.lastLinked.map((file) => file.path));
    return this.app.vault
      .getFiles()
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
          linktext: this.app.metadataCache.fileToLinktext(file, from, true),
          path: file.path,
          markdown: await this.app.vault.cachedRead(file),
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
    return isAllowedExport(relative) && this.file(relative) !== null;
  }

  /** Writes a diagram export or report file. Only the fixed export locations are allowed (C-1). */
  writeExport(relative: string, data: ArrayBuffer | string): Promise<TFile> {
    return this.serialize(async () => {
      if (!isAllowedExport(relative)) throw new Error("Export path is not allowed");
      const path = projectPath(this.root, relative);
      const existing = this.app.vault.getFileByPath(path);
      if (existing) {
        if (typeof data === "string") await this.app.vault.modify(existing, data);
        else await this.app.vault.modifyBinary(existing, data);
        return existing;
      }
      await ensureFolder(this.app, path.slice(0, path.lastIndexOf("/")));
      return typeof data === "string" ? this.app.vault.create(path, data) : this.app.vault.createBinary(path, data);
    });
  }

  private existingDiagram(fileName: string): TFile {
    if (!isValidDiagramPath(fileName)) throw new Error(DIAGRAM_INVALID);
    const file = this.file(`diagrams/${fileName}`);
    if (!file) throw new Error(DIAGRAM_GONE);
    return file;
  }

  private diagramInfo(file: TFile): DiagramInfo {
    const fileName = this.pathUnder("diagrams", file);
    return { fileName, title: diagramTitle(file.name), type: diagramTypeForFile(file.name) ?? "", updatedAt: file.stat.mtime };
  }

  adrFile(fileName: string): TFile | null {
    try {
      return this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    } catch {
      return null;
    }
  }

  /** Calls onChange (debounced) after any create/modify/delete/rename under the root. */
  watch(onChange: () => void, delayMs = 300): () => void {
    const prefix = `${this.root}/`;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hit = (file: TAbstractFile, oldPath?: string) => {
      const inside = file.path.startsWith(prefix) || (typeof oldPath === "string" && oldPath.startsWith(prefix));
      if (!inside) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChange();
      }, delayMs);
    };
    const vault = this.app.vault;
    const refs = [
      vault.on("create", (file) => hit(file)),
      vault.on("modify", (file) => hit(file)),
      vault.on("delete", (file) => hit(file)),
      vault.on("rename", (file, oldPath) => hit(file, oldPath)),
    ];
    return () => {
      if (timer) clearTimeout(timer);
      for (const ref of refs) vault.offref(ref);
    };
  }

  private file(relative: string): TFile | null {
    return this.app.vault.getFileByPath(projectPath(this.root, relative));
  }

  private list(folder: string, extensions: string[]): TFile[] {
    const prefix = `${projectPath(this.root, folder)}/`;
    return this.app.vault
      .getFiles()
      .filter((file) => {
        if (!file.path.startsWith(prefix)) return false;
        const rest = file.path.slice(prefix.length);
        return !rest.includes("/") && !file.name.startsWith(".") && extensions.some((ext) => file.name.endsWith(ext));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private pathUnder(module: FolderModule, file: TFile): string {
    return file.path.slice(projectPath(this.root, module).length + 1);
  }

  /** A module's files at any depth, leaving out exports and anything in a dot folder. */
  private listTree(module: FolderModule, extensions: string[]): TFile[] {
    const prefix = `${projectPath(this.root, module)}/`;
    return this.app.vault
      .getFiles()
      .filter((file) => {
        if (!file.path.startsWith(prefix) || file.name.startsWith(".")) return false;
        return isValidFolderPath(folderOf(file.path.slice(prefix.length))) && extensions.some((ext) => file.name.endsWith(ext));
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  private async readJson<T>(relative: string, normalize: (value: unknown) => T): Promise<T> {
    this.problemMap.delete(relative);
    this.unreadable.delete(relative);
    const file = this.file(relative);
    if (!file) return normalize(null);
    try {
      const parsed: unknown = parseJsonText(await this.app.vault.cachedRead(file));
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
  private async updateDoc<T>(relative: string, normalize: (value: unknown) => T, mutate: (doc: T) => T): Promise<T> {
    if (this.unreadable.has(relative)) throw new Error(cannotSave(relative));
    await this.assertKnownFormat();
    const existing = this.file(relative);
    let result: T | undefined;
    if (!existing) {
      result = mutate(normalize(null));
      await this.writeText(relative, json(result));
    } else {
      await this.app.vault.process(existing, (data) => {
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

  /** Saves a principle by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertPrinciple(item: Principle, options: { isNew?: boolean } = {}): Promise<Principle> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Principle name is required");
      if (!item.statement.trim()) throw new Error("Principle statement is required");
      let saved = item;
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<PrinciplesDoc>(PROJECT_FILES.principles, normalizePrinciples, (d) => {
        if (options.isNew) saved = { ...item, id: freeId(item.id, d.items, (items) => blankPrinciple(items).id, retired) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  /** Saves a compliance review by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertReview(item: ComplianceReview, options: { isNew?: boolean } = {}): Promise<ComplianceReview> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Review name is required");
      let saved: ComplianceReview = {
        ...item,
        name: item.name.trim(),
        date: item.date.trim(),
        reviewer: item.reviewer.trim(),
        // The outcome only means something once the review is done.
        outcome: item.status === "done" ? item.outcome : "not-assessed",
      };
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<ReviewsDoc>(PROJECT_FILES.reviews, normalizeReviews, (d) => {
        if (options.isNew) saved = { ...saved, id: freeId(saved.id, d.items, (items) => blankReview(items).id, retired) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteReview(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<ReviewsDoc>(PROJECT_FILES.reviews, normalizeReviews, (d) => ({ items: removeById(d.items, id) }));
      await this.retire(id);
    });
  }

  /** Saves a change request by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertChangeRequest(item: ChangeRequest, options: { isNew?: boolean } = {}): Promise<ChangeRequest> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Change request name is required");
      let saved: ChangeRequest = { ...item, name: item.name.trim(), source: item.source.trim(), raisedOn: item.raisedOn.trim() };
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<ChangeRequestsDoc>(PROJECT_FILES.changeRequests, normalizeChangeRequests, (d) => {
        if (options.isNew) saved = { ...saved, id: freeId(saved.id, d.items, (items) => blankChangeRequest(items).id, retired) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteChangeRequest(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<ChangeRequestsDoc>(PROJECT_FILES.changeRequests, normalizeChangeRequests, (d) => ({ items: removeById(d.items, id) }));
      await this.retire(id);
    });
  }

  /** Saves a stakeholder by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertStakeholder(item: Stakeholder, options: { isNew?: boolean } = {}): Promise<Stakeholder> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Stakeholder name is required");
      let saved = item;
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<StakeholdersDoc>(PROJECT_FILES.stakeholders, normalizeStakeholders, (d) => {
        if (options.isNew) saved = { ...item, id: freeId(item.id, d.items, (items) => blankStakeholder(items).id, retired) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteStakeholder(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<StakeholdersDoc>(PROJECT_FILES.stakeholders, normalizeStakeholders, (d) => ({ items: removeById(d.items, id) }));
      await this.retire(id);
    });
  }

  /** Saves a work package by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertWorkPackage(item: WorkPackage, options: { isNew?: boolean } = {}): Promise<WorkPackage> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Work package name is required");
      let saved = item;
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<RoadmapDoc>(PROJECT_FILES.roadmap, normalizeRoadmap, (d) => {
        if (options.isNew) saved = { ...item, id: freeId(item.id, d.workPackages, (items) => blankWorkPackage(items).id, retired) };
        saved = {
          ...saved,
          name: saved.name.trim(),
          owner: saved.owner.trim(),
          dependsOn: saved.dependsOn.filter((id) => id !== saved.id),
        };
        return { ...d, workPackages: replaceById(d.workPackages, saved) };
      });
      return doc.workPackages.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteWorkPackage(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RoadmapDoc>(PROJECT_FILES.roadmap, normalizeRoadmap, (d) => ({ ...d, workPackages: removeById(d.workPackages, id) }));
      await this.retire(id);
    });
  }

  /** Saves a transition by id; a new one goes last in the order. */
  upsertTransition(item: Transition, options: { isNew?: boolean } = {}): Promise<Transition> {
    return this.serialize(async () => {
      if (!item.name.trim()) throw new Error("Transition name is required");
      let saved = { ...item, name: item.name.trim(), timing: item.timing.trim() };
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<RoadmapDoc>(PROJECT_FILES.roadmap, normalizeRoadmap, (d) => {
        if (options.isNew) saved = { ...saved, id: freeId(saved.id, d.transitions, (items) => blankTransition(items).id, retired) };
        return { ...d, transitions: replaceById(d.transitions, saved) };
      });
      return doc.transitions.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  /** Removes a transition; its work packages become unscheduled. */
  deleteTransition(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RoadmapDoc>(PROJECT_FILES.roadmap, normalizeRoadmap, (d) => ({
        ...d,
        transitions: removeById(d.transitions, id),
        workPackages: d.workPackages.map((item) => (item.transitionId === id ? { ...item, transitionId: "" } : item)),
      }));
      await this.retire(id);
    });
  }

  moveTransition(id: string, toIndex: number): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RoadmapDoc>(PROJECT_FILES.roadmap, normalizeRoadmap, (d) => ({ ...d, transitions: moveById(d.transitions, id, toIndex) }));
    });
  }

  /** Saves the project's vision and scope, the one document in vision/vision.json. */
  saveVision(doc: VisionDoc): Promise<VisionDoc> {
    return this.serialize(() => this.updateDoc<VisionDoc>(PROJECT_FILES.vision, normalizeVision, () => normalizeVision(doc)));
  }

  deletePrinciple(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<PrinciplesDoc>(PROJECT_FILES.principles, normalizePrinciples, (d) => ({ items: removeById(d.items, id) }));
      await this.retire(id);
    });
  }

  /**
   * Saves a requirement by id. With `isNew`, an id already taken on disk (another tab or a sync got there first)
   * is renumbered instead of overwriting that item; the returned item carries the id actually stored.
   */
  upsertRequirement(item: Requirement, options: { isNew?: boolean } = {}): Promise<Requirement> {
    return this.serialize(async () => {
      if (!item.statement.trim()) throw new Error("Requirement statement is required");
      let saved = item;
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<RequirementsDoc>(PROJECT_FILES.requirements, normalizeRequirements, (d) => {
        if (options.isNew) {
          saved = { ...item, id: freeId(item.id, d.items, (items) => blankRequirement(item.type, items).id, retired) };
        }
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteRequirement(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RequirementsDoc>(PROJECT_FILES.requirements, normalizeRequirements, (d) => ({
        items: removeById(d.items, id),
      }));
      await this.retire(id);
    });
  }

  upsertQualityItem(item: QualityItem): Promise<QualityItem> {
    return this.serialize(async () => {
      const doc = await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => ({
        ...d,
        items: replaceById(d.items, item),
      }));
      return doc.items.find((existing) => existing.id === item.id) ?? item;
    });
  }

  deleteQualityItem(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => ({
        ...d,
        items: removeById(d.items, id),
      }));
    });
  }

  /** Moves a characteristic to `toIndex` in the ranking. The list order is the rank, so this is the only write. */
  moveQualityItem(id: string, toIndex: number): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => ({
        ...d,
        items: moveById(d.items, id, toIndex),
      }));
    });
  }

  /** Trade-off notes are keyed by their (leftId, rightId) pair, as in the app; an existing note keeps its id. */
  upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote> {
    return this.serialize(async () => {
      let saved = note;
      await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => {
        const existing = d.tradeoffs.find((t) => t.leftId === note.leftId && t.rightId === note.rightId);
        saved = { ...note, id: existing?.id ?? note.id };
        const others = d.tradeoffs.filter((t) => !(t.leftId === note.leftId && t.rightId === note.rightId));
        return { ...d, tradeoffs: [...others, saved] };
      });
      return saved;
    });
  }

  /** Saves a risk by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertRisk(risk: ArchitectureRisk, options: { isNew?: boolean } = {}): Promise<ArchitectureRisk> {
    return this.serialize(async () => {
      if (!risk.name.trim()) throw new Error("Risk name is required");
      let saved = risk;
      const retired = await this.retiredIds();
      const doc = await this.updateDoc<RisksDoc>(PROJECT_FILES.risks, normalizeRisks, (d) => {
        if (options.isNew) saved = { ...risk, id: freeId(risk.id, d.items, (items) => blankRisk(items).id, retired) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteRisk(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RisksDoc>(PROJECT_FILES.risks, normalizeRisks, (d) => ({ items: removeById(d.items, id) }));
      await this.retire(id);
    });
  }

  setPrimaryStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.serialize(async () => {
      if (styleId && !styleById(styleId)) throw new Error("Choose a style from the catalog");
      return this.updateArchitecture((d) => ({ ...d, primaryStyleId: styleId }));
    });
  }

  /** Records the style the system has today; empty clears it. */
  setBaselineStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.serialize(async () => {
      if (styleId && !styleById(styleId)) throw new Error("Choose a style from the catalog");
      return this.updateArchitecture((d) => ({ ...d, baselineStyleId: styleId }));
    });
  }

  setIntegrationPattern(value: string): Promise<ArchitectureDoc> {
    return this.serialize(() => this.updateArchitecture((d) => ({ ...d, integrationPattern: value })));
  }

  upsertBlock(block: BuildingBlock): Promise<BuildingBlock> {
    return this.serialize(async () => {
      const saved: BuildingBlock = {
        ...block,
        name: block.name.trim(),
        responsibility: block.responsibility.trim(),
        technology: block.technology.trim(),
        change: block.change.trim(),
        dependsOn: block.dependsOn.filter((id) => id !== block.id),
      };
      if (!saved.name) throw new Error("Block name is required");
      // Older versions would erase a domain they do not know, so the project says it needs this one first.
      const raised = saved.domain === "business" ? await this.requireFormat(BUSINESS_FORMAT) : null;
      try {
        const doc = await this.updateArchitecture((d) => ({ ...d, blocks: replaceById(d.blocks, saved) }));
        return doc.blocks.find((existing) => existing.id === saved.id) ?? saved;
      } catch (error) {
        // The block was refused (an unreadable system.json, entries that would be dropped): do not leave the project
        // stamped for a block it does not have, which older versions could then no longer edit.
        if (raised !== null) await this.changeMeta((meta) => (meta.schemaVersion === BUSINESS_FORMAT ? { ...meta, schemaVersion: raised } : meta)).catch(() => undefined);
        throw error;
      }
    });
  }

  removeBlock(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateArchitecture((d) => ({
        ...d,
        blocks: removeById(d.blocks, id).map((b) => ({ ...b, dependsOn: b.dependsOn.filter((dep) => dep !== id) })),
      }));
    });
  }

  private updateArchitecture(mutate: (doc: ArchitectureDoc) => ArchitectureDoc): Promise<ArchitectureDoc> {
    return this.updateDoc<ArchitectureDoc>(PROJECT_FILES.architecture, normalizeArchitecture, mutate);
  }

  /** Refuses to edit a project a newer format wrote: this version may not understand what it would be changing. */
  private async assertKnownFormat(): Promise<void> {
    const file = this.file(PROJECT_FILES.meta);
    if (file && isNewerFormat(parsedOr(await this.app.vault.cachedRead(file), null))) throw new Error(NEWER_FORMAT);
  }

  /** Ids of items that were deleted (see `ProjectMeta.retiredIds`). */
  private async retiredIds(): Promise<Set<string>> {
    try {
      return new Set((await this.readMeta()).retiredIds);
    } catch {
      // An unreadable architect.json is reported on load; numbering falls back to the items that exist.
      return new Set();
    }
  }

  /** Remembers that `id` belonged to an item that is gone, best-effort like touchMeta: the delete has happened. */
  private async retire(id: string): Promise<void> {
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
  private async requireFormat(version: number): Promise<number | null> {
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
  private async changeMeta(change: (current: ProjectMeta) => ProjectMeta): Promise<ProjectMeta> {
    if (this.unreadable.has(PROJECT_FILES.meta)) {
      throw new Error(cannotSave(PROJECT_FILES.meta));
    }
    const file = this.file(PROJECT_FILES.meta);
    if (!file) throw new Error(NOT_A_PROJECT);
    let result!: ProjectMeta;
    await this.app.vault.process(file, (data) => {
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

  private async writeText(relative: string, text: string): Promise<void> {
    const path = projectPath(this.root, relative);
    const existing = this.app.vault.getFileByPath(path);
    if (existing) {
      await this.app.vault.process(existing, () => text);
      return;
    }
    const parent = path.slice(0, path.lastIndexOf("/"));
    await ensureFolder(this.app, parent);
    await this.app.vault.create(path, text);
  }

  /**
   * Best-effort: bumps architect.json's `updated` after a data write. A failure here must not fail the save,
   * since the data is already on disk and a retry would write it again (e.g. a duplicate new item).
   */
  /** Stamps the project as changed; `report` also updates the diagrams and sketches chosen for the report. */
  private async touchMeta(report?: (selection: ReportSelection | undefined) => ReportSelection | undefined): Promise<void> {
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

  private async writeScaffold(name: string, description: string): Promise<void> {
    for (const folder of PROJECT_FOLDERS) await ensureFolder(this.app, projectPath(this.root, folder));
    const now = new Date().toISOString();
    await this.writeText(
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
      if (!this.file(relative)) await this.writeText(relative, json(value));
    }
  }
}
