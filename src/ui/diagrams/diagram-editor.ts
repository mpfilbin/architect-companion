import { derived, get, writable, type Readable, type Writable } from "svelte/store";
import { normalizeLineEndings, withTrailingNewline, type DiagramDoc } from "../../domain/diagrams";
import { AutosaveFile } from "../components/autosave-file";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState } from "../state";

export const DIAGRAM_SAVE_DELAY = 600;

/** The file's text as the editor holds it: "\n" line breaks (so a CRLF file does not look edited), newline-terminated. */
const lf = (text: string): string => withTrailingNewline(normalizeLineEndings(text));
const GONE = "That diagram no longer exists";

/**
 * A diagram's source on the shared autosave engine. Diagram files are whole-file text, so "loaded" is the
 * file content last seen on disk; texts compare newline-terminated.
 */
export class DiagramEditorModel {
  readonly source: Writable<string>;
  /** How many times the text was replaced from disk; the editor starts its undo history again each time. */
  readonly reloads: Writable<number> = writable(0);
  readonly loaded: Writable<string>;
  readonly conflict: Writable<string | null>;
  readonly dirty: Readable<boolean>;
  private readonly file: AutosaveFile;

  constructor(private readonly options: { project: ProjectState; doc: DiagramDoc; onclose: () => void; guard?: NavigationGuard; notify: (message: string) => void; delay?: number }) {
    const { doc } = options;
    this.source = writable(normalizeLineEndings(doc.source));
    this.file = new AutosaveFile({
      project: options.project,
      title: doc.title,
      initial: lf(doc.source),
      draft: () => lf(get(this.source)),
      read: async (store) => lf((await store.readDiagram(doc.fileName)).source),
      write: async (store, text) => (await store.saveDiagramSource(doc.fileName, text)).source,
      remove: (store) => store.deleteDiagram(doc.fileName),
      apply: (disk) => {
        this.source.set(disk);
        this.reloads.update((count) => count + 1);
      },
      goneMessage: GONE,
      onclose: options.onclose,
      guard: options.guard,
      notify: options.notify,
      delay: options.delay ?? DIAGRAM_SAVE_DELAY,
    });
    this.loaded = this.file.loaded;
    this.conflict = this.file.conflict;
    this.dirty = derived([this.source, this.loaded], ([source, loaded]) => lf(source) !== loaded);
  }

  get fileName(): string {
    return this.options.doc.fileName;
  }

  start(): void {
    this.file.start();
  }

  stop(): void {
    this.file.stop();
  }

  flush(): void {
    this.file.flush();
  }

  edit(text: string): void {
    this.source.set(text);
    this.file.changed();
  }

  keepEditing(): void {
    this.file.keepEditing();
  }

  reloadFromDisk(): void {
    this.file.reloadFromDisk();
  }

  remove(): Promise<void> {
    return this.file.remove();
  }

  sync(): Promise<void> {
    return this.file.sync();
  }
}
