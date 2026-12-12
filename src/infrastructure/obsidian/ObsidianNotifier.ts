import { Notice } from "obsidian";
import type { Notifier } from "../../kernel/ports/Notifier";

/** The `Notifier` port as an Obsidian notice. */
export class ObsidianNotifier implements Notifier {
  notify(message: string, durationMs?: number): void {
    new Notice(message, durationMs);
  }
}
