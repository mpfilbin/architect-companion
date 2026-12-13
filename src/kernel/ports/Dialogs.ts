import type { CharacteristicDef } from "../../domain/catalog";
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
