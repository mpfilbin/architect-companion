import type { ProjectSnapshot } from "../../../src/domain/types";
import type { ProjectProblem, ProjectReader } from "../../../src/project/ports/ProjectReader";
import { emptySnapshot } from "../fixtures";

/** A `ProjectReader` that serves what a test gives it and keeps who is watching. */
export class StubProjectReader implements ProjectReader {
  snapshot: ProjectSnapshot = emptySnapshot();
  readProblems: ProjectProblem[] = [];
  failWith: Error | null = null;
  readonly watchers: (() => void)[] = [];
  stopped = 0;

  constructor(readonly root = "Reader") {}

  async loadAll(): Promise<ProjectSnapshot> {
    if (this.failWith) throw this.failWith;
    return this.snapshot;
  }

  problems(): ProjectProblem[] {
    return this.readProblems;
  }

  watch(onChange: () => void): () => void {
    this.watchers.push(onChange);
    return () => void this.stopped++;
  }
}
