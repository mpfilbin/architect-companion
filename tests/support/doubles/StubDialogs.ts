import type { CharacteristicDef } from "../../../src/domain/catalog";
import type { ConfirmOptions, Dialogs } from "../../../src/kernel/ports/Dialogs";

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

  async confirm(options: ConfirmOptions): Promise<boolean> {
    this.confirmations.push(options);
    return this.confirmAnswer;
  }
}
