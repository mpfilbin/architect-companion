import { Notice } from "obsidian";
import { writable, type Writable } from "svelte/store";
import { errorText } from "../domain/errors";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot, ProjectSummary } from "../domain/types";
import type { ProjectStore, StoreProblem } from "../storage/ProjectStore";

export interface ProjectView {
  snapshot: ProjectSnapshot;
  summary: ProjectSummary;
  problems: StoreProblem[];
}

export type RunResult<T> = { ok: true; value: T } | { ok: false };

/** Reactive view of one project. reload() runs after every write and every vault change. */
export class ProjectState {
  readonly current: Writable<ProjectView | null> = writable(null);
  readonly error: Writable<string | null> = writable(null);

  constructor(readonly store: ProjectStore) {}

  async reload(): Promise<void> {
    try {
      const snapshot = await this.store.loadAll();
      this.current.set({ snapshot, summary: summarize(this.store.root, snapshot), problems: this.store.problems() });
      this.error.set(null);
    } catch (error) {
      this.error.set(errorText(error));
    }
  }

  /** Runs a store operation; reloads on success. On failure shows a Notice and returns { ok: false }. */
  async run<T>(work: (store: ProjectStore) => Promise<T>): Promise<RunResult<T>> {
    try {
      const value = await work(this.store);
      await this.reload();
      return { ok: true, value };
    } catch (error) {
      new Notice(errorText(error));
      return { ok: false };
    }
  }
}
