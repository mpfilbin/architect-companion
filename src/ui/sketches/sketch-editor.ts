import { get, writable, type Writable } from "svelte/store";
import { parseSketch, serializeSketch, type SketchDoc } from "../../domain/sketches";
import { AutosaveFile } from "../components/autosave-file";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState } from "../state";

export const SKETCH_SAVE_DELAY = 700;
export const SKETCH_LOAD_ERROR = "This sketch file could not be opened. A blank canvas is shown instead.";
export const SKETCH_REPLACE_MESSAGE = "This sketch couldn't be read. Saving will replace it with the current canvas.";
const GONE = "That sketch no longer exists";

export interface SketchEditorOptions {
  project: ProjectState;
  doc: SketchDoc;
  onclose: () => void;
  onreload: (snapshot: unknown | null) => void;
  confirmReplace: () => Promise<boolean>;
  /** Tells the user something briefly. */
  notify: (message: string) => void;
  guard?: NavigationGuard;
  delay?: number;
}

/** A sketch's canvas state on the shared autosave engine, plus the unreadable-file write gate (spec §3). */
export class SketchEditorModel {
  readonly conflict: Writable<string | null>;
  readonly problem: Writable<string | null>;
  readonly blocked = writable(false);
  private readonly file: AutosaveFile;
  /**
   * The newest canvas state, not yet written out as text. tldraw reports a change on every frame of a drag, and
   * pretty-printing a sketch with a pasted image takes more than a frame, so the text is made only when it is needed
   * (a save, a comparison with the file), once per state.
   */
  private latest: { snapshot: unknown } | null = null;
  private text: string | null = null;
  /** The newest canvas state as text, or null when the canvas matches the file. */
  private get pending(): string | null {
    if (this.latest) {
      this.text = serializeSketch(this.latest.snapshot);
      this.latest = null;
    }
    return this.text;
  }
  private set pending(value: null) {
    this.latest = null;
    this.text = value;
  }
  /** Whether the canvas differs from the file, without making the text. */
  private get hasPending(): boolean {
    return this.latest !== null || this.text !== null;
  }
  private protectedFile: boolean;

  constructor(private readonly options: SketchEditorOptions) {
    const { doc } = options;
    this.protectedFile = doc.problem !== undefined;
    this.problem = writable(this.protectedFile ? SKETCH_LOAD_ERROR : null);
    this.file = new AutosaveFile({
      project: options.project,
      title: doc.title,
      initial: doc.text,
      draft: () => this.pending ?? get(this.file.loaded),
      read: async (store) => (await store.readSketch(doc.fileName)).text,
      write: async (store, text) => {
        const saved = await store.saveSketch(doc.fileName, text);
        if (this.pending === text) this.pending = null;
        return saved.text;
      },
      remove: (store) => store.deleteSketch(doc.fileName),
      apply: (disk) => this.applyDisk(disk),
      goneMessage: GONE,
      onclose: options.onclose,
      beforeWrite: () => this.mayWrite(),
      // Unconfirmed edits to an unreadable file are only written after "Replace this sketch?", so leaving
      // must ask first rather than prompt from an editor that is gone.
      holdsUnsaved: () => get(this.blocked) || (this.protectedFile && this.hasPending),
      guard: options.guard,
      notify: options.notify,
      delay: options.delay ?? SKETCH_SAVE_DELAY,
    });
    this.conflict = this.file.conflict;
  }

  get fileName(): string {
    return this.options.doc.fileName;
  }

  start(): void {
    this.file.start();
  }

  stop(): void {
    // The guard already asked before leaving with unconfirmed edits: drop them instead of asking to replace.
    // Closing the tab or unloading the plugin skips the guard, so say what was dropped.
    if (this.protectedFile) {
      if (this.hasPending) this.options.notify(`Your edits to ${this.options.doc.title} weren't saved because the sketch file couldn't be read.`);
      this.file.cancel();
    }
    this.file.stop();
  }

  flush(): void {
    this.file.flush();
  }

  changed(snapshot: unknown): void {
    this.latest = { snapshot };
    if (!get(this.blocked)) this.file.changed();
  }

  loadFailed(): void {
    this.protectedFile = true;
    this.problem.set(SKETCH_LOAD_ERROR);
  }

  saveAnyway(): void {
    this.protectedFile = false;
    this.problem.set(null);
    this.blocked.set(false);
    this.file.changed();
    this.file.flush();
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

  private async mayWrite(): Promise<boolean> {
    if (!this.protectedFile) return true;
    // Never throws: AutosaveFile starts saves with `void`, so a rejection here would be unhandled.
    let confirmed = false;
    try {
      confirmed = await this.options.confirmReplace();
    } catch {
      confirmed = false;
    }
    if (confirmed) {
      this.protectedFile = false;
      this.problem.set(null);
      return true;
    }
    this.blocked.set(true);
    return false;
  }

  private applyDisk(disk: string): void {
    this.pending = null;
    this.blocked.set(false);
    const parsed = parseSketch(disk);
    this.protectedFile = parsed.problem !== undefined;
    this.problem.set(this.protectedFile ? SKETCH_LOAD_ERROR : null);
    this.options.onreload(parsed.snapshot);
  }
}
