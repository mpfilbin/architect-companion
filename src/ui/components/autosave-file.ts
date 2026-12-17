import { get, writable, type Writable } from "svelte/store";
import type { ProjectData } from "../../project/ports/ProjectData";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState } from "../state";
import { Debounced } from "./debounce";

export interface AutosaveFileOptions {
  project: ProjectState;
  /** Used in the dropped-edits notice. */
  title: string;
  /** The file text last seen on disk, normalized like draft(). */
  initial: string;
  /** The normalized text of the editor's current content. */
  draft: () => string;
  /** The normalized disk text; throws when the file is gone. */
  read: (store: ProjectData) => Promise<string>;
  /** Writes the text and returns the normalized text now on disk. */
  write: (store: ProjectData, text: string) => Promise<string>;
  remove: (store: ProjectData) => Promise<void>;
  /** Replaces the editor content with disk text. */
  apply: (disk: string) => void;
  goneMessage: string;
  onclose: () => void;
  /** Returning false skips this write. */
  beforeWrite?: () => Promise<boolean>;
  /** An extra navigation-guard condition besides an open conflict. */
  holdsUnsaved?: () => boolean;
  guard?: NavigationGuard;
  /** Tells the user something, such as that edits were dropped. */
  notify: (message: string) => void;
  delay: number;
}

/**
 * Autosave for a whole-file editor with Phase 2's disk-conflict rules (shared by diagrams and sketches).
 * `loaded` is the file text last seen on disk; `draft()` is the editor's text, normalized the same way.
 */
export class AutosaveFile {
  readonly loaded: Writable<string>;
  readonly conflict = writable<string | null>(null);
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

  constructor(private readonly options: AutosaveFileOptions) {
    this.loaded = writable(options.initial);
    this.autosave = new Debounced(options.delay, () => this.startSave());
  }

  start(): void {
    // Autosave means nothing is lost by leaving; only an unresolved disk conflict (or whatever
    // holdsUnsaved reports) needs the user's call.
    this.unregister =
      this.options.guard?.register(
        () => !this.closed && (get(this.conflict) !== null || (this.options.holdsUnsaved?.() ?? false)),
      ) ?? null;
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

  cancel(): void {
    this.autosave.cancel();
  }

  /** The editor content changed: schedule a save unless a conflict is open. */
  changed(): void {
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
    const result = await this.options.project.run((store) => this.options.remove(store));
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
      // It may have been renamed or moved, not deleted; say so if that costs the user what they just typed.
      const unsaved = this.options.draft() !== get(this.loaded);
      this.autosave.cancel();
      this.options.notify(unsaved ? `${this.options.goneMessage}. If it was renamed or moved, your latest edits were not saved.` : this.options.goneMessage);
      this.close();
      return;
    }
    const loaded = get(this.loaded);
    if (disk === loaded) return;
    if (this.options.draft() === loaded && !this.autosave.pending) {
      this.setFromDisk(disk);
      return;
    }
    this.autosave.cancel();
    this.conflict.set(disk);
  }

  private startSave(): void {
    this.options.project.track(this.save());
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
    if (this.options.draft() === get(this.loaded)) return;
    this.saving = true;
    try {
      if (this.options.beforeWrite && !(await this.options.beforeWrite())) return;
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
        if (this.stopped) this.options.notify(`Your last edits to ${this.options.title} weren't saved because the file changed on disk.`);
        return;
      }
      const text = this.options.draft();
      await this.options.project.run(async (store) => {
        const written = await this.options.write(store, text);
        this.loaded.set(written);
        return written;
      });
    } finally {
      this.saving = false;
      if (this.saveAgain) {
        this.saveAgain = false;
        this.startSave();
      }
      if (this.resyncAfterSave) {
        this.resyncAfterSave = false;
        void this.sync();
      }
    }
  }

  /** The file's current text, normalized like `loaded`, or null when it no longer exists. */
  private async readDisk(): Promise<string | null> {
    try {
      return await this.options.read(this.options.project.store);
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
    this.options.apply(disk);
    this.conflict.set(null);
  }
}
