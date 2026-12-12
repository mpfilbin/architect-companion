import type { ProjectCore } from "./ProjectCore";

/** One JSON document that a project keeps as a whole, such as the vision or the architecture. */
export class DocumentRepository<Doc> {
  constructor(
    private readonly core: ProjectCore,
    private readonly file: string,
    private readonly normalize: (value: unknown) => Doc,
  ) {}

  /** Changes the document as it is on disk, in its turn in the queue. */
  update(mutate: (doc: Doc) => Doc): Promise<Doc> {
    return this.core.serialize(() => this.updateInJob(mutate));
  }

  /** The same, for work already running in the queue. */
  updateInJob(mutate: (doc: Doc) => Doc): Promise<Doc> {
    return this.core.updateDoc<Doc>(this.file, this.normalize, mutate);
  }
}
