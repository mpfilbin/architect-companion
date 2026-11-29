import { Notice } from "obsidian";
import { derived, get, writable, type Readable, type Writable } from "svelte/store";
import { withTrailingNewline, type DiagramDoc } from "../../domain/diagrams";
import { Debounced } from "../components/debounce";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState } from "../state";

export const DIAGRAM_SAVE_DELAY = 600;
const GONE = "That diagram no longer exists";

/**
 * A diagram's source with autosave and Phase 2's disk-conflict rules. Diagram files are whole-file text,
 * so "loaded" is the file content last seen on disk (always newline-terminated).
 */
export class DiagramEditorModel {
  readonly source: Writable<string>;
  readonly loaded: Writable<string>;
  readonly conflict = writable<string | null>(null);
  readonly dirty: Readable<boolean>;
  private readonly autosave: Debounced;
  private unsubscribe: (() => void) | null = null;
  private unregister: (() => void) | null = null;
  private syncTicket = 0;
  private saving = false;
  private resyncAfterSave = false;
  private saveAgain = false;
  private closed = false;
  /** Set by stop(): the editor is unmounting, so it must not sync, close or navigate any more. */
  private stopped = false;
  private deleting = false;

  constructor(private readonly options: { project: ProjectState; doc: DiagramDoc; onclose: () => void; guard?: NavigationGuard; delay?: number }) {
    this.source = writable(options.doc.source);
    this.loaded = writable(withTrailingNewline(options.doc.source));
    this.dirty = derived([this.source, this.loaded], ([source, loaded]) => withTrailingNewline(source) !== loaded);
    this.autosave = new Debounced(options.delay ?? DIAGRAM_SAVE_DELAY, () => void this.save());
  }

  get fileName(): string {
    return this.options.doc.fileName;
  }

  start(): void {
    // Autosave means nothing is lost by leaving; only an unresolved disk conflict needs the user's call.
    this.unregister = this.options.guard?.register(() => !this.closed && get(this.conflict) !== null) ?? null;
    let first = true;
    this.unsubscribe = this.options.project.current.subscribe(() => {
      if (first) {
        first = false;
        return;
      }
      void this.sync();
    });
  }

  stop(): void {
    this.flush(); // starts the last save synchronously; it finishes after the editor is gone
    this.stopped = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unregister?.();
    this.unregister = null;
  }

  flush(): void {
    this.autosave.flush();
  }

  edit(text: string): void {
    this.source.set(text);
    if (get(this.conflict) === null) this.autosave.schedule();
  }

  keepEditing(): void {
    const disk = get(this.conflict);
    if (disk !== null) this.loaded.set(disk);
    this.conflict.set(null);
    this.autosave.schedule();
  }

  reloadFromDisk(): void {
    const disk = get(this.conflict);
    if (disk === null) return;
    this.autosave.cancel();
    this.setFromDisk(disk);
  }

  async remove(): Promise<void> {
    this.autosave.cancel();
    this.deleting = true;
    const result = await this.options.project.run((store) => store.deleteDiagram(this.fileName));
    if (result.ok) this.close();
    else this.deleting = false;
  }

  async sync(): Promise<void> {
    if (this.stopped || this.closed || this.deleting) return;
    if (this.saving) {
      this.resyncAfterSave = true;
      return;
    }
    const ticket = ++this.syncTicket;
    const disk = await this.readDisk();
    if (ticket !== this.syncTicket || this.stopped || this.closed || this.deleting) return;
    if (this.saving) {
      // A save started while we were reading; what we read may predate it. Look again once it settles.
      this.resyncAfterSave = true;
      return;
    }
    if (disk === null) {
      this.autosave.cancel();
      new Notice(GONE);
      this.close();
      return;
    }
    const loaded = get(this.loaded);
    if (disk === loaded) return;
    if (withTrailingNewline(get(this.source)) === loaded && !this.autosave.pending) {
      this.setFromDisk(disk);
      return;
    }
    this.autosave.cancel();
    this.conflict.set(disk);
  }

  /**
   * Saves run one at a time (a save requested meanwhile runs after), and each checks the disk first:
   * the vault watcher reports changes ~300 ms late, so a change may not have reached sync() yet.
   */
  private async save(): Promise<void> {
    if (this.saving) {
      this.saveAgain = true;
      return;
    }
    if (this.closed || this.deleting || get(this.conflict) !== null) return;
    if (withTrailingNewline(get(this.source)) === get(this.loaded)) return;
    this.saving = true;
    try {
      const disk = await this.readDisk();
      if (this.closed || this.deleting) return;
      if (disk === null) {
        this.resyncAfterSave = true; // sync() reports the file as gone
        return;
      }
      if (disk !== get(this.loaded)) {
        this.autosave.cancel();
        this.conflict.set(disk);
        // Once unmounted there is no conflict banner, so say the last edits were dropped.
        if (this.stopped) new Notice(`Your last edits to ${this.options.doc.title} weren't saved because the file changed on disk.`);
        return;
      }
      const text = get(this.source);
      await this.options.project.run(async (store) => {
        const doc = await store.saveDiagramSource(this.fileName, text);
        this.loaded.set(doc.source);
        return doc;
      });
    } finally {
      this.saving = false;
      if (this.saveAgain) {
        this.saveAgain = false;
        void this.save();
      }
      if (this.resyncAfterSave) {
        this.resyncAfterSave = false;
        void this.sync();
      }
    }
  }

  /** The file's current text, newline-terminated like `loaded`, or null when it no longer exists. */
  private async readDisk(): Promise<string | null> {
    try {
      return withTrailingNewline((await this.options.project.store.readDiagram(this.fileName)).source);
    } catch {
      return null;
    }
  }

  private close(): void {
    if (this.closed || this.stopped) return;
    this.closed = true;
    this.options.onclose();
  }

  private setFromDisk(disk: string): void {
    this.loaded.set(disk);
    this.source.set(disk);
    this.conflict.set(null);
  }
}
