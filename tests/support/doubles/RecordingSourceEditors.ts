import type { SourceEditor, SourceEditors } from "../../../src/kernel/ports/SourceEditors";

/** One editor made by `RecordingSourceEditors`, keeping what it was told. */
export class RecordingSourceEditor implements SourceEditor {
  readonly texts: { text: string; fresh: boolean }[] = [];
  readonly errorLines: (number | null)[] = [];
  readonly goneTo: number[] = [];
  destroyed = false;

  constructor(
    readonly parent: HTMLElement,
    readonly options: { text: string; type: string; onchange: (text: string) => void },
  ) {}

  setText(text: string, options: { fresh?: boolean } = {}): void {
    this.texts.push({ text, fresh: options.fresh === true });
  }

  markErrorLine(line: number | null): void {
    this.errorLines.push(line);
  }

  goToLine(line: number): void {
    this.goneTo.push(line);
  }

  destroy(): void {
    this.destroyed = true;
  }

  /** The user typing. */
  type(text: string): void {
    this.options.onchange(text);
  }
}

/** A `SourceEditors` that makes `RecordingSourceEditor`s, for tests of what a screen asks of its editor. */
export class RecordingSourceEditors implements SourceEditors {
  readonly made: RecordingSourceEditor[] = [];

  create(parent: HTMLElement, options: { text: string; type: string; onchange: (text: string) => void }): SourceEditor {
    const editor = new RecordingSourceEditor(parent, options);
    this.made.push(editor);
    return editor;
  }
}
