import { derived, get, writable, type Readable, type Writable } from "svelte/store";
import { withTrailingNewline, type DiagramDoc } from "../../domain/diagrams";
import { AutosaveFile } from "../components/autosave-file";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState } from "../state";

export const DIAGRAM_SAVE_DELAY = 600;
const GONE = "That diagram no longer exists";

/**
 * A diagram's source on the shared autosave engine. Diagram files are whole-file text, so "loaded" is the
 * file content last seen on disk; texts compare newline-terminated.
 */
export class DiagramEditorModel {
  readonly source: Writable<string>;
  readonly loaded: Writable<string>;
  readonly conflict: Writable<string | null>;
  readonly dirty: Readable<boolean>;
  private readonly file: AutosaveFile;

  constructor(private readonly options: { project: ProjectState; doc: DiagramDoc; onclose: () => void; guard?: NavigationGuard; delay?: number }) {
    const { doc } = options;
    this.source = writable(doc.source);
    this.file = new AutosaveFile({
      project: options.project,
      title: doc.title,
      initial: withTrailingNewline(doc.source),
      draft: () => withTrailingNewline(get(this.source)),
      read: async (store) => withTrailingNewline((await store.readDiagram(doc.fileName)).source),
      write: async (store, text) => (await store.saveDiagramSource(doc.fileName, text)).source,
      remove: (store) => store.deleteDiagram(doc.fileName),
      apply: (disk) => this.source.set(disk),
      goneMessage: GONE,
      onclose: options.onclose,
      guard: options.guard,
      delay: options.delay ?? DIAGRAM_SAVE_DELAY,
    });
    this.loaded = this.file.loaded;
    this.conflict = this.file.conflict;
    this.dirty = derived([this.source, this.loaded], ([source, loaded]) => withTrailingNewline(source) !== loaded);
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
