import { SvelteSet } from "svelte/reactivity";
import { writable, type Writable } from "svelte/store";
import { errorText } from "../domain/errors";
import { summarize } from "../domain/summary";
import type { Notifier } from "../kernel/ports/Notifier";
import type { ProjectSnapshot, ProjectSummary } from "../domain/types";
import type { ProjectProblem, ProjectReader } from "../project/ports/ProjectReader";
import type { ProjectStore } from "../storage/ProjectStore";

export interface ProjectView {
  snapshot: ProjectSnapshot;
  summary: ProjectSummary;
  problems: ProjectProblem[];
}

export type RunResult<T> = { ok: true; value: T } | { ok: false };

/** Reactive view of one project. reload() runs after every write and every vault change. */
export class ProjectState {
  readonly current: Writable<ProjectView | null> = writable(null);
  readonly error: Writable<string | null> = writable(null);
  /** Folders the user has closed in the Diagrams and Sketches lists. Not persisted. */
  readonly closedFolders = { diagrams: new SvelteSet<string>(), sketches: new SvelteSet<string>(), notes: new SvelteSet<string>() };
  private readonly saves = new Set<Promise<unknown>>();

  /**
   * The project is read through `reader` and written through `store`; they are the same project store until each
   * module has its own writer.
   */
  constructor(
    readonly store: ProjectStore,
    private readonly notifier: Notifier,
    private readonly reader: ProjectReader = store,
  ) {}

  /** Calls `onChange` (debounced) after anything in the project changes; returns the function that stops it. */
  watch(onChange: () => void, delayMs?: number): () => void {
    return this.reader.watch(onChange, delayMs);
  }

  /** Counts reloads, so a slow load that was started earlier cannot publish over a newer one. */
  private reloads = 0;

  async reload(): Promise<void> {
    const mine = ++this.reloads;
    try {
      const snapshot = await this.reader.loadAll();
      // A reload started after this one has its own result; this one may already be older than the files.
      if (mine !== this.reloads) return;
      this.current.set({ snapshot, summary: summarize(this.reader.root, snapshot), problems: this.reader.problems() });
      this.error.set(null);
    } catch (error) {
      if (mine === this.reloads) this.error.set(errorText(error));
    }
  }

  /** Registers an editor's save, which may outlive the editor. */
  track(save: Promise<unknown>): void {
    const tracked = save.catch(() => undefined).finally(() => this.saves.delete(tracked));
    this.saves.add(tracked);
  }

  /** Resolves once no tracked save is running, so a file can be moved without losing a last edit. */
  async settled(): Promise<void> {
    while (this.saves.size > 0) await Promise.all(this.saves);
  }

  /** Runs a store operation; reloads on success. On failure tells the user why and returns { ok: false }. */
  async run<T>(work: (store: ProjectStore) => Promise<T>): Promise<RunResult<T>> {
    try {
      const value = await work(this.store);
      await this.reload();
      return { ok: true, value };
    } catch (error) {
      this.notifier.notify(errorText(error));
      return { ok: false };
    }
  }
}
