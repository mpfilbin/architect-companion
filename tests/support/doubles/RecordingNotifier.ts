import type { Notifier } from "../../../src/kernel/ports/Notifier";

/** A `Notifier` that keeps what it was told, for tests. */
export class RecordingNotifier implements Notifier {
  readonly messages: string[] = [];
  readonly durations: (number | undefined)[] = [];

  notify(message: string, durationMs?: number): void {
    this.messages.push(message);
    this.durations.push(durationMs);
  }
}
