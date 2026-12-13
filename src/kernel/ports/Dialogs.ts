import type { CharacteristicDef } from "../../domain/catalog";
import type { FileEntry } from "./FileSystem";
import type { BuildingBlock, Transition } from "../../domain/types";

/** Asks the user things and waits for the answer. Starts with confirmation; more questions are added as modules need them. */
export interface Dialogs {
  /** Asks the user to confirm an action. Resolves true on confirm, false on cancel or dismiss. */
  confirm(options: ConfirmOptions): Promise<boolean>;
  /** Lets the user search `available` and choose one. Resolves the chosen catalog id, or null when the box is dismissed. */
  pickCharacteristic(available: CharacteristicDef[]): Promise<string | null>;
  /** Opens the form for a transition architecture. It stays open while `onsubmit` resolves false, and closes when it resolves true. */
  editTransition(options: TransitionDialogOptions): void;
  /** Opens the form for a building block. It stays open while `onsubmit` resolves false, and closes when it resolves true. */
  editBlock(options: BlockDialogOptions): void;
  /** Asks which folder to move an item to. `onsubmit` is called with the chosen folder ("" for the top level) and the dialog closes. */
  moveItem(options: MoveItemDialogOptions): void;
  /** Asks for a new folder's name and where it goes. It stays open while `onsubmit` resolves false. */
  newFolder(options: NewFolderDialogOptions): void;
  /** Asks for a folder's new name. It stays open while `onsubmit` resolves false. */
  renameFolder(options: RenameFolderDialogOptions): void;
  /** Asks for a diagram's, sketch's or note's new name. It stays open while `onsubmit` resolves false. */
  renameItem(options: RenameItemDialogOptions): void;
  /** Asks for a new note's name, template and folder. It stays open while `onsubmit` resolves false. */
  newNote(options: NewNoteDialogOptions): void;
  /** Lets the user search `files` and choose a vault note to link. Does nothing more when it is dismissed. */
  linkNote(options: LinkNoteDialogOptions): void;
  /** Asks for the project's name and description. It stays open while `onsubmit` resolves false. */
  editDetails(options: ProjectDetailsDialogOptions): void;
  /** Asks for a new diagram's name, folder, syntax and starter. It stays open while `onsubmit` resolves false. */
  newDiagram(options: NewDiagramDialogOptions): void;
  /** Asks which format to export a diagram in, and where to save it. It stays open while `onsubmit` resolves false. */
  exportDiagram(options: ExportDiagramDialogOptions): void;
  /** Asks for the name of a new sketch and the folder it goes in. It stays open while `onsubmit` resolves false. */
  newSketch(options: NewSketchDialogOptions): void;
  /** Asks which format to export a sketch in, and where to save it. It stays open while `onsubmit` resolves false. */
  exportSketch(options: ExportSketchDialogOptions): void;
  /** Asks how to import a stencil library. Resolves null when the dialog is closed without importing. */
  chooseStencilImportMode(options: StencilImportOptions): Promise<StencilImportMode | null>;
  /** Asks for one name, to rename a stencil or a group. It stays open while `onsubmit` resolves false. */
  nameStencil(options: StencilNameDialogOptions): void;
  /** Asks for a new project's name, description and place. It closes once `create` has made the project, then calls `onCreated` with its folder. */
  newProject(options: NewProjectDialogOptions): void;
  /** Lets the user choose a vault folder, then asks for the name and description to make it a project. */
  initProject(options: InitProjectDialogOptions): void;
  /** Asks for a stencil group (typed or chosen) and, when `askName`, a name. It stays open while `onsubmit` resolves false. */
  pickStencilGroup(options: StencilGroupDialogOptions): void;
}

export interface NewProjectDialogOptions {
  /** Makes the project in `parent` and resolves to its folder. A rejection is shown to the user and the dialog stays open. */
  create: (parent: string, name: string, description: string) => Promise<string>;
  onCreated: (root: string) => void;
}

export interface InitProjectDialogOptions {
  /** Makes `folder` a project and resolves to it. A rejection is shown to the user and the dialog stays open. */
  initialize: (folder: string, name: string, description: string) => Promise<string>;
  onCreated: (root: string) => void;
}

export interface NewSketchDialogOptions {
  folders: string[];
  /** The folder offered to begin with ("" for the top level). */
  folder: string;
  onsubmit: (title: string, folder: string) => Promise<boolean>;
}

export interface ExportSketchDialogOptions {
  /** Whether saving outside the vault can work here, which adds the "Save to" choice. */
  saveOutside: boolean;
  onsubmit: (format: DiagramExportFormat, destination: ExportDestination) => Promise<boolean>;
}

/** What a library import suggests: one or the other. */
export type SuggestedStencilMode = "pictures" | "shapes";
export type StencilImportMode = SuggestedStencilMode | "both";

export interface StencilImportOptions {
  suggestion: { mode: SuggestedStencilMode; reason: string };
  /** Whether editable shapes can be made now, which needs the sketch editor to be ready. */
  shapesAvailable: boolean;
}

export interface StencilNameDialogOptions {
  title: string;
  label: string;
  value: string;
  submitText: string;
  onsubmit: (name: string) => Promise<boolean>;
}

export interface StencilGroupDialogOptions {
  title: string;
  groups: string[];
  defaultGroup: string;
  askName: boolean;
  submitText: string;
  onsubmit: (result: { group: string; name: string }) => Promise<boolean>;
}

export interface NewDiagramDialogOptions {
  folders: string[];
  /** The folder offered to begin with ("" for the top level). */
  folder: string;
  onsubmit: (title: string, type: string, starterId: string, folder: string) => Promise<boolean>;
}

export type DiagramExportFormat = "svg" | "png" | "png-transparent";

/** Where an export goes: the project folder in the vault, or a place the user chooses outside it. */
export type ExportDestination = "project" | "outside";

export interface ExportDiagramDialogOptions {
  /** The diagram's syntax: Mermaid offers a transparent PNG, the Kroki types do not. */
  type: string;
  /** Whether saving outside the vault can work here, which adds the "Save to" choice. */
  saveOutside: boolean;
  onsubmit: (format: DiagramExportFormat, destination: ExportDestination) => Promise<boolean>;
}

export interface ProjectDetailsDialogOptions {
  current: { name: string; description: string };
  onsubmit: (name: string, description: string) => Promise<boolean>;
}

export interface NewNoteDialogOptions {
  /** The notes' own folders. */
  folders: string[];
  /** The folder offered to begin with ("" for the top level). */
  folder: string;
  onsubmit: (title: string, templateId: string, folder: string) => Promise<boolean>;
}

export interface LinkNoteDialogOptions {
  files: FileEntry[];
  onchoose: (file: FileEntry) => void;
}

export interface MoveItemDialogOptions {
  title: string;
  /** The item's path under its module folder; the folder it is in is not offered. */
  fileName: string;
  folders: string[];
  onsubmit: (folder: string) => void;
}

export interface NewFolderDialogOptions {
  folders: string[];
  /** The folder offered to begin with ("" for the top level). */
  parent: string;
  /** Whether "exports" is a reserved name at the top level (it is for diagrams and sketches, not notes). */
  exportsReserved: boolean;
  onsubmit: (parent: string, name: string) => Promise<boolean>;
}

export interface RenameFolderDialogOptions {
  folder: string;
  exportsReserved: boolean;
  onsubmit: (name: string) => Promise<boolean>;
}

export interface RenameItemDialogOptions {
  noun: "diagram" | "sketch" | "note";
  title: string;
  /** Whether a typed name can be used; by default, anything not blank. */
  isValid?: (value: string) => boolean;
  onsubmit: (title: string) => Promise<boolean>;
}

export interface BlockDialogOptions {
  mode: "add" | "edit";
  block: BuildingBlock;
  /** The kinds the block may be: the selected style's, or a plain component. */
  kinds: string[];
  /** The other blocks, which this one may depend on. */
  others: BuildingBlock[];
  /** Saves the block; resolves whether it worked, so the form can stay open to be corrected. */
  onsubmit: (block: BuildingBlock) => Promise<boolean>;
}

export interface TransitionDialogOptions {
  mode: "add" | "edit";
  transition: Transition;
  /** Saves the transition; resolves whether it worked, so the form can stay open to be corrected. */
  onsubmit: (transition: Transition) => Promise<boolean>;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  /** The label of the button that confirms, such as "Delete". */
  confirmText: string;
}
