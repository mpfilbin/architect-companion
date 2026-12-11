/** Changes a note's front matter in one atomic step, keeping the note's body as it is. */
export interface FrontMatterEditor {
  /** `change` edits the parsed front matter in place; rejects when there is no note at `path`. */
  update(path: string, change: (frontMatter: Record<string, unknown>) => void): Promise<void>;
}
