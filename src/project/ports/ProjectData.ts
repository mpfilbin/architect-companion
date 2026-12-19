import type { Principle } from "../../principles/model/principles";
import type { FileEntry } from "../../kernel/ports/FileSystem";
import type { DiagramDoc, DiagramInfo } from "../../domain/diagrams";
import type { MissingNote, NoteInfo } from "../../domain/notes";
import type { ReportKind } from "../../domain/report-inclusion";
import type { SketchDoc, SketchInfo } from "../../domain/sketches";
import type {
  Adr,
  ArchitectureDoc,
  ArchitectureRisk,
  BuildingBlock,
  ChangeRequest,
  ComplianceReview,
  ProjectMeta,
  ProjectSnapshot,
  QualityItem,
  Requirement,
  Stakeholder,
  TradeoffNote,
  Transition,
  VisionDoc,
  WorkPackage,
} from "../../domain/types";
import type { ProjectReader } from "./ProjectReader";

/** The folders a project keeps its user-made files in. */
export type FolderModule = "diagrams" | "sketches" | "notes";

/** A note chosen for the report, resolved: its text, and the link text relative to where the report is written. */
export interface ReportNote {
  title: string;
  missing: boolean;
  linktext: string;
  path: string | null;
  markdown: string;
}

/**
 * Everything the screens do with one project's files: read it, change it, and write exports next to it. It
 * extends the read-only `ProjectReader` with the project's documents, diagrams, sketches, notes and folders.
 * `ProjectStore` is the implementation; tests can stand in with their own.
 */
export interface ProjectData extends ProjectReader {
  loadAll(): Promise<ProjectSnapshot>;
  listAdrs(): Promise<Adr[]>;
  readAdr(fileName: string): Promise<Adr>;
  saveAdr(input: Adr): Promise<Adr>;
  deleteAdr(fileName: string): Promise<void>;
  adrFile(fileName: string): FileEntry | null;
  updateMeta(name: string, description: string): Promise<ProjectMeta>;
  listDiagrams(): DiagramInfo[];
  diagramFile(fileName: string): FileEntry | null;
  readDiagram(fileName: string): Promise<DiagramDoc>;
  createDiagram(title: string, type: string, source: string, folder?: string): Promise<DiagramDoc>;
  saveDiagramSource(fileName: string, source: string): Promise<DiagramDoc>;
  deleteDiagram(fileName: string): Promise<void>;
  /** Renames a diagram to `title`, keeping its folder and type, and returns its new path. */
  renameDiagram(fileName: string, title: string): Promise<string>;
  /** Moves a diagram into `folder` ("" for the top level) and returns its new path. */
  moveDiagram(fileName: string, folder: string): Promise<string>;
  /** The user's folders under a module folder, as paths relative to it, sorted. */
  listFolders(module: FolderModule): string[];
  /** Creates a folder inside `parent` ("" for the top level) and returns its path under the module folder. */
  createFolder(module: FolderModule, parent: string, name: string): Promise<string>;
  /** Renames a folder, keeping it where it is, and returns its new path. Everything in it comes along. */
  renameFolder(module: FolderModule, folder: string, name: string): Promise<string>;
  /** Deletes a folder and everything in it. Every diagram or sketch inside it, at any depth, goes with it. */
  deleteFolder(module: FolderModule, folder: string): Promise<void>;
  /** How many files of any kind are in a folder, at any depth: what deleting it would trash. */
  folderFileCount(module: FolderModule, folder: string): number;
  /** The vault path of a folder under a module folder ("" for the module folder itself). */
  folderPath(module: FolderModule, folder?: string): string;
  /** Throws unless `folder` is the top level or an existing folder of the module. */
  requireFolder(module: FolderModule, folder: string): void;
  listSketches(): SketchInfo[];
  readSketch(fileName: string): Promise<SketchDoc>;
  createSketch(title: string, folder?: string): Promise<SketchDoc>;
  saveSketch(fileName: string, text: string): Promise<SketchDoc>;
  deleteSketch(fileName: string): Promise<void>;
  /** Renames a sketch to `title`, keeping its folder, and returns its new path. */
  renameSketch(fileName: string, title: string): Promise<string>;
  /** Moves a sketch into `folder` ("" for the top level) and returns its new path. */
  moveSketch(fileName: string, folder: string): Promise<string>;
  listNotes(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }>;
  /** The note's file, only if it is a project note or a linked note (as of the last listNotes()). */
  noteFile(path: string): FileEntry | null;
  readNote(path: string): Promise<string>;
  /** Creates a note in `folder` under notes/ ("" for the top level). */
  createNote(title: string, templateId: string, folder?: string): Promise<NoteInfo>;
  /** Renames a project note from its new title, keeping its folder, and returns its new vault path. */
  renameNote(path: string, title: string): Promise<string>;
  /** Moves a project note into `folder` under notes/ ("" for the top level) and returns its new vault path. */
  moveNote(path: string, folder: string): Promise<string>;
  deleteNote(path: string): Promise<void>;
  linkNote(path: string): Promise<void>;
  unlinkNote(key: string): Promise<void>;
  setInReport(key: string, include: boolean): Promise<void>;
  linkCandidates(): FileEntry[];
  /** The diagrams chosen for the report: all of them until a choice has been made. */
  reportDiagrams(): Promise<DiagramInfo[]>;
  /** The sketches chosen for the report: all of them until a choice has been made. */
  reportSketches(): Promise<SketchInfo[]>;
  /** Puts a diagram or sketch in the report, or takes it out. The first choice writes the list of everything else as it is. */
  setReportIncluded(kind: ReportKind, fileName: string, include: boolean): Promise<void>;
  /** The report list, resolved, with link text relative to `fromRelative` (a project-relative path). */
  reportNotes(fromRelative: string): Promise<ReportNote[]>;
  exportExists(relative: string): boolean;
  /** Writes a diagram export or report file. Only the fixed export locations are allowed (C-1). */
  writeExport(relative: string, data: ArrayBuffer | string): Promise<FileEntry>;
  /** Saves a principle by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertPrinciple(item: Principle, options?: { isNew?: boolean }): Promise<Principle>;
  deletePrinciple(id: string): Promise<void>;
  /** Saves a compliance review by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertReview(item: ComplianceReview, options?: { isNew?: boolean }): Promise<ComplianceReview>;
  deleteReview(id: string): Promise<void>;
  /** Saves a change request by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertChangeRequest(item: ChangeRequest, options?: { isNew?: boolean }): Promise<ChangeRequest>;
  deleteChangeRequest(id: string): Promise<void>;
  /** Saves a stakeholder by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertStakeholder(item: Stakeholder, options?: { isNew?: boolean }): Promise<Stakeholder>;
  deleteStakeholder(id: string): Promise<void>;
  /** Saves a work package by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertWorkPackage(item: WorkPackage, options?: { isNew?: boolean }): Promise<WorkPackage>;
  deleteWorkPackage(id: string): Promise<void>;
  /** Saves a transition by id; a new one goes last in the order. */
  upsertTransition(item: Transition, options?: { isNew?: boolean }): Promise<Transition>;
  /** Removes a transition; its work packages become unscheduled. */
  deleteTransition(id: string): Promise<void>;
  /**
   * Saves a requirement by id. With `isNew`, an id already taken on disk (another tab or a sync got there first)
   * is renumbered instead of overwriting that item; the returned item carries the id actually stored.
   */
  upsertRequirement(item: Requirement, options?: { isNew?: boolean }): Promise<Requirement>;
  deleteRequirement(id: string): Promise<void>;
  moveTransition(id: string, toIndex: number): Promise<void>;
  upsertQualityItem(item: QualityItem): Promise<QualityItem>;
  deleteQualityItem(id: string): Promise<void>;
  /** Moves a characteristic to `toIndex` in the ranking. The list order is the rank, so this is the only write. */
  moveQualityItem(id: string, toIndex: number): Promise<void>;
  /** Trade-off notes are keyed by their (leftId, rightId) pair, as in the app; an existing note keeps its id. */
  upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote>;
  /** Saves the project's vision and scope, the one document in vision/vision.json. */
  saveVision(doc: VisionDoc): Promise<VisionDoc>;
  setPrimaryStyle(styleId: string): Promise<ArchitectureDoc>;
  /** Records the style the system has today; empty clears it. */
  setBaselineStyle(styleId: string): Promise<ArchitectureDoc>;
  setIntegrationPattern(value: string): Promise<ArchitectureDoc>;
  upsertBlock(block: BuildingBlock): Promise<BuildingBlock>;
  removeBlock(id: string): Promise<void>;
  /** Saves a risk by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertRisk(risk: ArchitectureRisk, options?: { isNew?: boolean }): Promise<ArchitectureRisk>;
  deleteRisk(id: string): Promise<void>;
}
