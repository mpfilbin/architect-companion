import { derived, get, writable, type Readable, type Writable } from "svelte/store";
import type { ProjectData } from "../../project/ports/ProjectData";
import type { NavigationGuard } from "../navigation-guard";
import type { ProjectState, ProjectView } from "../state";

/** Deep copy that also works on Svelte $state proxies. */
export function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function sameValue<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** An edited draft with the id the saved item got (a new item may have been renumbered), so its next save updates it. */
function keepingSavedId<T>(draft: T, saved: T): T {
  const id = (saved as { id?: unknown } | null)?.id;
  return typeof id === "string" && typeof draft === "object" && draft !== null ? { ...draft, id } : draft;
}

export type DiskSync<T> =
  | { kind: "unchanged" }
  | { kind: "replace"; value: T }
  | { kind: "conflict"; value: T }
  | { kind: "gone" };

/** What an editor does when the project reloads (same rules as the Decisions editor). */
export function syncFromDisk<T>(state: { loaded: T | null; draft: T }, onDisk: T | undefined): DiskSync<T> {
  if (!state.loaded) return { kind: "unchanged" };
  if (!onDisk) return { kind: "gone" };
  if (sameValue(onDisk, state.loaded)) return { kind: "unchanged" };
  if (sameValue(state.draft, state.loaded)) return { kind: "replace", value: onDisk };
  return { kind: "conflict", value: onDisk };
}

export interface ItemEditorOptions<T> {
  project: ProjectState;
  initial: T | null;
  blank: () => T;
  find: (view: ProjectView, loaded: T) => T | undefined;
  goneMessage: string;
  onclose: () => void;
  guard?: NavigationGuard;
}

/**
 * Form state for one item: a draft, the version it started from, and the external-change rules.
 * Components bind inputs to `$draft.field` and call start()/stop() from onMount/onDestroy.
 */
export class ItemEditor<T> {
  readonly draft: Writable<T>;
  readonly loaded: Writable<T | null>;
  readonly conflict: Writable<T | null> = writable(null);
  readonly saving: Writable<boolean> = writable(false);
  readonly dirty: Readable<boolean>;
  readonly isNew: Readable<boolean>;
  private unsubscribe: (() => void) | null = null;
  private deleting = false;
  private closed = false;
  /** Whether the missing item has been explained already, so each reload does not say it again. */
  private toldUnreadable = false;
  private unregister: (() => void) | null = null;
  /** What a new draft started as, so an untouched new form doesn't count as unsaved. */
  private readonly pristine: T;

  constructor(private readonly options: ItemEditorOptions<T>) {
    const start = options.initial ? cloneValue(options.initial) : options.blank();
    this.pristine = cloneValue(start);
    this.draft = writable(start);
    this.loaded = writable(options.initial ? cloneValue(options.initial) : null);
    this.dirty = derived([this.draft, this.loaded], ([draft, loaded]) => loaded === null || !sameValue(draft, loaded));
    this.isNew = derived(this.loaded, (loaded) => loaded === null);
  }

  start(): void {
    this.unregister = this.options.guard?.register(() => this.hasUnsavedChanges()) ?? null;
    this.unsubscribe = this.options.project.current.subscribe((view) => {
      const loaded = get(this.loaded);
      if (!view || !loaded || this.deleting) return;
      const result = syncFromDisk({ loaded, draft: get(this.draft) }, this.options.find(view, loaded));
      if (result.kind !== "gone") this.toldUnreadable = false;
      if (result.kind === "gone" && view.problems.length > 0) {
        // A data file that could not be read is not a deleted item: its content is on disk, and the edits are the
        // user's only copy. Keep the form; the file shows again once it is fixed.
        if (!this.toldUnreadable) this.options.project.notifier.notify("A data file could not be read, so this item is not shown. Your edits are kept.");
        this.toldUnreadable = true;
      } else if (result.kind === "gone") {
        this.options.project.notifier.notify(this.options.goneMessage);
        this.close();
      } else if (result.kind === "replace") {
        this.setFromDisk(result.value);
      } else if (result.kind === "conflict") {
        this.conflict.set(result.value);
      } else {
        this.conflict.set(null);
      }
    });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.unregister?.();
    this.unregister = null;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.options.onclose();
  }

  /** The user asked to go back. Unlike close(), this leaves the editor open to the guard's question. */
  leave(): void {
    this.options.onclose();
  }

  hasUnsavedChanges(): boolean {
    if (this.closed || this.deleting) return false;
    return !sameValue(get(this.draft), get(this.loaded) ?? this.pristine);
  }

  keepEditing(): void {
    const conflict = get(this.conflict);
    if (conflict) this.loaded.set(cloneValue(conflict));
    this.conflict.set(null);
  }

  reloadFromDisk(): void {
    const conflict = get(this.conflict);
    if (conflict) this.setFromDisk(conflict);
  }

  async save(work: (store: ProjectData, draft: T) => Promise<T>, savedMessage: string): Promise<T | undefined> {
    if (get(this.saving)) return undefined;
    this.saving.set(true);
    try {
      const result = await this.options.project.run(async (store) => {
        const sent = cloneValue(get(this.draft));
        const value = await work(store, cloneValue(sent));
        this.setFromDisk(value, sent);
        return value;
      });
      if (!result.ok) return undefined;
      this.options.project.notifier.notify(savedMessage);
      return result.value;
    } finally {
      this.saving.set(false);
    }
  }

  async remove(work: (store: ProjectData, loaded: T) => Promise<void>): Promise<boolean> {
    const loaded = get(this.loaded);
    if (!loaded) return false;
    this.deleting = true;
    const result = await this.options.project.run((store) => work(store, loaded));
    if (result.ok) {
      this.close();
      return true;
    }
    this.deleting = false;
    return false;
  }

  /**
   * `sent` is the draft that was saved. When the form has been edited since (typing during the save), those edits stay
   * in the draft, which is then unsaved again, instead of being replaced by what was saved.
   */
  private setFromDisk(value: T, sent?: T): void {
    this.loaded.set(cloneValue(value));
    const current = get(this.draft);
    if (sent === undefined || sameValue(current, sent)) this.draft.set(cloneValue(value));
    else this.draft.set(keepingSavedId(current, value));
    this.conflict.set(null);
  }
}
