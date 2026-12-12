import type { ConfirmOptions, Dialogs } from "../../../src/kernel/ports/Dialogs";

/** A `Dialogs` that answers as the test says, and keeps what it was asked. */
export class StubDialogs implements Dialogs {
  readonly confirmations: ConfirmOptions[] = [];
  /** What the user answers to a confirmation. */
  confirmAnswer = true;

  async confirm(options: ConfirmOptions): Promise<boolean> {
    this.confirmations.push(options);
    return this.confirmAnswer;
  }
}
