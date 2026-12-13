import type { App } from "obsidian";
import type { CharacteristicDef } from "../../domain/catalog";
import type {
  BlockDialogOptions,
  ConfirmOptions,
  Dialogs,
  ExportDiagramDialogOptions,
  ExportSketchDialogOptions,
  NewSketchDialogOptions,
  StencilGroupDialogOptions,
  StencilImportMode,
  StencilImportOptions,
  StencilNameDialogOptions,
  LinkNoteDialogOptions,
  MoveItemDialogOptions,
  NewDiagramDialogOptions,
  NewNoteDialogOptions,
  ProjectDetailsDialogOptions,
  NewFolderDialogOptions,
  RenameFolderDialogOptions,
  RenameItemDialogOptions,
  TransitionDialogOptions,
  InitProjectDialogOptions,
  NewProjectDialogOptions,
} from "../../kernel/ports/Dialogs";
import { AddCharacteristicModal } from "./AddCharacteristicModal";
import { BlockModal } from "./BlockModal";
import { EditDetailsModal } from "./EditDetailsModal";
import { ExportSketchModal } from "./ExportSketchModal";
import { chooseImportMode } from "./ImportModeModal";
import { NewSketchModal } from "./NewSketchModal";
import { StencilGroupModal } from "./StencilGroupModal";
import { StencilNameModal } from "./StencilNameModal";
import { ExportDiagramModal } from "./ExportDiagramModal";
import { NewDiagramModal } from "./NewDiagramModal";
import { LinkNoteModal } from "./LinkNoteModal";
import { MoveItemModal } from "./MoveItemModal";
import { FolderSuggestModal } from "./FolderSuggestModal";
import { InitProjectModal } from "./InitProjectModal";
import { NewFolderModal } from "./NewFolderModal";
import { NewNoteModal } from "./NewNoteModal";
import { NewProjectModal } from "./NewProjectModal";
// from "./NewFolderModal";
import { RenameFolderModal } from "./RenameFolderModal";
import { RenameItemModal } from "./RenameItemModal";
import { TransitionModal } from "./TransitionModal";
import { confirmAction } from "./ConfirmModal";

/** The `Dialogs` port as Obsidian modals. The modal classes move here as the modules that use them migrate. */
export class ObsidianDialogs implements Dialogs {
  constructor(private readonly app: App) {}

  confirm(options: ConfirmOptions): Promise<boolean> {
    return confirmAction(this.app, options);
  }

  newProject(options: NewProjectDialogOptions): void {
    new NewProjectModal(this.app, options.create, options.onCreated).open();
  }

  initProject(options: InitProjectDialogOptions): void {
    new FolderSuggestModal(this.app, (folder) => {
      new InitProjectModal(this.app, folder.path, options.initialize, options.onCreated).open();
    }).open();
  }

  pickCharacteristic(available: CharacteristicDef[]): Promise<string | null> {
    return new Promise((resolve) => {
      // The first answer wins: choosing resolves the id, and the close that follows resolves nothing more.
      new AddCharacteristicModal(this.app, available, (catalogId) => resolve(catalogId), () => resolve(null)).open();
    });
  }

  editTransition(options: TransitionDialogOptions): void {
    new TransitionModal(this.app, options).open();
  }

  editBlock(options: BlockDialogOptions): void {
    new BlockModal(this.app, options).open();
  }

  moveItem(options: MoveItemDialogOptions): void {
    new MoveItemModal(this.app, options).open();
  }

  newFolder(options: NewFolderDialogOptions): void {
    new NewFolderModal(this.app, options.folders, options.onsubmit, options.exportsReserved, options.parent).open();
  }

  renameFolder(options: RenameFolderDialogOptions): void {
    new RenameFolderModal(this.app, options.folder, options.onsubmit, options.exportsReserved).open();
  }

  renameItem(options: RenameItemDialogOptions): void {
    new RenameItemModal(this.app, options.noun, options.title, options.onsubmit, options.isValid).open();
  }

  newNote(options: NewNoteDialogOptions): void {
    new NewNoteModal(this.app, options.onsubmit, { folders: options.folders, folder: options.folder }).open();
  }

  linkNote(options: LinkNoteDialogOptions): void {
    new LinkNoteModal(this.app, options.files, options.onchoose).open();
  }

  editDetails(options: ProjectDetailsDialogOptions): void {
    new EditDetailsModal(this.app, options.current, options.onsubmit).open();
  }

  newDiagram(options: NewDiagramDialogOptions): void {
    new NewDiagramModal(this.app, options.onsubmit, { folders: options.folders, folder: options.folder }).open();
  }

  exportDiagram(options: ExportDiagramDialogOptions): void {
    new ExportDiagramModal(this.app, options.type, options.onsubmit, options.saveOutside).open();
  }

  newSketch(options: NewSketchDialogOptions): void {
    new NewSketchModal(this.app, options.onsubmit, { folders: options.folders, folder: options.folder }).open();
  }

  exportSketch(options: ExportSketchDialogOptions): void {
    new ExportSketchModal(this.app, options.onsubmit, options.saveOutside).open();
  }

  chooseStencilImportMode(options: StencilImportOptions): Promise<StencilImportMode | null> {
    return chooseImportMode(this.app, options);
  }

  nameStencil(options: StencilNameDialogOptions): void {
    new StencilNameModal(this.app, options).open();
  }

  pickStencilGroup(options: StencilGroupDialogOptions): void {
    new StencilGroupModal(this.app, options).open();
  }
}
