import type { Notifier } from "../../../src/kernel/ports/Notifier";

/** A `Notifier` that keeps what it was told, for tests. */
export class RecordingNotifier implements Notifier {
  readonly messages: string[] = [];

  notify(message: string): void {
    this.messages.push(message);
  }
}
