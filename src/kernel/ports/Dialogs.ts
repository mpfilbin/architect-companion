/** Asks the user things and waits for the answer. Starts with confirmation; more questions are added as modules need them. */
export interface Dialogs {
  /** Asks the user to confirm an action. Resolves true on confirm, false on cancel or dismiss. */
  confirm(options: ConfirmOptions): Promise<boolean>;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  /** The label of the button that confirms, such as "Delete". */
  confirmText: string;
}
