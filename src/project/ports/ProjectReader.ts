import type { ProjectSnapshot } from "../../domain/types";

/** A project file that could not be read, and why. */
export interface ProjectProblem {
  file: string;
  message: string;
}

/** Everything the app shows about one project, read-only: its data, what is wrong with it, and when it changes. */
export interface ProjectReader {
  /** The project's folder in the vault. */
  readonly root: string;
  /** The whole project as it is on disk now. */
  loadAll(): Promise<ProjectSnapshot>;
  /** The files the last read could not use. */
  problems(): ProjectProblem[];
  /** Calls `onChange` (debounced) after anything under the project changes; returns the function that stops it. */
  watch(onChange: () => void, delayMs?: number): () => void;
}
