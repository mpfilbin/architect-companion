import type { CharacteristicDef } from "../../../src/domain/catalog";
import type {
  BlockDialogOptions,
  ConfirmOptions,
  Dialogs,
  LinkNoteDialogOptions,
  ExportDiagramDialogOptions,
  ExportSketchDialogOptions,
  NewSketchDialogOptions,
  StencilGroupDialogOptions,
  StencilImportMode,
  StencilImportOptions,
  StencilNameDialogOptions,
  MoveItemDialogOptions,
  NewDiagramDialogOptions,
  NewNoteDialogOptions,
  ProjectDetailsDialogOptions,
  NewFolderDialogOptions,
  RenameFolderDialogOptions,
  RenameItemDialogOptions,
  TransitionDialogOptions,
  NewProjectDialogOptions,
  InitProjectDialogOptions,
} from "../../../src/kernel/ports/Dialogs";

/** A `Dialogs` that answers as the test says, and keeps what it was asked. */
export class StubDialogs implements Dialogs {
  readonly confirmations: ConfirmOptions[] = [];
  /** What the user answers to a confirmation. */
  confirmAnswer = true;

  /** What the user picks in the characteristic box: a catalog id, or null to dismiss it. */
  characteristicAnswer: string | null = null;
  readonly characteristicRequests: CharacteristicDef[][] = [];

  async pickCharacteristic(available: CharacteristicDef[]): Promise<string | null> {
    this.characteristicRequests.push(available);
    return this.characteristicAnswer;
  }

  /** The project dialogs opened so far; a test calls `create` / `initialize` on one as the user pressing its button. */
  readonly newProjectForms: NewProjectDialogOptions[] = [];
  readonly initProjectForms: InitProjectDialogOptions[] = [];

  newProject(options: NewProjectDialogOptions): void {
    this.newProjectForms.push(options);
  }

  initProject(options: InitProjectDialogOptions): void {
    this.initProjectForms.push(options);
  }

  /** The transition forms opened so far; a test calls `onsubmit` on one as the user pressing its button. */
  readonly transitionForms: TransitionDialogOptions[] = [];

  editTransition(options: TransitionDialogOptions): void {
    this.transitionForms.push(options);
  }

  /** The block forms opened so far; a test calls `onsubmit` on one as the user pressing its button. */
  readonly blockForms: BlockDialogOptions[] = [];

  editBlock(options: BlockDialogOptions): void {
    this.blockForms.push(options);
  }

  /** The folder dialogs opened so far; a test calls `onsubmit` on one as the user pressing its button. */
  readonly moveForms: MoveItemDialogOptions[] = [];
  readonly newFolderForms: NewFolderDialogOptions[] = [];
  readonly renameFolderForms: RenameFolderDialogOptions[] = [];
  readonly renameItemForms: RenameItemDialogOptions[] = [];

  moveItem(options: MoveItemDialogOptions): void {
    this.moveForms.push(options);
  }

  newFolder(options: NewFolderDialogOptions): void {
    this.newFolderForms.push(options);
  }

  renameFolder(options: RenameFolderDialogOptions): void {
    this.renameFolderForms.push(options);
  }

  renameItem(options: RenameItemDialogOptions): void {
    this.renameItemForms.push(options);
  }

  readonly newNoteForms: NewNoteDialogOptions[] = [];
  readonly linkNoteRequests: LinkNoteDialogOptions[] = [];

  newNote(options: NewNoteDialogOptions): void {
    this.newNoteForms.push(options);
  }

  linkNote(options: LinkNoteDialogOptions): void {
    this.linkNoteRequests.push(options);
  }

  readonly detailsForms: ProjectDetailsDialogOptions[] = [];

  editDetails(options: ProjectDetailsDialogOptions): void {
    this.detailsForms.push(options);
  }

  readonly newDiagramForms: NewDiagramDialogOptions[] = [];
  readonly exportDiagramForms: ExportDiagramDialogOptions[] = [];

  newDiagram(options: NewDiagramDialogOptions): void {
    this.newDiagramForms.push(options);
  }

  exportDiagram(options: ExportDiagramDialogOptions): void {
    this.exportDiagramForms.push(options);
  }

  readonly newSketchForms: NewSketchDialogOptions[] = [];
  readonly exportSketchForms: ExportSketchDialogOptions[] = [];
  readonly stencilNameForms: StencilNameDialogOptions[] = [];
  readonly stencilGroupForms: StencilGroupDialogOptions[] = [];
  /** What the user picks when asked how to import a library; null is closing the dialog. */
  importModeAnswer: StencilImportMode | null = "pictures";
  readonly importModeRequests: StencilImportOptions[] = [];

  newSketch(options: NewSketchDialogOptions): void {
    this.newSketchForms.push(options);
  }

  exportSketch(options: ExportSketchDialogOptions): void {
    this.exportSketchForms.push(options);
  }

  async chooseStencilImportMode(options: StencilImportOptions): Promise<StencilImportMode | null> {
    this.importModeRequests.push(options);
    return this.importModeAnswer;
  }

  nameStencil(options: StencilNameDialogOptions): void {
    this.stencilNameForms.push(options);
  }

  pickStencilGroup(options: StencilGroupDialogOptions): void {
    this.stencilGroupForms.push(options);
  }

  async confirm(options: ConfirmOptions): Promise<boolean> {
    this.confirmations.push(options);
    return this.confirmAnswer;
  }
}
