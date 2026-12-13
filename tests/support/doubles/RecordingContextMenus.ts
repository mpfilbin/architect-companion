import type { ContextMenuEntry, ContextMenuItem, ContextMenus } from "../../../src/kernel/ports/ContextMenus";

/** A `ContextMenus` that keeps the menus it was asked to show; a test picks an entry as the user clicking it. */
export class RecordingContextMenus implements ContextMenus {
  readonly shown: { at: { x: number; y: number }; entries: ContextMenuItem[] }[] = [];

  show(at: { x: number; y: number }, entries: ContextMenuItem[]): void {
    this.shown.push({ at, entries });
  }

  private entries(): ContextMenuEntry[] {
    return (this.shown.at(-1)?.entries ?? []).filter((entry): entry is ContextMenuEntry => entry !== "separator");
  }

  /** The labels of the last menu shown. */
  get labels(): string[] {
    return this.entries().map((entry) => entry.label);
  }

  /** Clicks the entry with this label in the last menu. */
  choose(label: string): void {
    const entry = this.entries().find((candidate) => candidate.label === label);
    if (!entry) throw new Error(`No menu entry "${label}" (have: ${this.labels.join(", ") || "no menu"})`);
    entry.run();
  }
}
